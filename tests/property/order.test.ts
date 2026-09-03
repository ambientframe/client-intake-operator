import { describe, expect, it, beforeAll } from "vitest";
import * as fc from "fast-check";
import { approveCase, createEngine, ingestPacket, resolveConflict } from "@/lib/domain/engine";
import { extractFromForm, extractFromText } from "@/lib/domain/extractor";
import { mergeExtractions } from "@/lib/domain/merge";
import { sanitizeExtraction } from "@/lib/domain/schema";
import { CANONICAL_NOW, packets } from "@/lib/fixtures";
import { ensurePdfs, extractPdfText } from "@/lib/pdf";
import { FIELD_KEYS } from "@/lib/domain/types";

beforeAll(async () => {
  await ensurePdfs();
});

describe("source-order properties", () => {
  it("shuffled source order does not change the contradiction set", async () => {
    const pdfText = await extractPdfText(packets["voss-canonical"].pdfFile);
    const form = sanitizeExtraction(extractFromForm(packets["voss-canonical"].form)).extraction;
    const email = sanitizeExtraction(extractFromText(packets["voss-canonical"].emailBody, "email")).extraction;
    const pdf = sanitizeExtraction(extractFromText(pdfText, "pdf")).extraction;

    fc.assert(
      fc.property(fc.shuffledSubarray(["form", "email", "pdf"] as const, { minLength: 3, maxLength: 3 }), (order) => {
        const merged = mergeExtractions({
          form,
          email,
          pdf,
          sourceOrder: order as Array<"form" | "email" | "pdf">,
        });
        const baseline = mergeExtractions({ form, email, pdf });
        expect([...merged.contradictions].sort()).toEqual([...baseline.contradictions].sort());
        expect([...merged.missing].sort()).toEqual([...baseline.missing].sort());
        for (const key of FIELD_KEYS) {
          expect(merged.fields[key].status).toBe(baseline.fields[key].status);
          expect(merged.fields[key].value).toEqual(baseline.fields[key].value);
        }
      }),
      { numRuns: 24 },
    );
  });

  it("approving does not invent fields", async () => {
    const engine = createEngine(CANONICAL_NOW);
    const before = await ingestPacket(engine, packets["park-aligned"]);
    const keysBefore = Object.keys(before.fields).sort();
    const valuedBefore = Object.fromEntries(
      Object.entries(before.fields)
        .filter(([, f]) => f.value != null)
        .map(([k, f]) => [k, f.value]),
    );
    const result = approveCase(engine, "park-aligned");
    expect(result.ok).toBe(true);
    const after = engine.cases.get("park-aligned")!;
    expect(Object.keys(after.fields).sort()).toEqual(keysBefore);
    for (const key of Object.keys(after.fields)) {
      expect(FIELD_KEYS.includes(key as (typeof FIELD_KEYS)[number]) || after.fields[key].source === "human").toBe(true);
      if (after.fields[key].value != null && after.fields[key].source !== "human") {
        expect(valuedBefore[key]).toEqual(after.fields[key].value);
      }
    }
  });

  it("human approval of a conflicted packet still cannot invent HOA contact", async () => {
    const engine = createEngine(CANONICAL_NOW);
    await ingestPacket(engine, packets["voss-canonical"]);
    resolveConflict(engine, "voss-canonical", "budget", "human", 90000);
    resolveConflict(engine, "voss-canonical", "scope", "email");
    resolveConflict(engine, "voss-canonical", "phone", "human", "4155550104");
    const result = approveCase(engine, "voss-canonical");
    expect(result.ok).toBe(true);
    const rec = engine.cases.get("voss-canonical")!;
    expect(Object.keys(rec.fields)).not.toContain("hoaContact");
    expect(rec.fields.hoaContact).toBeUndefined();
  });
});
