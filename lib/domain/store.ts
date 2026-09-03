import fs from "node:fs";
import path from "node:path";
import { CANONICAL_NOW } from "../fixtures";
import { createEngine, snapshot, type IntakeEngine } from "./engine";
import type { IntakeCase } from "./types";

const DATA_DIR = path.join(process.cwd(), "data");
const STORE_PATH = path.join(DATA_DIR, "store.json");

export interface PersistedStore {
  now: string;
  cases: IntakeCase[];
  providerMode: "fixture" | "real-provider";
}

export function defaultNow(): string {
  return CANONICAL_NOW;
}

export function loadStore(): PersistedStore {
  if (!fs.existsSync(STORE_PATH)) {
    return { now: defaultNow(), cases: [], providerMode: "fixture" };
  }
  return JSON.parse(fs.readFileSync(STORE_PATH, "utf8")) as PersistedStore;
}

export function saveStore(store: PersistedStore): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(STORE_PATH, JSON.stringify(store, null, 2));
}

export function engineFromStore(store: PersistedStore): IntakeEngine {
  const engine = createEngine(store.now);
  engine.providerMode = store.providerMode;
  for (const rec of store.cases) {
    engine.cases.set(rec.caseId, rec);
  }
  return engine;
}

export function persistEngine(engine: IntakeEngine): ReturnType<typeof snapshot> {
  const snap = snapshot(engine);
  saveStore({ now: snap.now, cases: snap.cases, providerMode: snap.providerMode });
  return snap;
}

export function readSnapshot(): { store: PersistedStore; engine: IntakeEngine; snapshot: ReturnType<typeof snapshot> } {
  const store = loadStore();
  const engine = engineFromStore(store);
  return { store, engine, snapshot: snapshot(engine) };
}
