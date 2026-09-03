import { packets, type Packet } from "../fixtures";
import { extractPdfText } from "../pdf";
import { extractFromForm, extractFromText, FixtureExtractor } from "./extractor";
import { blockingReasons, extraFieldKeys, mergeExtractions } from "./merge";
import { DROP_UNKNOWN_EXTRACTION_KEYS, sanitizeExtraction } from "./schema";
import {
  emptyFields,
  FIELD_KEYS,
  type CaseState,
  type FieldKey,
  type FieldSource,
  type IntakeCase,
  type ProvenanceField,
  type TimelineEntry,
} from "./types";

export interface IntakeEngine {
  now: string;
  cases: Map<string, IntakeCase>;
  providerMode: "fixture" | "real-provider";
}

export function createEngine(now: string): IntakeEngine {
  return { now, cases: new Map(), providerMode: "fixture" };
}

function stamp(rec: IntakeCase, type: string, what: string, why: string, source: TimelineEntry["source"]): IntakeCase {
  const entry: TimelineEntry = { at: rec.receivedAt, type, what, why, source };
  return {
    ...rec,
    lastWhat: what,
    lastWhy: why,
    timeline: [...rec.timeline, entry],
  };
}

function extrasFromFields(fields: Record<string, ProvenanceField>): string[] {
  return extraFieldKeys(fields);
}

function refresh(rec: IntakeCase): IntakeCase {
  const extras = extrasFromFields(rec.fields);
  const contradictions = FIELD_KEYS.filter((key) => rec.fields[key]?.status === "conflict");
  const missing = FIELD_KEYS.filter((key) => rec.fields[key]?.status === "missing");
  const blocking = rec.authoritative ? [] : blockingReasons(rec.fields, extras);
  let state: CaseState = rec.state;
  if (!rec.authoritative) {
    if (rec.clarification) state = "clarification_requested";
    else state = blocking.length ? "needs_review" : "ready";
  }
  const nextAction = rec.authoritative
    ? "Record is approved. Use it as the job file."
    : blocking.length === 0
      ? "Human may approve the normalized record."
      : blocking.length === 1
        ? blocking[0]
        : `${blocking[0]} Then settle the remaining ${blocking.length - 1} blocker${blocking.length - 1 === 1 ? "" : "s"}.`;
  return {
    ...rec,
    state,
    contradictions,
    missing,
    blockingReasons: blocking,
    nextAction,
  };
}

function attachHallucinations(
  fields: Record<string, ProvenanceField>,
  extras: Array<{ key: string; leaf: { value: string | number; evidence: string; confidence: number }; source: Exclude<FieldSource, "human"> }>,
): Record<string, ProvenanceField> {
  if (DROP_UNKNOWN_EXTRACTION_KEYS || extras.length === 0) return fields;
  const next = { ...fields };
  for (const extra of extras) {
    next[extra.key] = {
      value: extra.leaf.value,
      source: extra.source,
      evidence: extra.leaf.evidence,
      confidence: extra.leaf.confidence,
      status: "ok",
    };
  }
  return next;
}

