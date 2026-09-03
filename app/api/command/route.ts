import { NextResponse } from "next/server";
import { z } from "zod";
import { approveCase, ingestPacket, rejectField, requestClarification, resolveConflict, seedCanonical } from "@/lib/domain/engine";
import { persistEngine, readSnapshot, saveStore, defaultNow } from "@/lib/domain/store";
import { packets } from "@/lib/fixtures";
import { FIELD_KEYS } from "@/lib/domain/types";

export const dynamic = "force-dynamic";

const fieldKey = z.enum(FIELD_KEYS as unknown as [typeof FIELD_KEYS[number], ...typeof FIELD_KEYS[number][]]);

const commandSchema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("reset") }),
  z.object({ op: z.literal("seed") }),
  z.object({ op: z.literal("ingestCase"), caseId: z.string() }),
  z.object({ op: z.literal("approve"), caseId: z.string() }),
  z.object({
    op: z.literal("resolveConflict"),
    caseId: z.string(),
    field: fieldKey,
    winner: z.enum(["form", "email", "pdf", "human"]),
    value: z.union([z.string(), z.number()]).optional(),
  }),
  z.object({
    op: z.literal("requestClarification"),
    caseId: z.string(),
    fields: z.array(fieldKey).min(1),
    note: z.string().min(1),
  }),
  z.object({ op: z.literal("rejectField"), caseId: z.string(), field: fieldKey }),
]);

export async function POST(req: Request) {
  const body = commandSchema.parse(await req.json());

  if (body.op === "reset") {
    saveStore({ now: defaultNow(), cases: [], providerMode: "fixture" });
    const { snapshot } = readSnapshot();
    return NextResponse.json(snapshot);
  }

  const current = readSnapshot();
  const { engine } = current;

  if (body.op === "seed") {
    await seedCanonical(engine);
    return NextResponse.json(persistEngine(engine));
  }

  if (body.op === "ingestCase") {
    const packet = packets[body.caseId];
    if (!packet) return NextResponse.json({ error: "unknown_packet" }, { status: 404 });
    await ingestPacket(engine, packet);
    return NextResponse.json(persistEngine(engine));
  }

  if (body.op === "approve") {
    const result = approveCase(engine, body.caseId);
    const snap = persistEngine(engine);
    if (!result.ok) {
      return NextResponse.json({ ...snap, error: result.reason });
    }
    return NextResponse.json(snap);
  }

  if (body.op === "resolveConflict") {
    resolveConflict(engine, body.caseId, body.field, body.winner, body.value);
    return NextResponse.json(persistEngine(engine));
  }

  if (body.op === "requestClarification") {
    requestClarification(engine, body.caseId, body.fields, body.note);
    return NextResponse.json(persistEngine(engine));
  }

  if (body.op === "rejectField") {
    rejectField(engine, body.caseId, body.field);
    return NextResponse.json(persistEngine(engine));
  }

  return NextResponse.json({ error: "unhandled" }, { status: 400 });
}
