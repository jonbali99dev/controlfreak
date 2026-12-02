# Owner-only Cloudflare preview

3 December 2026 (Australia/Sydney). PR #3 merged as `5dbf86b` after fresh `npm run check` (34 Worker/unit tests, lint, typecheck and build) and `npm run test:e2e` (19 passed). No app-code changes are needed for the initial deployment.

## Current state

**Preview is not deployed. No working preview URL or signed-out HTTP result is claimed yet.** The account's Access APIs reject requests with HTTP 403, code 9999, `access.api.error.not_enabled`. The owner must complete Zero Trust onboarding. Hostname and owner-email choices are pending in the originating chat.

Cloudflare account: `d784094a1968ac2f658c476271c94cdd`. Its existing Workers subdomain is `jonbali99dev`; the complete zone listing contains no custom domains. Proposed hostname, pending owner selection: `controlfreak-preview.jonbali99dev.workers.dev`. Proposed exact owner email, pending confirmation: the email displayed by the connected account. No policy granting that address has been created.

Separate preview D1 created and independently read back:

- Name: `controlfreak-owner-preview`
- ID: `8aa84f6f-d56b-4289-a9a2-215c428df3b8`
- Location: Oceania, primary query served in Sydney
- Applied/tracked migrations: `0001_lists.sql`, `0002_imports.sql`
- Synthetic fixtures: 1 project, 3 lists, 2 items, 0 batches and 0 import previews
- `PRAGMA foreign_key_check`: no violations
- Existing `overhead-sample-settings` database was not modified. No app production database or resource was created or reused.

The [seed SQL](../../scripts/owner-preview/seed.sql) contains only synthetic data. It was applied once to the new, empty preview database; do not rerun it over owner edits. Migration tracking uses the schema from the installed `cf` CLI. The empty `Preview groceries` import destination already contains one separately seeded item, `Synthetic oats`; no Milk/Eggs import has been saved.

## Remaining setup

1. Owner selects the hostname and confirms the exact allowlisted email. For a custom hostname, the selected domain must first be available in this Cloudflare account. The existing workers.dev hostname is a supported alternative for this personal preview.
2. Owner completes Cloudflare Zero Trust onboarding using the Free plan. Cloudflare currently requires plan selection and may require payment details even for Free; the agent must not enter payment details or select a paid plan. Source: [Zero Trust setup](https://developers.cloudflare.com/cloudflare-one/setup/).
3. Re-read Access organization, identity providers and applications. Enable a One-time PIN identity provider. Create a reusable Access policy allowing **only the confirmed email**. Create a self-hosted app covering the **entire selected hostname**, with only that policy and PIN provider. Read it back and verify no Everyone, email-domain, bypass or service-token allowance. Avoid changing other account-wide policies.
4. Build the merged app with `CONTROLFREAK_D1_ID` set to the separate preview ID above. Use the pinned `cf` CLI and current `cloudflare.config.ts`, not a Wrangler config. Deploy only the dedicated `controlfreak-preview` Worker with real Access issuer/audience and the confirmed owner email in Worker secrets. Never upload fixture JWT signers or add an authentication bypass. Keep preview/version aliases disabled. If choosing workers.dev, enable that one hostname only after its Access application/policy is in place; otherwise keep workers.dev disabled and attach only the chosen protected custom domain. Keep default local configuration fail-closed.
5. Verify deployment settings/bindings and read back Access application and policy. Send signed-out requests to `/`, `/todo`, `/shopping`, `/projects`, `/api/v1/workspace`, `/api/v1/batches`, import-preview routes, manifests and actual built asset paths. They must redirect to the correct Access login or deny access, never return private assets/data or accept writes. Invalid/forged identity must not bypass the Worker's own JWT check. Check disabled workers.dev/preview aliases for alternate access paths.
6. Record the actual URL, deployed version, Access app/AUD, policy/provider IDs, preview binding, code revision, signed-out HTTP evidence and rollback state here. The owner then performs the following iPhone checks; do not claim those passed from desktop emulation.

Cloudflare documents Access protection for workers.dev deployment, version and preview URLs: [workers.dev access](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/). No public hostname should be enabled without that protection.

## Owner iPhone acceptance

After the agent supplies the verified deployed URL:

1. In iPhone Safari, open the supplied `/shopping` URL. Enter the confirmed owner email, request the PIN and enter it yourself. Confirm the app loads and shows **Preview groceries** and **Synthetic oats**. Record whether PIN delivery and authentication worked. A different identity must not get access.
2. Use Safari's **Add to Home Screen** from `/shopping`. Launch the new icon and record whether it opens Shopping in standalone mode, retains/re-establishes the owner session and has a usable bottom inset. Repeat from `/todo` and `/projects` if you want all three entries; they should share data and have distinct start routes. Record device, iOS version and any sign-in loop.
3. Ask your existing Dot chat: “Export two selected shopping additions for Controlfreak: Milk, quantity 2 L; Eggs, quantity 12. Return only version 1 JSON operations using shopping.add. I will paste and review in Preview groceries. Do not claim it was saved.”
4. In the Home Screen app, choose **Import list**, select **Shopping / Preview groceries [preview-groceries]**, paste Dot's JSON and select **Review changes**. Confirm only Milk · 2 L and Eggs · 12 appear in the review, then **Apply import**. Record the actual receipt ID.
5. Close the receipt dialog, reload, and verify exactly one Milk and one Eggs item alongside the separate seeded oats. If an apply response is lost, retry the same open review rather than generating a new import. Optionally test **Undo import** before closing: all imported additions should archive together, and a later manual edit should block undo.

This checks a **Dot-generated paste import**. It does not prove direct Work/Dot MCP write eligibility, which remains a separate Milestone 0 gate.

## Rollback

If any signed-out check exposes app content or writes, disable the preview hostname immediately and preserve the database for diagnosis; do not weaken Access or replace the owner policy with bypass. Before changing an existing Worker, retain its previous deployed version/settings. This is a dedicated preview Worker/database: code rollback must not modify unrelated Workers, production data or account policies. Deleting the seeded database is not necessary to disable the preview.
