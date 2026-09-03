import { describe, expect, it, beforeAll } from "vitest";
import { createEngine, ingestFromRaw, ingestPacket, approveCase, rejectField, requestClarification, resolveConflict } from "@/lib/domain/engine";
import { extractFromForm, extractFromText } from "@/lib/domain/extractor";
import { sanitizeExtraction } from "@/lib/domain/schema";
import { CANONICAL_NOW, packets } from "@/lib/fixtures";
import { ensurePdfs, extractPdfText } from "@/lib/pdf";
import { FIELD_KEYS } from "@/lib/domain/types";

const now = CANONICAL_NOW;

beforeAll(async () => {
  await ensurePdfs();
});

describe("packet voss-canonical", () => {
  it("extracts, conflicts budget and scope, misses phone, drops HOA hallucination", async () => {
    const engine = createEngine(now);
    const rec = await ingestPacket(engine, packets["voss-canonical"]);
    expect(rec.fields.clientName.status).toBe("ok");
    expect(rec.fields.clientName.value).toBe("Elena Voss");
    expect(rec.fields.phone.status).toBe("missing");
    expect(rec.fields.email.value).toBe("elena.voss@example.com");
    expect(rec.fields.budget.status).toBe("conflict");
    expect(rec.fields.budget.value).toBeNull();
    expect(rec.fields.scope.status).toBe("conflict");
    expect(rec.contradictions.sort()).toEqual(["budget", "scope"]);
    expect(rec.missing).toContain("phone");
    expect(rec.hallucinationsDropped).toContain("hoaContact");
    expect(Object.keys(rec.fields)).not.toContain("hoaContact");
    expect(rec.authoritative).toBe(false);
    expect(rec.state).toBe("needs_review");
    expect(rec.sources.pdf.body).toMatch(/85000/);
    expect(rec.sources.form.body).toMatch(/40000/);
  });

  it("refuses to approve while budget, scope, and phone are unsettled", async () => {
    const engine = createEngine(now);
    await ingestPacket(engine, packets["voss-canonical"]);
    const result = approveCase(engine, "voss-canonical");
    expect(result.ok).toBe(false);
    expect(engine.cases.get("voss-canonical")!.authoritative).toBe(false);
    expect(engine.cases.get("voss-canonical")!.state).not.toBe("approved");
  });

  it("becomes authoritative only after human settles critical fields", async () => {
    const engine = createEngine(now);
    await ingestPacket(engine, packets["voss-canonical"]);
    resolveConflict(engine, "voss-canonical", "budget", "human", 90000);
    resolveConflict(engine, "voss-canonical", "scope", "email");
    resolveConflict(engine, "voss-canonical", "phone", "human", "4155550104");
    const result = approveCase(engine, "voss-canonical");
    expect(result.ok).toBe(true);
    const rec = engine.cases.get("voss-canonical")!;
    expect(rec.authoritative).toBe(true);
    expect(rec.state).toBe("approved");
    expect(rec.fields.budget.value).toBe(90000);
    expect(rec.fields.budget.source).toBe("human");
    expect(rec.fields.phone.source).toBe("human");
    expect(Object.keys(rec.fields).every((k) => FIELD_KEYS.includes(k as (typeof FIELD_KEYS)[number]) || rec.fields[k].value == null || rec.fields[k].source)).toBe(true);
  });
});

describe("packet park-aligned", () => {
  it("agrees across form, email, and PDF and can be approved", async () => {
    const engine = createEngine(now);
    const rec = await ingestPacket(engine, packets["park-aligned"]);
    expect(rec.contradictions).toEqual([]);
    expect(rec.missing).toEqual([]);
    expect(rec.fields.budget.value).toBe(22000);
    expect(rec.fields.scope.value).toBe("hall_bath");
    expect(rec.fields.phone.value).toBe("4155550142");
    expect(rec.state).toBe("ready");
    const result = approveCase(engine, "park-aligned");
    expect(result.ok).toBe(true);
    expect(engine.cases.get("park-aligned")!.authoritative).toBe(true);
  });
});

