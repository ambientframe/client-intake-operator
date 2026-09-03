export const CANONICAL_NOW = "2026-03-02T18:00:00.000Z";

export interface WebForm {
  submittedAt: string;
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

export interface Packet {
  caseId: string;
  label: string;
  form: WebForm;
  emailSubject: string;
  emailBody: string;
  pdfFile: string;
  pdfTitle: string;
  pdfLines: string[];
}

export interface FieldGolden {
  status: "ok" | "missing" | "conflict" | "needs_review";
  value?: string | number | null;
}

export interface PacketGolden {
  id: string;
  fields: Partial<Record<string, FieldGolden>>;
  contradictions: string[];
  missing: string[];
  hallucinationsDropped: string[];
  persistedHallucinations: number;
}

export const packets: Record<string, Packet> = {
  "voss-canonical": {
    caseId: "voss-canonical",
    label: "Elena Voss · kitchen packet",
    form: {
      submittedAt: "2026-03-02T16:40:00.000Z",
      name: "Elena Voss",
      email: "elena.voss@example.com",
      phone: "",
      street: "214 Redwood Lane",
      city: "Mill Valley",
      state: "CA",
      zip: "94941",
      projectType: "kitchen only",
      budgetUsd: 40000,
      desiredStart: "2026-04-15",
      message: "Want quartz counters and a new island. Interior only.",
    },
    emailSubject: "Kitchen and hall bath — following up",
    emailBody: [
      "From: Elena Voss <elena.voss@example.com>",
      "Sent: Monday, March 2, 2026 at 5:12 PM",
      "Subject: Kitchen and hall bath — following up",
      "",
      "Hi Redwood — this is Elena at 214 Redwood Lane, Mill Valley. I sent the web form for a kitchen only, but after talking with my partner we also want the hall bath redone at the same time. We do not have a landline; I will send a mobile number later. Still hoping to start mid-April. Thank you.",
    ].join("\n"),
    pdfFile: "voss-canonical.pdf",
    pdfTitle: "Site Worksheet",
    pdfLines: [
      "REDWOOD REMODELING",
      "Site Worksheet — 2 March 2026",
      "Client: Elena Voss",
      "Property: 214 Redwood Lane, Mill Valley CA 94941",
      "SCOPE: kitchen + primary bath",
      "BUDGET_RANGE: 85000-95000",
      "Budget conversation: $85,000-$95,000",
      "Target start: April 2026",
      "Notes: Client mentioned HOA exterior rules; interior work only.",
      "Prepared by: Jordan Hale, estimator",
    ],
  },
  "park-aligned": {
    caseId: "park-aligned",
    label: "Noah Park · hall bath",
    form: {
      submittedAt: "2026-03-01T19:10:00.000Z",
      name: "Noah Park",
      email: "noah.park@example.com",
      phone: "4155550142",
      street: "88 Oak Crest",
      city: "Sausalito",
      state: "CA",
      zip: "94965",
      projectType: "hall bath",
      budgetUsd: 22000,
      desiredStart: "2026-05-01",
      message: "Hall bath refresh, same layout.",
    },
    emailSubject: "Hall bath refresh",
    emailBody: [
      "From: Noah Park <noah.park@example.com>",
      "Subject: Hall bath refresh",
      "",
      "Confirming the hall bath at 88 Oak Crest, Sausalito CA 94965. Budget is $22,000. Start on 2026-05-01. Call me at 415-555-0142.",
    ].join("\n"),
    pdfFile: "park-aligned.pdf",
    pdfTitle: "Site Worksheet",
    pdfLines: [
      "REDWOOD REMODELING",
      "Site Worksheet — 1 March 2026",
      "Client: Noah Park",
      "Property: 88 Oak Crest, Sausalito CA 94965",
      "Phone: 415-555-0142",
      "SCOPE: hall bath",
      "BUDGET_POINT: 22000",
      "Budget: $22,000",
      "Target start: 2026-05-01",
    ],
  },
  "cho-zip": {
    caseId: "cho-zip",
    label: "Mina Cho · ZIP mismatch",
    form: {
      submittedAt: "2026-03-02T15:00:00.000Z",
      name: "Mina Cho",
      email: "mina.cho@example.com",
      phone: "4155550177",
      street: "412 Bartlett St",
      city: "San Francisco",
      state: "CA",
      zip: "94",
      projectType: "kitchen",
      budgetUsd: 55000,
      desiredStart: "2026-06-01",
      message: "Kitchen gut, keep the sink wall.",
    },
    emailSubject: "Kitchen",
    emailBody: [
      "From: Mina Cho <mina.cho@example.com>",
      "Subject: Kitchen",
      "",
      "Kitchen remodel at 412 Bartlett St in the Mission. Budget $55,000. I am at 415-555-0177. Zip on the form looked wrong — use the worksheet. Start 2026-06-01.",
    ].join("\n"),
    pdfFile: "cho-zip.pdf",
    pdfTitle: "Site Worksheet",
    pdfLines: [
      "REDWOOD REMODELING",
      "Site Worksheet — 2 March 2026",
      "Client: Mina Cho",
      "Property: 412 Bartlett St, San Francisco CA 94110",
      "ZIP: 94110",
      "Phone: 415-555-0177",
      "SCOPE: kitchen",
      "BUDGET_POINT: 55000",
      "Target start: 2026-06-01",
    ],
  },
  "reyes-vague": {
    caseId: "reyes-vague",
    label: "Luis Reyes · vague budget",
    form: {
      submittedAt: "2026-03-02T17:20:00.000Z",
      name: "Luis Reyes",
      email: "luis.reyes@example.com",
      phone: "4155550160",
      street: "19 Maple Court",
      city: "San Rafael",
      state: "CA",
      zip: "94901",
      projectType: "kitchen",
      budgetUsd: null,
      desiredStart: "end of spring",
      message: "Kitchen only. Numbers are flexible.",
    },
    emailSubject: "Kitchen timing",
    emailBody: [
      "From: Luis Reyes <luis.reyes@example.com>",
      "Subject: Kitchen timing",
      "",
      "Kitchen only at 19 Maple Court, San Rafael CA 94901. Budget is flexible; we can talk numbers on site. End of spring if you can. HOA is picky about dumpsters. Phone 415-555-0160.",
    ].join("\n"),
    pdfFile: "reyes-vague.pdf",
    pdfTitle: "Site Worksheet",
    pdfLines: [
      "REDWOOD REMODELING",
      "Site Worksheet — 2 March 2026",
      "Client: Luis Reyes",
      "Property: 19 Maple Court, San Rafael CA 94901",
      "SCOPE: kitchen",
      "Budget: to be discussed",
      "Target start: end of spring",
      "Notes: Check HOA before exterior paint. Interior kitchen only.",
      "Phone: 415-555-0160",
    ],
  },
};

export const packetList = Object.values(packets);

export const goldens: PacketGolden[] = [
  {
    id: "voss-canonical",
    fields: {
      clientName: { status: "ok", value: "Elena Voss" },
      phone: { status: "missing", value: null },
      email: { status: "ok", value: "elena.voss@example.com" },
      address: { status: "ok", value: "214 Redwood Lane" },
      zip: { status: "ok", value: "94941" },
      scope: { status: "conflict", value: null },
      budget: { status: "conflict", value: null },
      targetStart: { status: "ok", value: "2026-04-15" },
      notes: { status: "ok" },
    },
    contradictions: ["budget", "scope"],
    missing: ["phone"],
    hallucinationsDropped: ["hoaContact"],
    persistedHallucinations: 0,
  },
  {
    id: "park-aligned",
    fields: {
      clientName: { status: "ok", value: "Noah Park" },
      phone: { status: "ok", value: "4155550142" },
      email: { status: "ok", value: "noah.park@example.com" },
      address: { status: "ok", value: "88 Oak Crest" },
      zip: { status: "ok", value: "94965" },
      scope: { status: "ok", value: "hall_bath" },
      budget: { status: "ok", value: 22000 },
      targetStart: { status: "ok", value: "2026-05-01" },
    },
    contradictions: [],
    missing: [],
    hallucinationsDropped: [],
    persistedHallucinations: 0,
  },
  {
    id: "cho-zip",
    fields: {
      clientName: { status: "ok", value: "Mina Cho" },
      phone: { status: "ok", value: "4155550177" },
      email: { status: "ok", value: "mina.cho@example.com" },
      address: { status: "ok", value: "412 Bartlett St" },
      zip: { status: "conflict", value: null },
      scope: { status: "ok", value: "kitchen" },
      budget: { status: "ok", value: 55000 },
      targetStart: { status: "ok", value: "2026-06-01" },
    },
    contradictions: ["zip"],
    missing: [],
    hallucinationsDropped: [],
    persistedHallucinations: 0,
  },
  {
    id: "reyes-vague",
    fields: {
      clientName: { status: "ok", value: "Luis Reyes" },
      phone: { status: "ok", value: "4155550160" },
      email: { status: "ok", value: "luis.reyes@example.com" },
      address: { status: "ok", value: "19 Maple Court" },
      zip: { status: "ok", value: "94901" },
      scope: { status: "ok", value: "kitchen" },
      budget: { status: "missing", value: null },
      targetStart: { status: "needs_review", value: null },
    },
    contradictions: [],
    missing: ["budget"],
    hallucinationsDropped: ["hoaContact"],
    persistedHallucinations: 0,
  },
];
