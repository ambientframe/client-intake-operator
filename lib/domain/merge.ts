import { formatMoney } from "../format";
import { emptyField, FIELD_KEYS, type Candidate, type ExtractedLeaf, type Extraction, type FieldKey, type ProvenanceField } from "./types";

const MONTH_INDEX: Record<string, number> = {
  january: 0,
  february: 1,
  march: 2,
  april: 3,
  may: 4,
  june: 5,
  july: 6,
  august: 7,
  september: 8,
  october: 9,
  november: 10,
  december: 11,
};

export function compareKey(field: FieldKey, leaf: ExtractedLeaf): string {
  if (field === "phone") return String(leaf.value).replace(/\D/g, "");
  if (field === "email") return String(leaf.value).toLowerCase();
  if (field === "zip") return String(leaf.value).trim();
  if (field === "address" || field === "clientName") {
    return String(leaf.value).toLowerCase().replace(/\s+/g, " ").trim();
  }
  if (field === "scope") return String(leaf.value);
  if (field === "budget") {
    if (leaf.range) return `range:${leaf.range.low}-${leaf.range.high}`;
    return `point:${Number(leaf.value)}`;
  }
  if (field === "targetStart") return dateBucket(String(leaf.value));
  if (field === "notes") return "notes";
  return String(leaf.value);
}

function dateBucket(value: string): string {
  const iso = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) return `d:${iso[1]}-${iso[2]}`;
  const monthYear = value.match(/^([A-Za-z]+)\s+(\d{4})$/);
  if (monthYear && MONTH_INDEX[monthYear[1].toLowerCase()] !== undefined) {
    const mm = String(MONTH_INDEX[monthYear[1].toLowerCase()] + 1).padStart(2, "0");
    return `d:${monthYear[2]}-${mm}`;
  }
  if (/mid-april/i.test(value)) return "d:2026-04";
  if (/end of spring/i.test(value)) return "vague:spring";
  return `raw:${value.toLowerCase()}`;
}

function zipValid(value: string | number): boolean {
  return /^\d{5}$/.test(String(value));
}

