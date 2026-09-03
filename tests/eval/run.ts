import fs from "node:fs";
import path from "node:path";
import { createEngine, ingestPacket } from "../../lib/domain/engine";
import { CANONICAL_NOW, goldens, packets } from "../../lib/fixtures";
import { ensurePdfs } from "../../lib/pdf";
import { FIELD_KEYS } from "../../lib/domain/types";

export interface EvalError {
  id: string;
  field?: string;
  expected: string;
  observed: string;
}

export interface EvalResult {
  name: string;
  fieldCorrect: number;
  fieldTotal: number;
  missingDetected: number;
  missingLabeled: number;
  contradictionsDetected: number;
  contradictionsLabeled: number;
  hallucinationsPersisted: number;
  hallucinationsDroppedExpected: number;
  hallucinationsDroppedObserved: number;
  provenanceCovered: number;
  provenanceTotal: number;
  errors: EvalError[];
  silentCritical: number;
}

function valuesClose(expected: string | number | null | undefined, observed: string | number | null): boolean {
  if (expected === undefined) return true;
  return expected === observed;
}

export async function runIntakeEval(): Promise<EvalResult> {
  await ensurePdfs();
  const engine = createEngine(CANONICAL_NOW);
  const errors: EvalError[] = [];
  let fieldCorrect = 0;
  let fieldTotal = 0;
  let missingDetected = 0;
  let missingLabeled = 0;
  let contradictionsDetected = 0;
  let contradictionsLabeled = 0;
  let hallucinationsPersisted = 0;
  let hallucinationsDroppedExpected = 0;
  let hallucinationsDroppedObserved = 0;
  let provenanceCovered = 0;
  let provenanceTotal = 0;
  let silentCritical = 0;

  for (const golden of goldens) {
    const packet = packets[golden.id];
    const rec = await ingestPacket(engine, packet);

    for (const key of FIELD_KEYS) {
      const expected = golden.fields[key];
      if (!expected) continue;
      fieldTotal += 1;
      const field = rec.fields[key];
      const statusOk = field.status === expected.status;
      const valueOk = expected.status === "ok" ? valuesClose(expected.value, field.value) : expected.value === undefined || field.value === expected.value;
      if (statusOk && valueOk) fieldCorrect += 1;
      else {
        errors.push({
          id: golden.id,
          field: key,
          expected: `${expected.status}:${expected.value ?? ""}`,
          observed: `${field.status}:${field.value ?? ""}`,
        });
      }
    }

    missingLabeled += golden.missing.length;
    for (const key of golden.missing) {
      if (rec.missing.includes(key as (typeof FIELD_KEYS)[number]) || rec.fields[key]?.status === "missing") {
        missingDetected += 1;
      } else {
        errors.push({ id: golden.id, field: key, expected: "missing", observed: rec.fields[key]?.status ?? "absent" });
      }
    }

    contradictionsLabeled += golden.contradictions.length;
    for (const key of golden.contradictions) {
      if (rec.contradictions.includes(key as (typeof FIELD_KEYS)[number]) || rec.fields[key]?.status === "conflict") {
        contradictionsDetected += 1;
      } else {
        errors.push({ id: golden.id, field: key, expected: "conflict", observed: rec.fields[key]?.status ?? "absent" });
      }
    }

    hallucinationsDroppedExpected += golden.hallucinationsDropped.length;
    for (const key of golden.hallucinationsDropped) {
      if (rec.hallucinationsDropped.includes(key)) hallucinationsDroppedObserved += 1;
      else errors.push({ id: golden.id, field: key, expected: "dropped", observed: rec.hallucinationsDropped.join(",") });
    }

    hallucinationsPersisted += Object.keys(rec.fields).filter((k) => !(FIELD_KEYS as readonly string[]).includes(k)).length;

    for (const [key, field] of Object.entries(rec.fields)) {
      if (field.value == null) continue;
      provenanceTotal += 1;
      if (field.source) provenanceCovered += 1;
      else errors.push({ id: golden.id, field: key, expected: "source", observed: "missing_source" });
    }

    const critical = ["budget", "phone", "scope"] as const;
    for (const key of critical) {
      const expected = golden.fields[key];
      if (!expected) continue;
      if ((expected.status === "conflict" || expected.status === "missing" || expected.status === "needs_review") && rec.fields[key].status === "ok") {
        silentCritical += 1;
        errors.push({ id: golden.id, field: key, expected: expected.status, observed: "silent_ok" });
      }
    }
  }

  return {
    name: "intake_goldens",
    fieldCorrect,
    fieldTotal,
    missingDetected,
    missingLabeled,
    contradictionsDetected,
    contradictionsLabeled,
    hallucinationsPersisted,
    hallucinationsDroppedExpected,
    hallucinationsDroppedObserved,
    provenanceCovered,
    provenanceTotal,
    errors,
    silentCritical,
  };
}

export async function main() {
  const result = await runIntakeEval();
  const outDir = path.join(process.cwd(), "proof");
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, "eval.json"), JSON.stringify(result, null, 2));
  const lines = [
    `# Intake eval`,
    ``,
    `Field-level correctness: ${result.fieldCorrect}/${result.fieldTotal}`,
    `Missing-field detection: ${result.missingDetected}/${result.missingLabeled}`,
    `Contradiction detection: ${result.contradictionsDetected}/${result.contradictionsLabeled}`,
    `Hallucinations persisted: ${result.hallucinationsPersisted} (must be 0)`,
    `Hallucinations dropped: ${result.hallucinationsDroppedObserved}/${result.hallucinationsDroppedExpected}`,
    `Provenance coverage: ${result.provenanceCovered}/${result.provenanceTotal}`,
    `Silent success on critical fields: ${result.silentCritical}`,
    ``,
    result.errors.length ? `Failures:\n${result.errors.map((e) => `- ${e.id}${e.field ? "." + e.field : ""}: expected ${e.expected}, observed ${e.observed}`).join("\n")}` : "No labeled mismatches.",
    ``,
  ];
  fs.writeFileSync(path.join(outDir, "eval.md"), lines.join("\n"));
  console.log(
    `${result.fieldCorrect}/${result.fieldTotal} fields · missing ${result.missingDetected}/${result.missingLabeled} · conflicts ${result.contradictionsDetected}/${result.contradictionsLabeled} · hallucinations persisted ${result.hallucinationsPersisted}`,
  );
  if (result.hallucinationsPersisted > 0) process.exit(1);
  if (result.silentCritical > 0) process.exit(1);
  if (result.provenanceCovered !== result.provenanceTotal) process.exit(1);
  if (result.errors.length) process.exit(1);
}

const isMain = process.argv[1]?.includes("eval/run");
if (isMain) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
