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


Final review completed by a fresh reviewer on f70dd7e. One fix pass addressed all ten important findings: authenticated manifests, draft reauthentication link, date-count aggregation, body/key retention across refresh, receipt reconciliation on overlapping identical retries, authoritative conflict completion, read sequencing, visible-screen midnight rollover, visible sibling reordering, and active chat destinations. Unit and browser regressions reproduced failures before fixes; acceptance assertions use server-confirmed checks rather than racing controlled checkboxes. No deferred minor findings.

Ruling superseded: current Cloudflare cf docs were available at the canonical URL after the /index.md URL failed. Replaced the initial deployment metadata stub and Wrangler config with real cf defineConfig + Cloudflare Vite plugin. This now matches the plan. The tested release candidates are pinned; future upgrades require verification. No remote resources were created.

Design rulings remaining: workspace CAS/per-record revisions and touched-row upserts, 2000-record bound, compatibility date matching the installed stable test runtime, and explicit unavailable hosted/iOS checks. Review set aside only later-milestone integrations and unavailable owner/iOS surfaces; those stay pending rather than being represented as passed.

Final completion evidence: `npm run check` passed (lint, TypeScript, 13 Vitest tests, current cf build); `npm run test:e2e` passed 12/12 on the final built bundle. `npm run db:local` applied 0001_lists.sql successfully; `npm run types` generated .cloudflare/types/index.d.ts. `npm run preview` started Vite on port 3000; unauthenticated API returned HTTP 503 AUTH_NOT_CONFIGURED with secrets absent. Development subprocesses were stopped before final browser run. `git diff --check` passed. Hosted owner authentication and physical iOS tests remain pending. No outstanding code-review findings; no minor findings deferred.