export function mergePacketSources(
  packet: Packet,
  formRaw: unknown,
  emailRaw: unknown,
  pdfRaw: unknown,
  pdfText: string,
  now: string,
  sourceOrder: Array<"form" | "email" | "pdf"> = ["form", "email", "pdf"],
): IntakeCase {
  const formS = sanitizeExtraction(formRaw);
  const emailS = sanitizeExtraction(emailRaw);
  const pdfS = sanitizeExtraction(pdfRaw);
  const dropped = [...new Set([...formS.dropped, ...emailS.dropped, ...pdfS.dropped])];
  const schemaInvalid = [...new Set([...formS.schemaInvalid, ...emailS.schemaInvalid, ...pdfS.schemaInvalid])];
  const extrasKept = [
    ...formS.extrasKept.map((key) => ({ key, source: "form" as const, leaf: (formRaw as Record<string, { value: string | number; evidence: string; confidence: number }>)[key] })),
    ...emailS.extrasKept.map((key) => ({ key, source: "email" as const, leaf: (emailRaw as Record<string, { value: string | number; evidence: string; confidence: number }>)[key] })),
    ...pdfS.extrasKept.map((key) => ({ key, source: "pdf" as const, leaf: (pdfRaw as Record<string, { value: string | number; evidence: string; confidence: number }>)[key] })),
  ].filter((e) => e.leaf);

  const merged = mergeExtractions({
    form: formS.extraction,
    email: emailS.extraction,
    pdf: pdfS.extraction,
    sourceOrder,
  });

  let fields: Record<string, ProvenanceField> = { ...emptyFields(), ...merged.fields };
  fields = attachHallucinations(fields, extrasKept);

  const receivedAt = packet.form.submittedAt;
  let rec: IntakeCase = {
    caseId: packet.caseId,
    label: packet.label,
    state: "received",
    receivedAt,
    sources: {
      form: { label: "Web form", body: JSON.stringify(packet.form, null, 2) },
      email: { label: packet.emailSubject, body: packet.emailBody },
      pdf: { label: packet.pdfTitle, body: pdfText, file: packet.pdfFile },
    },
    fields,
    candidates: merged.candidates,
    contradictions: merged.contradictions,
    missing: merged.missing,
    hallucinationsDropped: dropped,
    schemaInvalidDropped: schemaInvalid,
    clarification: null,
    lastWhy: "Sources captured; nothing is authoritative yet.",
    lastWhat: "Packet received.",
    nextAction: "Extract and reconcile fields.",
    blockingReasons: [],
    timeline: [],
    approvedAt: null,
    authoritative: false,
  };

  rec = stamp(rec, "CaseIngested", "Messy intake received.", "Form, email, and PDF captured as sources.", "deterministic");
  rec = stamp(
    rec,
    "ExtractionSanitized",
    dropped.length
      ? `Extractor extras dropped: ${dropped.join(", ")}.`
      : "Extraction matched the closed field schema.",
    dropped.length
      ? "Unknown keys cannot become facts. Hallucinated contacts are counted and discarded."
      : "Strict Zod schema accepted only known fields.",
    "model",
  );
  rec = stamp(
    rec,
    "FieldsMerged",
    merged.contradictions.length
      ? `Normalized with conflicts on ${merged.contradictions.join(", ")}.`
      : "Normalized fields agree across sources.",
    "Deterministic merge compares evidence, not source arrival order.",
    "deterministic",
  );
  rec.receivedAt = receivedAt;
  rec = refresh(rec);
  rec.timeline = rec.timeline.map((t, i) => (i === 0 ? t : { ...t, at: now }));
  return rec;
}

export async function ingestPacket(
  engine: IntakeEngine,
  packet: Packet,
  sourceOrder?: Array<"form" | "email" | "pdf">,
): Promise<IntakeCase> {
  if (engine.cases.has(packet.caseId)) {
    return engine.cases.get(packet.caseId)!;
  }
  const pdfText = await extractPdfText(packet.pdfFile);
  const extractor = new FixtureExtractor();
  const rec = mergePacketSources(
    packet,
    extractor.extractForm(packet.form),
    extractor.extractText(packet.emailBody, "email"),
    extractor.extractText(pdfText, "pdf"),
    pdfText,
    engine.now,
    sourceOrder,
  );
  engine.cases.set(packet.caseId, rec);
  return rec;
}

export function ingestFromRaw(
  engine: IntakeEngine,
  packet: Packet,
  raw: { form: unknown; email: unknown; pdf: unknown },
  pdfText: string,
  sourceOrder?: Array<"form" | "email" | "pdf">,
): IntakeCase {
  const rec = mergePacketSources(packet, raw.form, raw.email, raw.pdf, pdfText, engine.now, sourceOrder);
  engine.cases.set(packet.caseId, rec);
  return rec;
}

export function resolveConflict(
  engine: IntakeEngine,
  caseId: string,
  field: FieldKey,
  winner: FieldSource,
  value?: string | number,
): IntakeCase {
  const rec = engine.cases.get(caseId);
  if (!rec) throw new Error(`unknown_case:${caseId}`);
  if (rec.authoritative) return rec;

  const candidates = rec.candidates[field] ?? [];
  let nextField: ProvenanceField;

  if (winner === "human") {
    if (value == null || value === "") {
      throw new Error("human_value_required");
    }
    nextField = {
      value: field === "phone" && typeof value === "string" ? value.replace(/\D/g, "").slice(-10) : value,
      source: "human",
      evidence: "Reviewer supplied the value from a conversation or choice.",
      confidence: 1,
      status: "ok",
    };
  } else {
    const candidate = candidates.find((c) => c.source === winner);
    if (!candidate) throw new Error(`no_candidate:${field}:${winner}`);
    if (field === "budget" && candidate.range && (value == null || value === "")) {
      nextField = {
        value: null,
        source: winner,
        evidence: candidate.evidence,
        confidence: candidate.confidence,
        status: "needs_review",
      };
    } else if (field === "budget" && candidate.range && value != null) {
      nextField = {
        value: typeof value === "number" ? value : Number(value),
        source: "human",
        evidence: `Reviewer picked ${value} from PDF range ${candidate.evidence}.`,
        confidence: 1,
        status: "ok",
      };
    } else {
      nextField = {
        value: candidate.value,
        source: winner,
        evidence: candidate.evidence,
        confidence: candidate.confidence,
        status: "ok",
      };
    }
  }

  const updated: IntakeCase = {
    ...rec,
    fields: { ...rec.fields, [field]: nextField },
    clarification: rec.clarification,
  };
  const stamped = stamp(
    updated,
    "ConflictResolved",
    `Human settled ${field}.`,
    winner === "human" ? "Reviewer entered a value. Extraction did not become the fact by itself." : `Reviewer chose the ${winner} evidence.`,
    "human",
  );
  const refreshed = refresh(stamped);
  engine.cases.set(caseId, refreshed);
  return refreshed;
}

