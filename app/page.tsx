"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { EngineSnapshot, FieldKey, IntakeCase } from "@/lib/domain/types";
import { FIELD_KEYS, FIELD_LABELS } from "@/lib/domain/types";
import { formatFieldValue, formatWhen } from "@/lib/format";

async function post(op: Record<string, unknown>) {
  const res = await fetch("/api/command", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(op),
  });
  if (!res.ok) throw new Error(await res.text());
  return (await res.json()) as EngineSnapshot;
}

export default function Page() {
  const [snap, setSnap] = useState<EngineSnapshot | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [sourceTab, setSourceTab] = useState<"form" | "email" | "pdf">("form");
  const [error, setError] = useState<string | null>(null);
  const [humanValue, setHumanValue] = useState("");
  const [humanField, setHumanField] = useState<FieldKey>("phone");

  const refresh = useCallback(async () => {
    const res = await fetch("/api/state");
    setSnap(await res.json());
  }, []);

  useEffect(() => {
    refresh().catch((e) => setError(String(e)));
  }, [refresh]);

  const rec = useMemo(() => {
    if (!snap?.cases.length) return null;
    return snap.cases.find((c) => c.caseId === selected) ?? snap.cases[0];
  }, [snap, selected]);

  async function run(op: Record<string, unknown>) {
    setError(null);
    try {
      const next = await post(op);
      setSnap(next);
      if (next.error) setError(next.error);
      if (next.cases[0]) setSelected((cur) => cur ?? next.cases[0].caseId);
    } catch (e) {
      setError(String(e));
    }
  }

  return (
    <main className="page">
      <header className="mast">
        <div className="mast-inner">
          <div>
            <div className="kicker">Redwood Remodeling · Mill Valley · fixture-backed</div>
            <h1>Client Intake Operator</h1>
            <p className="lede">
              Messy bid requests become a reviewable record with source evidence, or they stay
              blocked. Extraction never becomes the job file until a person approves it.
            </p>
          </div>
          <div className="actions">
            <button onClick={() => run({ op: "seed" })}>Load canonical packet</button>
            <button className="secondary" onClick={() => run({ op: "reset" })}>
              Reset
            </button>
          </div>
        </div>
      </header>

      {error ? <p className="notice">{error}</p> : null}

      <div className="row">
        <aside className="stack">
          <div className="card">
            <div className="kicker" style={{ color: "var(--muted)" }}>
              Shop clock {snap ? formatWhen(snap.now) : "—"}
            </div>
            <p className="evidence">
              Provider: {snap?.providerMode ?? "fixture"} · {snap?.cases.length ?? 0} packets
            </p>
          </div>
          {(snap?.cases ?? []).map((item) => (
            <button
              key={item.caseId}
              className={rec?.caseId === item.caseId ? "case-btn active" : "case-btn"}
              onClick={() => setSelected(item.caseId)}
            >
              <strong>{item.label}</strong>
              <div className="meta">
                {item.state.replaceAll("_", " ")} · {item.contradictions.length} conflicts · {item.missing.length} missing
              </div>
            </button>
          ))}
          <button className="secondary" onClick={() => run({ op: "ingestCase", caseId: "cho-zip" })}>
            Ingest ZIP mismatch
          </button>
          <button className="secondary" onClick={() => run({ op: "ingestCase", caseId: "reyes-vague" })}>
            Ingest vague budget
          </button>
          {!snap?.cases.length ? <div className="empty">No packets yet. Load the canonical Voss intake.</div> : null}
        </aside>

        <section>
          {!rec ? (
            <div className="card empty">Select a packet to compare sources with the normalized record.</div>
          ) : (
            <CaseDetail
              rec={rec}
              sourceTab={sourceTab}
              setSourceTab={setSourceTab}
              humanField={humanField}
              setHumanField={setHumanField}
              humanValue={humanValue}
              setHumanValue={setHumanValue}
              run={run}
            />
          )}
        </section>
      </div>
    </main>
  );
}