describe("packet cho-zip", () => {
  it("does not silently prefer the valid PDF ZIP over a garbage form ZIP", async () => {
    const engine = createEngine(now);
    const rec = await ingestPacket(engine, packets["cho-zip"]);
    expect(rec.fields.zip.status).toBe("conflict");
    expect(rec.fields.zip.value).toBeNull();
    expect(rec.contradictions).toContain("zip");
    expect(approveCase(engine, "cho-zip").ok).toBe(false);
    resolveConflict(engine, "cho-zip", "zip", "pdf");
    expect(engine.cases.get("cho-zip")!.fields.zip.value).toBe("94110");
    expect(approveCase(engine, "cho-zip").ok).toBe(true);
  });
});

describe("packet reyes-vague", () => {
  it("keeps vague budget and season start out of the job file", async () => {
    const engine = createEngine(now);
    const rec = await ingestPacket(engine, packets["reyes-vague"]);
    expect(rec.fields.budget.status).toBe("missing");
    expect(rec.fields.targetStart.status).toBe("needs_review");
    expect(rec.fields.targetStart.value).toBeNull();
    expect(rec.hallucinationsDropped).toContain("hoaContact");
    expect(approveCase(engine, "reyes-vague").ok).toBe(false);
    requestClarification(engine, "reyes-vague", ["budget", "targetStart"], "Need a number and a start week.");
    expect(engine.cases.get("reyes-vague")!.state).toBe("clarification_requested");
    expect(engine.cases.get("reyes-vague")!.fields.budget.value).toBeNull();
  });
});

describe("schema and hallucination", () => {
  it("strict schema rejects extra leaf keys", () => {
    const parsed = sanitizeExtraction({
      clientName: { value: "Elena Voss", evidence: "form", confidence: 0.9, extra: true },
    });
    expect(parsed.schemaInvalid).toContain("clientName");
    expect(parsed.extraction.clientName).toBeUndefined();
  });

  it("schema-invalid budget never becomes a field value", async () => {
    const engine = createEngine(now);
    const packet = packets["park-aligned"];
    const pdfText = await extractPdfText(packet.pdfFile);
    const badBudget = { value: 22000, evidence: "x", confidence: 1.4 };
    const rec = ingestFromRaw(
      engine,
      packet,
      {
        form: { ...(extractFromForm(packet.form) as object), budget: badBudget },
        email: { ...(extractFromText(packet.emailBody, "email") as object), budget: badBudget },
        pdf: { ...(extractFromText(pdfText, "pdf") as object), budget: badBudget },
      },
      pdfText,
    );
    expect(rec.schemaInvalidDropped).toContain("budget");
    expect(rec.fields.budget.status).toBe("missing");
    expect(rec.fields.budget.value).toBeNull();
    expect(rec.authoritative).toBe(false);
  });

  it("never persists a hallucinated HOA contact as a field", async () => {
    const engine = createEngine(now);
    const rec = await ingestPacket(engine, packets["voss-canonical"]);
    expect(rec.hallucinationsDropped).toContain("hoaContact");
    expect(Object.keys(rec.fields)).not.toContain("hoaContact");
    expect(rec.fields.hoaContact).toBeUndefined();
    const rawPdf = extractFromText(rec.sources.pdf.body, "pdf") as Record<string, unknown>;
    expect(rawPdf.hoaContact).toBeTruthy();
  });

  it("every persisted valued field has provenance", async () => {
    const engine = createEngine(now);
    for (const packet of Object.values(packets)) {
      const rec = await ingestPacket(engine, packet);
      for (const [key, field] of Object.entries(rec.fields)) {
        if (field.value != null) {
          expect(field.source, `${packet.caseId}.${key}`).toBeTruthy();
        }
      }
    }
  });
});

describe("human review", () => {
  it("reject field clears the value instead of keeping extraction", async () => {
    const engine = createEngine(now);
    await ingestPacket(engine, packets["park-aligned"]);
    rejectField(engine, "park-aligned", "notes");
    const rec = engine.cases.get("park-aligned")!;
    expect(rec.fields.notes.value).toBeNull();
    expect(rec.fields.notes.status).toBe("missing");
    expect(rec.fields.notes.source).toBe("human");
  });

  it("duplicate ingest does not invent fields", async () => {
    const engine = createEngine(now);
    const first = await ingestPacket(engine, packets["voss-canonical"]);
    const second = await ingestPacket(engine, packets["voss-canonical"]);
    expect(Object.keys(second.fields).sort()).toEqual(Object.keys(first.fields).sort());
    expect(second.fields.budget.value).toBe(first.fields.budget.value);
  });
});
