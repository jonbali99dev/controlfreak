# Controlfreak · Milestone 1 handoff

3 December 2026, Australia/Sydney. Base `7b5ae47` on current main; branch `codex/milestone-1-mobile-lists`. Milestone 0 findings read from `a691783` on the unmerged probe branch: no remote Work/Dot write proved. Manual app development is independent of that probe.

## Built

React/TypeScript/Vite with shadcn-style Radix Button and Dialog primitives. Compact square monochrome rows, visible checks/focus, phone safe-area navigation. Entry routes `/todo`, `/projects`, `/shopping`, project detail `/projects/:id`. Distinct manifest IDs/start URLs and PNG icons; shared backend. Date-only due dates display/group in Australia/Sydney. Dated/undated filtering, master due groups, active due counts, named lists and one sublist level, quick entry, edit/move, keyboard/touch reorder, completion, archive/restore. Projects store metadata, supported HTTPS conversation links with explicit project confirmation, and manual activity flags. Shopping supports quantities and persisted checks. No speculative quota/context bars or inference.

The Worker verifies signed Access JWT issuer, audience, expiry and owner email on **all routes**, including static assets and alternate hostnames. JSON mutations require same-origin Origin and reject cross-site Fetch Metadata. Reads use `GET /api/v1/workspace`; batches use `POST /api/v1/batches` and `Idempotency-Key`.

The domain action service validates strict operations and targets. D1 has indexed normalized projects/lists/items/chats, revisions, positions, archive times, receipts and before/after audit history. Workspace CAS, row changes and receipt are in one D1 transaction. Stale/racing writes fail safely; exact retries return the same receipt. Browser retries retain IDs and request keys after a lost response. Session expiry preserves form drafts in memory while unauthorized requests stop.

## Run and verify

```sh
npm ci --cache /tmp/controlfreak-npm-cache
npm run check
npm run test:e2e
```

`check` runs lint, TypeScript, Vitest domain/auth/D1 tests and the production build. `test:e2e` runs the built app in workerd/Miniflare with real local D1 and an ephemeral RSA-signed synthetic identity. Chromium executable defaults to `/usr/bin/chromium`; override `CHROMIUM_PATH` if necessary. The test harness binds app 3000 and fixture issuer 4319 **only on loopback**. It creates a new in-memory database for each run. Only synthetic task/project text is used. Fixture keys are ephemeral and never committed; the signer must never be deployed. Test state disappears when the harness stops.

Phone browser tests cover custom parent/sublist creation, one master record, date edits/counts, completion, moving, archive/restore, Shopping across full-route reloads, project/chat edits and flags, session expiry/recovery, unauthorized API access, cross-origin rejection, lost-save retries, 320/390/430px layouts, and distinct manifests. Screenshots are generated under `test-results/` and not committed. Actual iOS Home Screen installation, Safari auth persistence and email PIN delivery remain **not tested**: no physical iPhone or owner Access session is exposed here.

For local Cloudflare development with a real Access identity (this Cloud sandbox also needs `XDG_CONFIG_HOME=/tmp/controlfreak-config`):

```sh
cp .env.example .dev.vars
# Fill in issuer, application AUD, and the owner email. No inference keys required.
npm run build
npm run db:local
npm run preview
```

A verified JWT is still required on local routes. The test harness is the reproducible automated authenticated preview; it does not prove Jon's Access email login.

## Hosted owner preview: blocked setup, no public deployment

Observed Cloud environment has only SSH port 22; no HTTP preview portal. User reports HTTP Previews is absent from their UI. No `open_cloud_preview` tool is available. Cloudflare account read succeeded; Access apps returned HTTP 403 with `access.api.error.not_enabled`. No D1, Access application/policy, hostname, Worker deployment or paid service has been created. Default config disables workers.dev and preview aliases, so there is no unprotected alternate deployment route.

To finish the private phone preview:

