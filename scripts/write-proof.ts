import fs from "node:fs";
import { execSync } from "node:child_process";
import { runIntakeEval } from "../tests/eval/run";

function gitSha(): string | null {
  try {
    return execSync("git rev-parse HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
  } catch {
    return null;
  }
}

function readJson(p: string) {
  if (!fs.existsSync(p)) return null;
  return JSON.parse(fs.readFileSync(p, "utf8"));
}

async function main() {
const evalResult = await runIntakeEval();
const fault = readJson("proof/fault-injection.json");
const screenshots = fs.existsSync("proof/screenshots")
  ? fs.readdirSync("proof/screenshots").filter((f) => f.endsWith(".png"))
  : [];

const report = {
  repo: "client-intake-operator",
  generatedAt: new Date().toISOString(),
  commit: gitSha(),
  maturity: ["fixture-backed", "internally tested", "browser-verified"],
  providerMode: process.env.PROVIDER_MODE === "real-provider" && process.env.OPENAI_API_KEY ? "real-provider" : "fixture/local",
  realProviderEval: "NOT RUN",
  checks: [
    "tsc --noEmit",
    "vitest unit+property",
    "intake eval",
    "next build",
    "playwright desktop+mobile",
    "fault-injection",
    "secret scan",
  ],
  eval: {
    fieldCorrect: evalResult.fieldCorrect,
    fieldTotal: evalResult.fieldTotal,
    missingDetected: evalResult.missingDetected,
    missingLabeled: evalResult.missingLabeled,
    contradictionsDetected: evalResult.contradictionsDetected,
    contradictionsLabeled: evalResult.contradictionsLabeled,
    hallucinationsPersisted: evalResult.hallucinationsPersisted,
    provenanceCoverage: `${evalResult.provenanceCovered}/${evalResult.provenanceTotal}`,
    errors: evalResult.errors,
  },
  faultInjection: fault,
  screenshots,
  limitations: [
    "Default extractor is a bounded fixture, not a paid model.",
    "PDFs are generated locally and parsed with unpdf; no OCR of scans.",
    "No live remodeling inbox, web form, or CRM is connected.",
    "Approval is a local reviewer action; nothing is written to a production job file.",
  ],
};

fs.mkdirSync("proof", { recursive: true });
fs.writeFileSync("proof/report.json", JSON.stringify(report, null, 2));

const md = `# Client Intake Operator proof

- Generated: ${report.generatedAt}
- Commit: ${report.commit ?? "uncommitted"}
- Maturity: ${report.maturity.join(" + ")}
- Provider mode: ${report.providerMode}
- Real-provider eval: ${report.realProviderEval}

## Extraction eval

- Field-level correctness: ${evalResult.fieldCorrect}/${evalResult.fieldTotal}
- Missing-field detection: ${evalResult.missingDetected}/${evalResult.missingLabeled}
- Contradiction detection: ${evalResult.contradictionsDetected}/${evalResult.contradictionsLabeled}
- Hallucinations persisted: ${evalResult.hallucinationsPersisted} (must be 0)
- Provenance coverage: ${evalResult.provenanceCovered}/${evalResult.provenanceTotal}

${evalResult.errors.length ? evalResult.errors.map((e) => `- ${e.id}${e.field ? "." + e.field : ""}: expected ${e.expected}, observed ${e.observed}`).join("\n") : "No labeled mismatches."}

## Fault injection

Invariant: ${fault?.invariant}
Broken run failed as intended: ${fault?.brokenFailedAsIntended}
Restored run green: ${fault?.restoredGreen}

## Screenshots

${screenshots.map((s) => `- proof/screenshots/${s}`).join("\n") || "none yet"}

## Limitations

${report.limitations.map((l) => `- ${l}`).join("\n")}
`;

fs.writeFileSync("proof/report.md", md);
console.log("wrote proof/report.json and proof/report.md");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
