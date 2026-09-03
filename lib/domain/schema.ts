import { z } from "zod";
import { FIELD_KEYS, type ExtractedLeaf, type Extraction, type FieldKey } from "./types";

/** Load-bearing switch. Fault injection flips this to persist hallucinated extras. */
export const DROP_UNKNOWN_EXTRACTION_KEYS = true;

export const extractedLeafSchema = z
  .object({
    value: z.union([z.string().min(1), z.number()]),
    evidence: z.string().min(1).max(400),
    confidence: z.number().min(0).max(1),
    range: z
      .object({
        low: z.number(),
        high: z.number(),
      })
      .optional(),
  })
  .strict();

export const extractionSchema = z
  .object({
    clientName: extractedLeafSchema.optional(),
    phone: extractedLeafSchema.optional(),
    email: extractedLeafSchema.optional(),
    address: extractedLeafSchema.optional(),
    zip: extractedLeafSchema.optional(),
    scope: extractedLeafSchema.optional(),
    budget: extractedLeafSchema.optional(),
    targetStart: extractedLeafSchema.optional(),
    notes: extractedLeafSchema.optional(),
  })
  .strict();

export interface SanitizeResult {
  extraction: Extraction;
  dropped: string[];
  schemaInvalid: string[];
  extrasKept: string[];
}

export function sanitizeExtraction(raw: unknown): SanitizeResult {
  const dropped: string[] = [];
  const schemaInvalid: string[] = [];
  const extrasKept: string[] = [];
  const cleaned: Extraction = {};
  const extras: Record<string, ExtractedLeaf> = {};

  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { extraction: {}, dropped: ["root"], schemaInvalid: ["root"], extrasKept: [] };
  }

  const obj = raw as Record<string, unknown>;
  for (const [key, value] of Object.entries(obj)) {
    const leaf = extractedLeafSchema.safeParse(value);
    if (!(FIELD_KEYS as readonly string[]).includes(key)) {
      dropped.push(key);
      if (!DROP_UNKNOWN_EXTRACTION_KEYS && leaf.success) {
        extras[key] = leaf.data;
        extrasKept.push(key);
      }
      continue;
    }
    if (!leaf.success) {
      schemaInvalid.push(key);
      continue;
    }
    cleaned[key as FieldKey] = leaf.data;
  }

  const parsed = extractionSchema.safeParse(cleaned);
  const extraction = parsed.success ? parsed.data : cleaned;

  if (!DROP_UNKNOWN_EXTRACTION_KEYS) {
    return {
      extraction: { ...extraction, ...extras } as Extraction,
      dropped: [],
      schemaInvalid,
      extrasKept,
    };
  }

  return { extraction, dropped, schemaInvalid, extrasKept: [] };
}
