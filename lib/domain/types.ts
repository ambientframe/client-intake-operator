export type FieldSource = "form" | "email" | "pdf" | "human";
export type FieldStatus = "ok" | "missing" | "conflict" | "needs_review";
export type DecisionSource = "deterministic" | "model" | "human";

export const FIELD_KEYS = [
  "clientName",
  "phone",
  "email",
  "address",
  "zip",
  "scope",
  "budget",
  "targetStart",
  "notes",
] as const;

export type FieldKey = (typeof FIELD_KEYS)[number];

export const CRITICAL_FIELDS: readonly FieldKey[] = ["budget", "phone", "scope"];

export const FIELD_LABELS: Record<FieldKey, string> = {
  clientName: "Client",
  phone: "Phone",
  email: "Email",
  address: "Street",
  zip: "ZIP",
  scope: "Scope",
  budget: "Budget",
  targetStart: "Start",
  notes: "Notes",
};

export type CaseState = "received" | "needs_review" | "ready" | "clarification_requested" | "approved";

export interface ProvenanceField {
  value: string | number | null;
  source: FieldSource | null;
  evidence: string;
  confidence: number;
  status: FieldStatus;
}

export interface Candidate {
  value: string | number;
  source: Exclude<FieldSource, "human">;
  evidence: string;
  confidence: number;
  range?: { low: number; high: number };
}

export interface ExtractedLeaf {
  value: string | number;
  evidence: string;
  confidence: number;
  range?: { low: number; high: number };
}

export type Extraction = Partial<Record<FieldKey, ExtractedLeaf>>;

export interface TimelineEntry {
  at: string;
  type: string;
  what: string;
  why: string;
  source: DecisionSource;
}

export interface Clarification {
  fields: FieldKey[];
  note: string;
  requestedAt: string;
}

export interface IntakeCase {
  caseId: string;
  label: string;
  state: CaseState;
  receivedAt: string;
  sources: {
    form: { label: string; body: string };
    email: { label: string; body: string };
    pdf: { label: string; body: string; file: string };
  };
  fields: Record<string, ProvenanceField>;
  candidates: Record<string, Candidate[]>;
  contradictions: FieldKey[];
  missing: FieldKey[];
  hallucinationsDropped: string[];
  schemaInvalidDropped: string[];
  clarification: Clarification | null;
  lastWhy: string;
  lastWhat: string;
  nextAction: string;
  blockingReasons: string[];
  timeline: TimelineEntry[];
  approvedAt: string | null;
  authoritative: boolean;
}

export interface EngineSnapshot {
  now: string;
  cases: IntakeCase[];
  providerMode: "fixture" | "real-provider";
  error?: string;
}

export function emptyField(): ProvenanceField {
  return {
    value: null,
    source: null,
    evidence: "Not present in form, email, or PDF.",
    confidence: 0,
    status: "missing",
  };
}

export function emptyFields(): Record<FieldKey, ProvenanceField> {
  return Object.fromEntries(FIELD_KEYS.map((key) => [key, emptyField()])) as Record<FieldKey, ProvenanceField>;
}

export function isFieldKey(key: string): key is FieldKey {
  return (FIELD_KEYS as readonly string[]).includes(key);
}
