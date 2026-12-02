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

For local Cloudflare development with a real Access identity:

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
3. Create a separate preview D1 database on the Free tier. Replace the placeholder database ID in `wrangler.jsonc`. Keep production in a separate binding/config/database. Apply `migrations/0001_lists.sql` remotely to the preview database only.
4. Set `ACCESS_TEAM_DOMAIN=https://TEAM.cloudflareaccess.com`, `ACCESS_AUD` and `OWNER_EMAIL` as Worker variables. Bind the protected preview hostname as a custom domain. Keep workers.dev and preview aliases disabled. Deploy the production build using Wrangler after reviewing the concrete account/hostname config.
5. Verify signed-out assets/API are blocked, owner email PIN sign-in works, a different identity is denied, a write survives reload and alternate routes/hostnames cannot bypass the owner policy. Repeat acceptance on an actual iPhone. Install each entry separately from its entry route in Safari and verify standalone launch, distinct icons/starts, shared data, reauthentication and bottom inset.

An SSH forward can show the local app on a desktop; it does not create a phone-accessible hosted URL. SSH is already enabled here. For connection details use this task's current environment ID and freshly verified host fingerprint; do not reuse IDs or keys from another chat.

## Design rulings / limits

- `wrangler.jsonc` is the CLI's actual schema-validated deployment file; `cloudflare.config.ts` records the deployment contract. No unsupported CLI API is fabricated.
- Compatibility date `2026-07-30` matches the installed stable Miniflare/workerd runtime. Today's date was rejected as unsupported by that runtime. Upgrade the stable runtime and compatibility date together after testing.
- Initial workspace limit is 2,000 records; batch limit 25 operations / 16 KiB. Workspace CAS serializes writers. Only touched rows are upserted; history stores private before/after snapshots in D1, never diagnostics/Git. Larger datasets need audit retention and pagination planning.
- Drafts are in memory, not durable offline storage. Keep the existing tab open during reauthentication. No service worker caches private lists.
- Paste-and-review, optional MCP/OAuth, scheduled writes, other clients, reminders and verified usage telemetry remain later milestones.

## Review and observed results

Implementation checks and fresh review results are recorded below before committing. Hosted owner preview and actual iOS checks remain pending as above; local signed synthetic preview is a separate verification surface.

Observed verification before review: `npm run check` passed (lint, typecheck, 10 Vitest tests, production build). `npm run test:e2e` passed all 6 tests against the JWT-authenticated local preview, including 320/390/430px sweep and all three manifests. Browser bundle: 318.35 kB (100.51 kB gzip), CSS 11.68 kB. No live owner authentication or real iOS install is claimed.