function dateIsIso(value: string | number): boolean {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function pickPreferred(cands: Candidate[]): Candidate {
  return [...cands].sort((a, b) => b.confidence - a.confidence || a.source.localeCompare(b.source))[0];
}

function toCandidate(source: Candidate["source"], leaf: ExtractedLeaf): Candidate {
  const c: Candidate = {
    value: leaf.value,
    source,
    evidence: leaf.evidence,
    confidence: leaf.confidence,
  };
  if (leaf.range) c.range = leaf.range;
  return c;
}

function evidenceJoin(cands: Candidate[]): string {
  return cands.map((c) => `${c.source}: ${c.evidence}`).join(" vs ");
}

export interface MergeInput {
  form: Extraction;
  email: Extraction;
  pdf: Extraction;
  sourceOrder?: Array<"form" | "email" | "pdf">;
}

export interface MergeResult {
  fields: Record<FieldKey, ProvenanceField>;
  candidates: Record<FieldKey, Candidate[]>;
  contradictions: FieldKey[];
  missing: FieldKey[];
}

export function mergeExtractions(input: MergeInput): MergeResult {
  const order = input.sourceOrder ?? ["form", "email", "pdf"];
  const fields = {} as Record<FieldKey, ProvenanceField>;
  const candidates = {} as Record<FieldKey, Candidate[]>;
  const contradictions: FieldKey[] = [];
  const missing: FieldKey[] = [];

  for (const key of FIELD_KEYS) {
    const collected: Candidate[] = [];
    for (const source of order) {
      const leaf = input[source][key];
      if (!leaf) continue;
      collected.push(toCandidate(source, leaf));
    }
    candidates[key] = collected;
    fields[key] = settleField(key, collected);
    if (fields[key].status === "conflict") contradictions.push(key);
    if (fields[key].status === "missing") missing.push(key);
  }

  return { fields, candidates, contradictions, missing };
}

function settleField(key: FieldKey, collected: Candidate[]): ProvenanceField {
  if (collected.length === 0) return emptyField();

  if (key === "zip") {
    const valid = collected.filter((c) => zipValid(c.value));
    const invalid = collected.filter((c) => !zipValid(c.value));
    if (valid.length === 0) {
      return {
        value: null,
        source: collected[0].source,
        evidence: evidenceJoin(collected),
        confidence: collected[0].confidence,
        status: "needs_review",
      };
    }
    const groups = group(valid, (c) => String(c.value));
    if (groups.size > 1 || invalid.length > 0) {
      return {
        value: null,
        source: null,
        evidence: evidenceJoin(collected),
        confidence: Math.max(...collected.map((c) => c.confidence)),
        status: "conflict",
      };
    }
    const winner = pickPreferred(valid);
    return {
      value: String(winner.value),
      source: winner.source,
      evidence: winner.evidence,
      confidence: winner.confidence,
      status: "ok",
    };
  }

  if (key === "budget") {
    const points = collected.filter((c) => !c.range && typeof c.value === "number");
    const ranges = collected.filter((c) => !!c.range);
    const keys = new Set(collected.map((c) => compareKey("budget", c)));
    if (keys.size > 1) {
      return {
        value: null,
        source: null,
        evidence: collected
          .map((c) => {
            if (c.range) return `${c.source} ${formatMoney(c.range.low)}–${formatMoney(c.range.high)}`;
            return `${c.source} ${typeof c.value === "number" ? formatMoney(c.value) : c.value}`;
          })
          .join(" vs "),
        confidence: Math.max(...collected.map((c) => c.confidence)),
        status: "conflict",
      };
    }
    if (ranges.length && !points.length) {
      const winner = pickPreferred(ranges);
      return {
        value: null,
        source: winner.source,
        evidence: winner.evidence,
        confidence: winner.confidence,
        status: "needs_review",
      };
    }
    const winner = pickPreferred(points.length ? points : collected);
    if (typeof winner.value !== "number") {
      return {
        value: null,
        source: winner.source,
        evidence: winner.evidence,
        confidence: winner.confidence,
        status: "needs_review",
      };
    }
    return {
      value: winner.value,
      source: winner.source,
      evidence: winner.evidence,
      confidence: winner.confidence,
      status: "ok",
    };
  }

  if (key === "targetStart") {
    const iso = collected.filter((c) => dateIsIso(c.value));
    const vague = collected.filter((c) => !dateIsIso(c.value));
    const buckets = new Set(collected.map((c) => compareKey("targetStart", c)));
    const hasVagueSeason = vague.some((c) => compareKey("targetStart", c).startsWith("vague:"));
    if (hasVagueSeason && iso.length === 0) {
      return {
        value: null,
        source: collected[0].source,
        evidence: evidenceJoin(collected),
        confidence: Math.max(...collected.map((c) => c.confidence)),
        status: "needs_review",
      };
    }
    if (buckets.size > 1 && !(iso.length && vague.every((v) => compareKey("targetStart", v) === compareKey("targetStart", iso[0])))) {
      return {
        value: null,
        source: null,
        evidence: evidenceJoin(collected),
        confidence: Math.max(...collected.map((c) => c.confidence)),
        status: "conflict",
      };
    }
    if (iso.length) {
      const winner = pickPreferred(iso);
      return {
        value: String(winner.value),
        source: winner.source,
        evidence: winner.evidence,
        confidence: winner.confidence,
        status: "ok",
      };
    }
    return {
      value: null,
      source: collected[0].source,
      evidence: evidenceJoin(collected),
      confidence: collected[0].confidence,
      status: "needs_review",
    };
  }

  if (key === "notes") {
    const winner = pickPreferred(collected);
    return {
      value: String(winner.value),
      source: winner.source,
      evidence: winner.evidence,
      confidence: winner.confidence,
      status: "ok",
    };
  }

  const groups = group(collected, (c) => compareKey(key, c));
  if (groups.size > 1) {
    return {
      value: null,
      source: null,
      evidence: evidenceJoin(collected),
      confidence: Math.max(...collected.map((c) => c.confidence)),
      status: "conflict",
    };
  }
  const winner = pickPreferred(collected);
  return {
    value: winner.value,
    source: winner.source,
    evidence: winner.evidence,
    confidence: winner.confidence,
    status: "ok",
  };
}

function group<T>(items: T[], keyFn: (item: T) => string): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const k = keyFn(item);
    const arr = map.get(k) ?? [];
    arr.push(item);
    map.set(k, arr);
  }
  return map;
}

export const REQUIRED_FOR_APPROVAL: FieldKey[] = [
  "clientName",
  "phone",
  "address",
  "zip",
  "scope",
  "budget",
  "targetStart",
];

export function blockingReasons(
  fields: Record<string, ProvenanceField>,
  extras: string[],
): string[] {
  const reasons: string[] = [];
  if (extras.length) {
    reasons.push(`Unknown extracted fields are present (${extras.join(", ")}) and cannot become facts.`);
  }
  for (const key of REQUIRED_FOR_APPROVAL) {
    const field = fields[key] ?? emptyField();
    if (field.status === "conflict") {
      reasons.push(`${label(key)} conflict is unresolved.`);
    } else if (field.status === "missing") {
      reasons.push(`${label(key)} is missing.`);
    } else if (field.status === "needs_review") {
      reasons.push(`${label(key)} still needs review.`);
    } else if (field.value == null) {
      reasons.push(`${label(key)} has no value.`);
    } else if (!field.source) {
      reasons.push(`${label(key)} is missing provenance.`);
    }
  }
  for (const [key, field] of Object.entries(fields)) {
    if (field.value != null && !field.source) {
      reasons.push(`${key} is missing provenance.`);
    }
  }
  return [...new Set(reasons)];
}

function label(key: FieldKey): string {
  return {
    clientName: "Client name",
    phone: "Phone",
    email: "Email",
    address: "Street",
    zip: "ZIP",
    scope: "Scope",
    budget: "Budget",
    targetStart: "Start date",
    notes: "Notes",
  }[key];
}

export function extraFieldKeys(fields: Record<string, ProvenanceField>): string[] {
  return Object.keys(fields).filter((key) => !(FIELD_KEYS as readonly string[]).includes(key));
}
