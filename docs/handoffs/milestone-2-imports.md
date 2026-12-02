# Milestone 2 · Imports and guarded undo

3 December 2026 (Australia/Sydney). Base: merged mobile app `06a6b0b`; branch `codex/milestone-2-imports`. Product brief and development plan read from main, Milestone 0 findings read from `a691783`. User authorized merging Milestone 1 PR #2 and then building this milestone. Its 13-test baseline and build passed before merge.

## Changes and decisions

- Addition-only JSON imports with strict validation, streaming 16 KiB request limit, at most 25 operations, plain text titles up to 200 characters and quantity up to 80. Date-only task due dates survive without instant conversion.
- One selected destination per preview. Split mixed task/shopping exports to match list kind. Owner Access and same-origin protections cover preview, apply and undo.
- Immutable canonical previews last 15 minutes; their stable item IDs and internal colon-delimited request key feed the shared D1 action transaction. A provenance row linking owner, preview and receipt commits atomically with the records/history. Destination kind and append positions are resolved under the same workspace CAS. No app writes before owner apply. Applied retries return the original receipt; changed generic payloads conflict under the same key. Object key order is insignificant, array order is significant. Legacy exact-payload receipt retries remain supported.
- New audit rows store touched records rather than full workspace snapshots. Undo archives import additions through expected-revision guards, atomically, without adding a deletion capability. A later edit blocks the entire inverse batch. Import payloads/audits remain private in D1; expired preview payloads and audit history have no automatic retention deletion in this increment.
- Least-privilege addition actors require the correct kind scope and explicit allowed destination. Scope/allowlist removal is rechecked even on retries. No network adapter or token-to-actor path is enabled; OAuth and actual revoked-grant proof remain conditional on eligible client evidence.
- No backend inference, paid infrastructure, deployment, transcript ingestion or schedule. Direct Dot eligibility is still unproved, as documented in [the export handoff](dot-export.md). Actual phone installation, owner PIN authentication and a live Dot receipt are separate outstanding checks.

## Reproduce

```sh
npm ci --cache /tmp/controlfreak-npm-cache
npm run check
npm run test:e2e
```

Run build and E2E sequentially: the test server reads the built asset directory. Do not rebuild that directory during a test run. The loopback-only harness signs synthetic owner JWTs with ephemeral keys and uses real local D1; it never disables production auth or uses personal list data. It applies migrations `0001` and `0002`. See the prior [overview](controlfreak-overview.md) for private hosted setup and pending physical iPhone checks.

## Verification evidence

Final checks after the review fix pass:

- `npm run check`: passed lint, TypeScript, **34 Vitest Worker/unit tests**, and the production Worker/UI build. The build reports upstream Zod pure-annotation warnings; they do not fail the build.
- `npm run test:e2e`: **19 passed**, against the built Worker, signed synthetic JWTs, and real in-memory D1. Includes all 12 original mobile tests and 7 import flows. 320/390/430px entry routes remain verified.
- `git diff --check`: passed. Import receipt screenshot inspected at `test-results/import-phone.png`; only synthetic item text and receipt IDs.

The served paste flow reviews Milk/Eggs quantities without saving, applies after explicit owner action, loses the committed HTTP response, blocks Escape/Close from discarding the unresolved preview, retries the same ID, independently reads exactly one set of rows, then loses/retries undo and confirms all imported rows archived. The date-only task flow confirms the stored date, performs a later manual edit, and proves undo returns a revision conflict without changing that edit. Auth expiration preserves pasted text; direct unauthenticated/cross-origin/oversized/tampered requests are denied. Same-named sublists display ancestry and ID. No MCP write route is served.

Worker tests additionally exercise invalid whole batches, strict fields, 25-operation/title limits, unused expired previews, cross-owner denial, archived destinations, canonical object-key retries, changed-payload conflicts, separate actor keys, removed scope/allowlist denial on retry, concurrent same-preview writes, SQL-triggered failure of the second item (including rollback of the first item, workspace revision and receipt/history), later-edit inverse rollback, and successful retry after the SQL failure. Review regressions cover forged/legacy import-like keys, canonical replay integrity, kind changes, a valid non-ASCII batch whose derived actions exceed 16 KiB, and append ordering across two reviewed previews plus an intervening manual addition.

A fresh reviewer identified six Important findings; each received a reproducing regression and was fixed in one pass. No Important findings are deferred. The reviewer could initially not run due to a usage limit; it subsequently completed. No second review was substituted for regression/full-suite verification.

Deferred minor: malformed internal narrow-actor payloads can throw TypeError rather than stable `INVALID_BATCH` before schema validation. No current network route accepts those actors. Fix this before enabling any external MCP adapter. The evidence-wording and result-placeholder notes were resolved while completing this handoff.

Synthetic receipts are development evidence only. No hosted owner login, physical iOS install or actual Dot-to-app write receipt was obtained.
