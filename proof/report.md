# Client Intake Operator proof

- Generated: 2026-09-03T05:15:20.711Z
- Commit: 4e53ca5082561ede9bbfdedda8fe7f861a363288
- Maturity: fixture-backed + internally tested + browser-verified
- Provider mode: fixture/local
- Real-provider eval: NOT RUN

## Extraction eval

- Field-level correctness: 33/33
- Missing-field detection: 2/2
- Contradiction detection: 3/3
- Hallucinations persisted: 0 (must be 0)
- Provenance coverage: 30/30

No labeled mismatches.

## Fault injection

Invariant: no hallucinated field persisted as an authoritative or working fact
Broken run failed as intended: true
Restored run green: true

## Screenshots

- proof/screenshots/desktop-canonical.png
- proof/screenshots/mobile-canonical.png

## Limitations

- Default extractor is a bounded fixture, not a paid model.
- PDFs are generated locally and parsed with unpdf; no OCR of scans.
- No live remodeling inbox, web form, or CRM is connected.
- Approval is a local reviewer action; nothing is written to a production job file.
