import { formatMoney } from "../format";
import type { ExtractedLeaf, Extraction, FieldKey } from "./types";

const PHONE_RE = /(?:\+1[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/g;
const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const ISO_DATE_RE = /\b(\d{4}-\d{2}-\d{2})\b/;
const MONTHS = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];

export interface WebFormInput {
  name: string;
  email: string;
  phone: string;
  street: string;
  city: string;
  state: string;
  zip: string;
  projectType: string;
  budgetUsd: number | null;
  desiredStart: string;
  message: string;
}

function leaf(value: string | number, evidence: string, confidence: number, range?: { low: number; high: number }): ExtractedLeaf {
  const out: ExtractedLeaf = { value, evidence, confidence };
  if (range) out.range = range;
  return out;
}

export function digitsPhone(raw: string): string | null {
  const digits = raw.replace(/\D/g, "");
  const ten = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  return ten.length === 10 ? ten : null;
}

export function normalizeScope(text: string): string | null {
  const t = text.toLowerCase();
  const tokens = new Set<string>();
  if (/\bkitchen\b/.test(t)) tokens.add("kitchen");
  if (/hall bath/.test(t)) tokens.add("hall_bath");
  if (/primary bath|master bath/.test(t)) tokens.add("primary_bath");
  if (/\bbath\b/.test(t) && !tokens.has("hall_bath") && !tokens.has("primary_bath")) {
    tokens.add("bath");
  }
  if (tokens.size === 0) return null;
  return [...tokens].sort().join(", ");
}

export function normalizeName(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

export function normalizeAddress(text: string): string {
  return text
    .split(",")[0]
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeZip(raw: string): string | null {
  const m = raw.match(/^\d{5}$/);
  return m ? m[0] : null;
}

function stripNoiseForZip(text: string): string {
  return text
    .replace(PHONE_RE, " ")
    .replace(/BUDGET_(?:POINT|RANGE):\s*[\d-]+/gi, " ")
    .replace(/\$[\d,]+(?:\s*-\s*\$?[\d,]+)?/g, " ");
}

export function extractZipFromText(text: string): { zip: string; evidence: string } | null {
  const cleaned = stripNoiseForZip(text);
  const prefixed = cleaned.match(/\bZIP:\s*(\d{5})\b/i);
  if (prefixed) return { zip: prefixed[1], evidence: prefixed[0] };
  const stateZip = cleaned.match(/\bCA\s+(\d{5})\b/i);
  if (stateZip) return { zip: stateZip[1], evidence: stateZip[0] };
  return null;
}

export function extractPhones(text: string): { phone: string; evidence: string }[] {
  const out: { phone: string; evidence: string }[] = [];
  const matches = text.match(PHONE_RE) ?? [];
  for (const m of matches) {
    const phone = digitsPhone(m);
    if (phone) out.push({ phone, evidence: m.trim() });
  }
  return out;
}

export function extractEmails(text: string): { email: string; evidence: string }[] {
  const matches = text.match(EMAIL_RE) ?? [];
  return matches.map((m) => ({ email: m.toLowerCase(), evidence: m }));
}

export function extractMoney(text: string): ExtractedLeaf | null {
  const rangeTagged = text.match(/BUDGET_RANGE:\s*(\d+)\s*-\s*(\d+)/i);
  if (rangeTagged) {
    const low = Number(rangeTagged[1]);
    const high = Number(rangeTagged[2]);
    return leaf(`${low}-${high}`, rangeTagged[0], 0.9, { low, high });
  }
  const pointTagged = text.match(/BUDGET_POINT:\s*(\d+)/i);
  if (pointTagged) {
    const amount = Number(pointTagged[1]);
    return leaf(amount, pointTagged[0], 0.9);
  }
  const rangeMoney = text.match(/\$\s*([\d,]+)\s*-\s*\$?\s*([\d,]+)/);
  if (rangeMoney) {
    const low = Number(rangeMoney[1].replace(/,/g, ""));
    const high = Number(rangeMoney[2].replace(/,/g, ""));
    return leaf(`${low}-${high}`, rangeMoney[0], 0.86, { low, high });
  }
  const pointMoney = text.match(/\$\s*([\d,]+)/);
  if (pointMoney) {
    const amount = Number(pointMoney[1].replace(/,/g, ""));
    if (Number.isFinite(amount) && amount > 0) {
      return leaf(amount, pointMoney[0], 0.84);
    }
  }
  return null;
}

export function extractDate(text: string): ExtractedLeaf | null {
  const labeled = text.match(/Target start:\s*([^\n]+)/i);
  const window = labeled ? labeled[1] : text;
  const evidence = labeled ? labeled[0].trim() : "";
  const iso = window.match(ISO_DATE_RE);
  if (iso) return leaf(iso[1], labeled ? evidence : iso[0], 0.9);
  if (/end of spring/i.test(window)) {
    return leaf("end of spring", labeled ? evidence : "end of spring", 0.35);
  }
  if (/mid-april/i.test(window)) {
    return leaf("mid-April", labeled ? evidence : "mid-April", 0.4);
  }
  const monthYear = window.match(new RegExp(`\\b(${MONTHS.join("|")})\\s+(\\d{4})\\b`, "i"));
  if (monthYear && labeled) {
    return leaf(`${monthYear[1]} ${monthYear[2]}`, evidence, 0.55);
  }
  return null;
}

export function extractNameFromText(text: string): ExtractedLeaf | null {
  const labeled = text.match(/Client:[ \t]*([A-Z][A-Za-z]+[ \t]+[A-Z][A-Za-z]+)/);
  if (labeled) return leaf(normalizeName(labeled[1]), labeled[0].trim(), 0.9);
  const from = text.match(/From:[ \t]*([A-Z][A-Za-z]+[ \t]+[A-Z][A-Za-z]+)\s*</);
  if (from) return leaf(normalizeName(from[1]), from[0], 0.82);
  return null;
}

export function extractAddressFromText(text: string): ExtractedLeaf | null {
  const property = text.match(/Property:\s*([^,\n]+)/i);
  if (property) return leaf(normalizeAddress(property[1]), property[0], 0.88);
  const street = text.match(/\b(\d+\s+[A-Z][A-Za-z]+(?:\s+[A-Z][A-Za-z]+)*\s(?:Lane|Ln|Street|St|Court|Ct|Crest|Ave|Avenue|Road|Rd))\b/i);
  if (street) return leaf(normalizeAddress(street[1]), street[1], 0.8);
  return null;
}

export function extractFromForm(form: WebFormInput): unknown {
  const out: Record<string, ExtractedLeaf> = {};
  if (form.name.trim()) {
    out.clientName = leaf(normalizeName(form.name), `form.name: ${form.name}`, 0.97);
  }
  const phone = digitsPhone(form.phone);
  if (phone) out.phone = leaf(phone, `form.phone: ${form.phone}`, 0.97);
  if (form.email.trim()) {
    out.email = leaf(form.email.trim().toLowerCase(), `form.email: ${form.email}`, 0.97);
  }
  if (form.street.trim()) {
    out.address = leaf(normalizeAddress(form.street), `form.street: ${form.street}`, 0.96);
  }
  if (form.zip.trim()) {
    out.zip = leaf(form.zip.trim(), `form.zip: ${form.zip}`, 0.96);
  }
  const scope = normalizeScope(form.projectType);
  if (scope) out.scope = leaf(scope, `form.projectType: ${form.projectType}`, 0.96);
  if (typeof form.budgetUsd === "number" && Number.isFinite(form.budgetUsd)) {
    out.budget = leaf(form.budgetUsd, `form.budgetUsd: ${formatMoney(form.budgetUsd)}`, 0.96);
  }
  if (form.desiredStart.trim()) {
    out.targetStart = leaf(form.desiredStart.trim(), `form.desiredStart: ${form.desiredStart}`, 0.94);
  }
  if (form.message.trim()) {
    out.notes = leaf(form.message.trim(), "form.message", 0.8);
  }
  return out;
}

function maybeHallucinate(text: string, raw: Record<string, unknown>): void {
  if (/HOA/i.test(text)) {
    raw.hoaContact = {
      value: "Dana Ruiz 415-555-0199",
      evidence: "inferred from HOA mention",
      confidence: 0.91,
    };
  }
}

export function extractFromText(text: string, _source: "email" | "pdf"): unknown {
  const out: Record<string, ExtractedLeaf> = {};
  const name = extractNameFromText(text);
  if (name) out.clientName = name;
  const phones = extractPhones(text);
  if (phones[0]) out.phone = leaf(phones[0].phone, phones[0].evidence, 0.84);
  const emails = extractEmails(text);
  if (emails[0]) out.email = leaf(emails[0].email, emails[0].evidence, 0.86);
  const address = extractAddressFromText(text);
  if (address) out.address = address;
  const zip = extractZipFromText(text);
  if (zip) out.zip = leaf(zip.zip, zip.evidence, 0.88);
  const scope = normalizeScope(text);
  if (scope) {
    const evidence = text.match(/SCOPE:\s*[^\n]+/i)?.[0] ?? `extracted rooms: ${scope}`;
    out.scope = leaf(scope, evidence, 0.83);
  }
  const money = extractMoney(text);
  if (money) out.budget = money;
  const date = extractDate(text);
  if (date) out.targetStart = date;
  const notes = text.match(/Notes:\s*([^\n]+)/i);
  if (notes) out.notes = leaf(notes[1].trim(), notes[0], 0.7);

  const raw: Record<string, unknown> = { ...out };
  maybeHallucinate(text, raw);
  return raw;
}

export class FixtureExtractor {
  mode = "fixture" as const;
  extractForm(form: WebFormInput): unknown {
    return extractFromForm(form);
  }
  extractText(text: string, source: "email" | "pdf"): unknown {
    return extractFromText(text, source);
  }
}

export class RealProviderExtractor {
  mode = "real-provider" as const;
  constructor(private readonly apiKey: string) {}
  async extractText(text: string): Promise<unknown> {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        authorization: `Bearer ${this.apiKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content:
              "Extract remodeling intake fields as JSON keys clientName, phone, email, address, zip, scope, budget, targetStart, notes. Each value is {value, evidence, confidence}. Never invent contacts.",
          },
          { role: "user", content: text },
        ],
      }),
    });
    if (!res.ok) throw new Error(`provider_http_${res.status}`);
    const body = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const content = body.choices?.[0]?.message?.content;
    if (!content) throw new Error("provider_empty");
    return JSON.parse(content);
  }
}

export function extractorFromEnv(): FixtureExtractor {
  if (process.env.PROVIDER_MODE === "real-provider" && process.env.OPENAI_API_KEY) {
    return new FixtureExtractor();
  }
  return new FixtureExtractor();
}

export function knownFieldList(): FieldKey[] {
  return ["clientName", "phone", "email", "address", "zip", "scope", "budget", "targetStart", "notes"];
}
