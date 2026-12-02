# Milestone 1 execution ledger

Plan: docs/superpowers/plans/2026-12-03-controlfreak.md. Base 7b5ae47. Dedicated clean Cloud checkout, branch codex/milestone-1-mobile-lists.

Milestone 0 read from origin/m0 a691783; direct Dot write pending. No dependency on its unmerged probe code.

Pre-flight: domain contracts feed Worker and React; one action service owns mutations and visibility. All browser routes use verified Access JWTs, mutation requests require same-origin JSON.

Ruling: retain Wrangler's schema-validated wrangler.jsonc alongside cloudflare.config.ts deployment contract — CLI supports predictable local D1 and tests; no remote resources or paid services enabled.

Ruling: use workspace-wide optimistic revision plus per-record expectedRevision and transactional history — serializes concurrent writers without lost updates; full bounded workspace snapshots cost more writes than granular updates at larger scale. Initial personal workspace bounded at 2000 records.

Pending: implementation, tests, review, authenticated hosted preview (environment currently only has SSH), real iOS device check.

Domain/auth/D1: 10 tests passed. Browser acceptance: 5 tests passed including a lost-save regression (RED: two records; GREEN: one) and expired-session draft recovery. Added phone width/manifest sweep for final run.

Ruling update: persist only touched rows under the workspace CAS, retaining snapshot audit history — avoids rewriting unrelated rows and keeps a 25-operation batch within a small statement budget.

Ruling: pin compatibility date to 2026-07-30, the installed stable workerd/Miniflare maximum; 2026-12-03 failed with ERR_FUTURE_COMPATIBILITY_DATE. Revisit with a stable runtime upgrade.

Hosted preview blocked by missing HTTP preview capability and Cloudflare Access not enabled (observed 403). User reports no HTTP Previews UI. SSH is enabled; no forwarding tool offered. Actual iOS device unavailable.

All six phone-browser tests pass. `npm run check` passed with 10 domain/auth/D1 tests and production build. Ready for fresh whole-branch review; no merge or deployment performed.