export function rejectField(engine: IntakeEngine, caseId: string, field: FieldKey): IntakeCase {
  const rec = engine.cases.get(caseId);
  if (!rec) throw new Error(`unknown_case:${caseId}`);
  if (rec.authoritative) return rec;
  const updated: IntakeCase = {
    ...rec,
    fields: {
      ...rec.fields,
      [field]: {
        value: null,
        source: "human",
        evidence: "Reviewer rejected the extracted value. It is not a fact.",
        confidence: 1,
        status: "missing",
      },
    },
  };
  const stamped = stamp(updated, "FieldRejected", `Human rejected ${field}.`, "Rejected values are not persisted as facts.", "human");
  const refreshed = refresh(stamped);
  engine.cases.set(caseId, refreshed);
  return refreshed;
}

export function requestClarification(
  engine: IntakeEngine,
  caseId: string,
  fields: FieldKey[],
  note: string,
): IntakeCase {
  const rec = engine.cases.get(caseId);
  if (!rec) throw new Error(`unknown_case:${caseId}`);
  if (rec.authoritative) return rec;
  const updated: IntakeCase = {
    ...rec,
    clarification: { fields, note, requestedAt: engine.now },
  };
  const stamped = stamp(
    updated,
    "ClarificationRequested",
    `Clarification requested for ${fields.join(", ")}.`,
    "Ambiguity stays blocked. The system does not invent a reply.",
    "human",
  );
  const refreshed = refresh(stamped);
  engine.cases.set(caseId, refreshed);
  return refreshed;
}

export function approveCase(engine: IntakeEngine, caseId: string): { ok: true; record: IntakeCase } | { ok: false; record: IntakeCase; reason: string } {
  const rec = engine.cases.get(caseId);
  if (!rec) throw new Error(`unknown_case:${caseId}`);
  if (rec.authoritative) return { ok: true, record: rec };

  const extras = extrasFromFields(rec.fields);
  const blocking = blockingReasons(rec.fields, extras);
  if (blocking.length) {
    const stamped = stamp(
      rec,
      "ApprovalBlocked",
      "Approval refused.",
      blocking[0],
      "deterministic",
    );
    const refreshed = refresh({ ...stamped, lastWhy: blocking[0] });
    engine.cases.set(caseId, refreshed);
    return { ok: false, record: refreshed, reason: blocking.join(" ") };
  }

  for (const key of FIELD_KEYS) {
    const field = rec.fields[key];
    if (field?.value != null && !field.source) {
      return { ok: false, record: rec, reason: `${key} is missing provenance.` };
    }
  }

  const approved: IntakeCase = {
    ...rec,
    authoritative: true,
    approvedAt: engine.now,
    state: "approved",
    blockingReasons: [],
    nextAction: "Record is approved. Use it as the job file.",
  };
  const stamped = stamp(
    approved,
    "CaseApproved",
    "Human approved the normalized record.",
    "Only now are these fields authoritative facts for Redwood Remodeling.",
    "human",
  );
  engine.cases.set(caseId, stamped);
  return { ok: true, record: stamped };
}

export function snapshot(engine: IntakeEngine): { now: string; cases: IntakeCase[]; providerMode: "fixture" | "real-provider" } {
  return {
    now: engine.now,
    providerMode: engine.providerMode,
    cases: [...engine.cases.values()].sort((a, b) => a.receivedAt.localeCompare(b.receivedAt)),
  };
}

export async function seedCanonical(engine: IntakeEngine): Promise<void> {
  await ingestPacket(engine, packets["voss-canonical"]);
  await ingestPacket(engine, packets["park-aligned"]);
}

export function approvedValues(rec: IntakeCase): Record<string, string | number | null> {
  const out: Record<string, string | number | null> = {};
  for (const key of Object.keys(rec.fields)) {
    out[key] = rec.fields[key].value;
  }
  return out;
}

export function candidateValues(rec: IntakeCase, field: FieldKey): Array<string | number> {
  return (rec.candidates[field] ?? []).map((c) => c.value);
}

export { extractFromForm, extractFromText };
