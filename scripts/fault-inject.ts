import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const schemaPath = path.join(process.cwd(), "lib/domain/schema.ts");
const original = fs.readFileSync(schemaPath, "utf8");
const from = "export const DROP_UNKNOWN_EXTRACTION_KEYS = true;";
const to = "export const DROP_UNKNOWN_EXTRACTION_KEYS = false;";

if (!original.includes(from)) {
  throw new Error("fault injection target not found: DROP_UNKNOWN_EXTRACTION_KEYS");
}

fs.writeFileSync(schemaPath, original.replace(from, to));

const failing = spawnSync(
  path.join("node_modules", ".bin", "vitest"),
  ["run", "tests/unit/packets.test.ts", "-t", "hallucinated HOA"],
  { encoding: "utf8" },
);

fs.writeFileSync(schemaPath, original);

const restored = spawnSync(
  path.join("node_modules", ".bin", "vitest"),
  ["run", "tests/unit/packets.test.ts", "-t", "hallucinated HOA"],
  { encoding: "utf8" },
);

const report = {
  invariant: "no hallucinated field persisted as an authoritative or working fact",
  defect: "disabled DROP_UNKNOWN_EXTRACTION_KEYS so extractor extras (HOA contact) persist as fields",
  brokenExitCode: failing.status,
  brokenFailedAsIntended: (failing.status ?? 1) !== 0,
  restoredExitCode: restored.status,
  restoredGreen: restored.status === 0,
  brokenStderrTail: (failing.stderr + failing.stdout).slice(-1500),
};

fs.mkdirSync("proof", { recursive: true });
fs.writeFileSync("proof/fault-injection.json", JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));

if (!report.brokenFailedAsIntended || !report.restoredGreen) {
  process.exit(1);
}