1. In Cloudflare Zero Trust, enable Access using the Free plan and choose a team name. Enable One-time PIN as a login method. Confirm the exact owner email. Do not allow Everyone or a whole email domain.
2. Select an existing Cloudflare-managed domain and a dedicated preview hostname. Create an Access self-hosted application covering the **whole hostname**, all paths, with a single allow policy for that email. Record its application audience (AUD).
3. Create a separate preview D1 database on the Free tier. Set `CONTROLFREAK_D1_ID` in the build/deployment shell to the real preview database ID. The synthetic UUID in `cloudflare.config.ts` is for local development only. Keep production in a separate binding/config/database. Apply `migrations/0001_lists.sql` remotely to the preview database only.
4. Set the declared Worker secrets `ACCESS_TEAM_DOMAIN=https://TEAM.cloudflareaccess.com`, `ACCESS_AUD` and `OWNER_EMAIL`. Bind the protected preview hostname as a custom domain. Keep workers.dev and preview aliases disabled. Build/deploy using the current `cf` CLI after reviewing the concrete account/hostname config. Remote migrations use `cf d1 migrations apply DATABASE_ID --dir migrations` (without `--local`), only for the reviewed preview database.
5. Verify signed-out assets/API are blocked, owner email PIN sign-in works, a different identity is denied, a write survives reload and alternate routes/hostnames cannot bypass the owner policy. Repeat acceptance on an actual iPhone. Install each entry separately from its entry route in Safari and verify standalone launch, distinct icons/starts, shared data, reauthentication and bottom inset.

An SSH forward can show the local app on a desktop; it does not create a phone-accessible hosted URL. SSH is already enabled here. For connection details use this task's current environment ID and freshly verified host fingerprint; do not reuse IDs or keys from another chat.

## Design rulings / limits

- `cloudflare.config.ts` is a real typed `defineConfig` configuration for the current `cf` CLI and Cloudflare Vite plugin 2.0 release candidate. Dependencies are pinned to the tested release candidates. `npm run build` builds both Worker and assets to `.cloudflare/output/`; tests run that actual built Worker bundle. The earlier Wrangler configuration stub was removed after checking current documentation. Worker binding types are inferred from this config. `npm run types` generates optional local declarations; `npm run db:local` applies migrations using the same local binding ID. Future CLI/runtime upgrades need a new build and flow verification.
- Compatibility date `2026-07-30` matches the installed stable Miniflare/workerd runtime. Today's date was rejected as unsupported by that runtime. Upgrade the stable runtime and compatibility date together after testing.
- Initial workspace limit is 2,000 records; batch limit 25 operations / 16 KiB. Workspace CAS serializes writers. Only touched rows are upserted; history stores private before/after snapshots in D1, never diagnostics/Git. Larger datasets need audit retention and pagination planning.
- Drafts are in memory, not durable offline storage. Keep the existing tab open during reauthentication. No service worker caches private lists.
- Paste-and-review, optional MCP/OAuth, scheduled writes, other clients, reminders and verified usage telemetry remain later milestones.

## Review and observed results

Implementation checks and fresh review results are recorded below before committing. Hosted owner preview and actual iOS checks remain pending as above; local signed synthetic preview is a separate verification surface.

Final verification after review: `npm run check` passed (lint, typecheck, 13 Vitest tests, production build). `npm run test:e2e` passed all 12 tests against the JWT-authenticated local preview, including 320/390/430px sweep and all three manifests. Browser bundle: 319.06 kB (100.73 kB gzip), CSS 11.68 kB. No live owner authentication or real iOS install is claimed.


Fresh review found authenticated manifest credentials, missing in-editor sign-in, repeated date formatting, focus-refresh retry instability, same-key receipt races, optimistic completion rollback, stale reads, midnight rollover, invisible reorder neighbors, and archived chat destinations. All were addressed in one fix pass. Regression tests cover browser manifest requests via Chrome DevTools, the preserved draft/sign-in link, lost responses with focus refresh in both editor and quick entry, controlled real-D1 commit interleaving, two-tab completion conflicts, held stale responses, fake-clock Sydney midnight, sibling-only ordering, and archived chat targets. Date formatters are reused and due counts memoized by workspace/date. No minor findings were deferred.

## Milestone 2 addition

Paste-and-review and revision-guarded import undo are now implemented; see [Dot export and import runbook](dot-export.md) and [Milestone 2 verification](milestone-2-imports.md). Apply `migrations/0002_imports.sql` after `0001` in each isolated environment. The local migration script applies both in order; the E2E harness starts a fresh in-memory D1 with both migrations. No production or preview resources were provisioned. Hosted owner login and physical iOS verification remain pending. Direct MCP/OAuth remains gated on actual Work/Dot eligibility.

## Current owner preview authentication

Jon selected owner passkeys instead of Access/email PIN after Milestone 2. The live preview and current setup/recovery instructions are in [owner-preview.md](owner-preview.md). The Access setup above records the original Milestone 1 approach; it is not required for the passkey preview.