function CaseDetail({
  rec,
  sourceTab,
  setSourceTab,
  humanField,
  setHumanField,
  humanValue,
  setHumanValue,
  run,
}: {
  rec: IntakeCase;
  sourceTab: "form" | "email" | "pdf";
  setSourceTab: (t: "form" | "email" | "pdf") => void;
  humanField: FieldKey;
  setHumanField: (k: FieldKey) => void;
  humanValue: string;
  setHumanValue: (v: string) => void;
  run: (op: Record<string, unknown>) => Promise<void>;
}) {
  const source = rec.sources[sourceTab];
  return (
    <>
      <div className="card">
        <div className="kicker" style={{ color: "var(--muted)" }}>
          {rec.caseId} · received {formatWhen(rec.receivedAt)}
        </div>
        <h2>{rec.label}</h2>
        <p>
          {rec.authoritative
            ? "This record is approved and authoritative."
            : "Nothing here is a job-file fact until a reviewer approves it."}
        </p>
        <span className={`badge ${rec.state === "approved" ? "ok" : rec.contradictions.length ? "conflict" : "warn"}`}>
          {rec.state.replaceAll("_", " ")}
        </span>
        {rec.hallucinationsDropped.map((h) => (
          <span key={h} className="badge warn">
            dropped {h}
          </span>
        ))}
      </div>

      <div className="inspector">
        <div>
          <h3>What happened</h3>
          <p>{rec.lastWhat}</p>
        </div>
        <div>
          <h3>Why</h3>
          <p>{rec.lastWhy}</p>
        </div>
        <div>
          <h3>Now</h3>
          <p>{rec.state.replaceAll("_", " ")}</p>
        </div>
        <div>
          <h3>Needs human</h3>
          <p>{rec.blockingReasons[0] ?? (rec.authoritative ? "Nothing waiting." : "Approval still required.")}</p>
        </div>
        <div>
          <h3>Next</h3>
          <p>{rec.nextAction}</p>
        </div>
      </div>

      <div className="compare">
        <div className="card">
          <h3>Source evidence</h3>
          <div className="source-tabs">
            {(["form", "email", "pdf"] as const).map((tab) => (
              <button key={tab} className={sourceTab === tab ? "active" : ""} onClick={() => setSourceTab(tab)}>
                {tab === "form" ? "Web form" : tab === "email" ? "Email" : "PDF worksheet"}
              </button>
            ))}
          </div>
          <div className="kicker" style={{ color: "var(--muted)" }}>
            {source.label}
          </div>
          <pre className="source-body">{source.body}</pre>
        </div>

        <div className="card">
          <h3>Normalized record</h3>
          <div className="fields">
            {FIELD_KEYS.map((key) => {
              const field = rec.fields[key];
              const cands = rec.candidates[key] ?? [];
              return (
                <div key={key} className={`field-row ${field.status}`}>
                  <div className="label">{FIELD_LABELS[key]}</div>
                  <div>
                    <div className="value">
                      {field.status === "conflict" ? "unresolved" : formatFieldValue(field.value, key)}
                    </div>
                    <div>
                      {field.source ? <span className={`badge ${field.source}`}>{field.source}</span> : null}
                      <span className={`badge ${field.status}`}>{field.status.replaceAll("_", " ")}</span>
                    </div>
                    <div className="evidence">{field.evidence}</div>
                    {field.status === "conflict" && !rec.authoritative ? (
                      <div className="field-actions">
                        {cands.map((c) => (
                          <button
                            key={c.source}
                            className="secondary"
                            onClick={() =>
                              run({
                                op: "resolveConflict",
                                caseId: rec.caseId,
                                field: key,
                                winner: c.source,
                              })
                            }
                          >
                            Choose {c.source}
                          </button>
                        ))}
                        <button className="secondary" onClick={() => run({ op: "rejectField", caseId: rec.caseId, field: key })}>
                          Reject field
                        </button>
                      </div>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="card">
        <h3>Reviewer actions</h3>
        <p className="evidence">
          Critical ambiguity cannot silently become the job file. Supply a human value, choose a
          source winner, or ask the client to clarify.
        </p>
        <div className="human-row">
          <select value={humanField} onChange={(e) => setHumanField(e.target.value as FieldKey)} aria-label="Field to supply">
            {FIELD_KEYS.map((key) => (
              <option key={key} value={key}>
                {FIELD_LABELS[key]}
              </option>
            ))}
          </select>
          <input
            value={humanValue}
            onChange={(e) => setHumanValue(e.target.value)}
            placeholder="Human value (callback number, budget, …)"
            aria-label="Human value"
          />
          <button
            onClick={() =>
              run({
                op: "resolveConflict",
                caseId: rec.caseId,
                field: humanField,
                winner: "human",
                value: humanField === "budget" ? Number(humanValue) : humanValue,
              })
            }
          >
            Record as human
          </button>
        </div>
        <div className="actions">
          <button
            className="secondary"
            onClick={() =>
              run({
                op: "requestClarification",
                caseId: rec.caseId,
                fields: rec.missing.length ? rec.missing : rec.contradictions.length ? rec.contradictions : ["phone"],
                note: "Need a callback number and a single agreed budget/scope before we write the job file.",
              })
            }
          >
            Request clarification
          </button>
          <button disabled={rec.authoritative || rec.blockingReasons.length > 0} onClick={() => run({ op: "approve", caseId: rec.caseId })}>
            Approve record
          </button>
        </div>
        {rec.blockingReasons.length ? (
          <ul className="evidence">
            {rec.blockingReasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        ) : null}
      </div>
    </>
  );
}
