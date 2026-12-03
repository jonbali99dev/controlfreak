# Controlfreak Implementation Plan

> For coding agents: Use superpowers:executing-plans for the milestone assigned in your chat. Track checks with the boxes below.

**Goal**

Give Jon one private list app on his phone and a way to push selected changes from his existing chats.

**Architecture**

Cloudflare serves the app and stores its lists. The browser, reviewed imports, and optional remote MCP tools call the same server-side action service. Jon's existing chat clients provide inference.

**Tech stack**

Cloudflare Workers, Workers Static Assets, D1, Cloudflare Access, React, TypeScript, Vite, shadcn/ui, Vitest, Playwright, and, when enabled, Streamable HTTP MCP and OAuth.

**Spec**

[Controlfreak product brief](../../product-brief.md). The limits and defaults below are initial implementation decisions and can be adjusted after real use.

## Global constraints

- For the owner preview, use the owner-only passkey flow selected by Jon on 3 December 2026: private one-time enrollment, verified WebAuthn origin/RP/user verification, hashed server-side sessions and recovery. Legacy Access mode still validates the signed Access identity/audience on the browser API. Protect production and preview routes including alternate hostnames. Use Access-compatible separate routes or hostname for OAuth discovery/authorization and MCP. Validate MCP bearer tokens at the protected resource for issuer, audience, expiry, grant and scope. Only the owner can consent or approve imports. Keep browser cookie and agent bearer authorization separate.
- Run no model inference from the app or Worker. No paid AI API key, provider billing account, transcript ingestion, browser scraping, or autonomous background chat polling. Use infrastructure plans that fit the intended use and obtain Jon's approval before enabling paid infrastructure.
- Store activity and audit details needed for undo. Keep auth tokens, raw chat transcripts, and personal list contents out of diagnostics and Git. Use synthetic fixture data in preview.
- Use `Australia/Sydney` as the initial display and due-date timezone. Store date-only due dates as calendar dates and timed reminders as instants. A selected due date stays that date.
- Each milestone runs from the current merged code on a dedicated branch and ends with a checked commit or PR and a handoff. Keep app data and migrations isolated per environment. Add test scripts in Milestone 1, with `npm run check` covering lint, typecheck, unit and Worker tests and `npm run test:e2e` covering served flows. Verify applicable phone flows on iOS in addition to desktop emulation.

## Review focus

- Simultaneous or retried writes from two surfaces must avoid duplicate records, partial changes, and lost updates. Milestone 2.
- MCP tool instructions, browser/import payloads, and task text are input. The server independently authorizes each operation and validates targets. Milestones 1 and 2.
- Access expiration midway through a flow must preserve an unsaved form while stopping unauthorized reads and writes. Milestone 1.
- Archived ancestors and due dates around local midnight must affect lists and counters consistently. Milestone 1.
- A supported client may expose read but block write, or report quota without context. Verify those capabilities independently. Milestones 0 and 3.

## Milestone 0 · Prove the ChatGPT Work / Dot path

**Files**

Create `docs/handoffs/dot-compatibility.md` and, only if the test setup needs it, a disposable fixture under `experiments/dot-probe/`. Keep the probe off production routes and data.

- [ ] Check OpenAI's current custom connection and personal plugin documentation and Jon's actual available plugin setup. Record which surface is in use, such as Work on desktop, Work on web or phone, or a specific Dot chat. Ask Jon for any interactive sign-in or install that requires him.
- [ ] Use an authenticated disposable remote MCP endpoint with one synthetic reversible write tool and a short receipt. Try a write from the intended ChatGPT Work/Dot session with the existing subscription. Confirm the change on the server and remove the fixture. Record plan type if known, client, session, exact scope, whether a confirmation was shown, and the result. A read or successful install alone does not satisfy this proof.
- [ ] Record whether a new chat can invoke the tool, whether the existing Dot chat can invoke it, and whether phone or scheduled use was exercised. Mark untested surfaces separately. If write access is unavailable, document the blocker and give Dot the batch export instruction from Milestone 2. Do not buy a plan or depend on publishing a public app to pass this milestone.

**Acceptance**

A written compatibility result with evidence for each tested surface. Manual phone app and paste import can proceed while a signed-in test is pending.

## Milestone 1 · Build the phone app and private list service

**Files**

Create `cloudflare.config.ts` using the current Cloudflare CLI guidance for new Workers projects, `migrations/0001_lists.sql`, `src/worker/index.ts`, `src/worker/browser-auth.ts`, `src/domain/contracts.ts`, `src/domain/lists.ts`, `src/ui/`, `public/manifests/`, `tests/worker/lists.test.ts`, `tests/e2e/mobile.spec.ts`, and `docs/handoffs/controlfreak-overview.md`.

**Interfaces**

In `contracts.ts`, define `Actor`, `Scope`, `ActionBatch`, and `BatchReceipt`. A batch contains `version: 1` and an ordered array of discriminated operations. An operation supplies a target ID or uses the active import destination for a create. Existing-record edits require `expectedRevision`. A receipt returns the batch ID, applied count and up to five affected IDs. API errors return a stable code and, when applicable, the offending operation index. Define `applyBatch(db: D1Database, actor: Actor, batch: ActionBatch, requestId: string): Promise<BatchReceipt>` in the action service. The browser uses `GET /api/v1/workspace` and `POST /api/v1/batches` with an idempotency key. Keep UI state independent of client-specific integrations.

- [ ] Set up Cloudflare, React/Vite, shadcn/ui and test scripts. Add D1 constraints and indexes for projects, linked chats, lists, items, and batch receipts/history. Use stable IDs, an ordering field, revisions, and archive timestamps. Start with one parent level for sublists, reject cycles, and hide descendants of archived parents until restored. Scope chat links to supported HTTPS destinations and require the user to confirm a suggested project match.
- [ ] Implement private read and mutation routes with Access identity verification and same-origin mutation checks. Implement create, edit, move, reorder, complete, archive, and restore. Each persisted batch writes records, the revision changes, and its receipt/history atomically. Use revision guards and D1 constraints so a failed operation leaves the batch unapplied.
- [ ] Build `/todo`, `/projects`, and `/shopping` plus project detail. Add fast entry, editable tab order, explicit Move controls, archive and restore, due sections, active due counts, and the default master view. Render project metadata and native chat links with a manual activity flag. Give each Home Screen entry its own manifest ID and start URL while sharing the authenticated backend.
- [ ] Test `groupsDatesAtSydneyMidnight`, `restoresArchivedParentWithoutDuplicatingItems`, `rejectsUnauthorizedDirectApiAccess`, `keepsUnsavedDraftOnExpiredSession`, and `sharesUpdatesAcrossEntryRoutes`. Verify the due count and master view immediately reflect a completion and a move. Test with `npm run check` and `npm run test:e2e`. Check actual iOS install and auth behavior for each entry. Record any unavailable device verification.
- [ ] Commit the increment and update the handoff with the run commands, bindings, test data setup, preview route and observed results.

**Acceptance**

On an owner-authenticated phone, create a task in a custom sublist, see it once in the master view, move it, archive and restore it, then open Shopping from its own Home Screen entry and check off an item.

## Milestone 2 · Ship paste-and-review and eligible Dot writes

**Files**

Extend `src/domain/contracts.ts` and `src/domain/lists.ts`. Add `src/worker/imports.ts`, `src/ui/import/`, `tests/worker/imports.test.ts`, `tests/e2e/import.spec.ts`, and `docs/handoffs/dot-export.md`. If an eligible client was demonstrated, add `src/worker/mcp/`, `tests/worker/mcp.test.ts`, and `docs/handoffs/connectors.md`.

**Interfaces**

Paste format is JSON with `version: 1` and `operations`. Example:

```json
{"version":1,"operations":[{"op":"shopping.add","title":"Milk","quantity":"2 L"},{"op":"shopping.add","title":"Eggs","quantity":"12"}]}
```

Support `tasks.add` with an optional `dueDate` in `YYYY-MM-DD` and `shopping.add` with an optional string quantity. Jon selects the destination during review. When agent edits are enabled, use explicit IDs and expected revisions for `tasks.update`. Use `POST /api/v1/import-previews` to return the validated preview and an owner-bound, short-lived preview ID. Apply through `POST /api/v1/import-previews/:id/apply`, showing the committed result. Expose MCP `list_targets`, `list_items`, and `apply_batch` with the same validation and a small schema. Read queries require an explicit list and cap results at 25. Use per-connection `tasks:read`, `tasks:add`, `tasks:update`, `shopping:read`, and `shopping:add` capabilities and an allowlist of destination IDs. Give the first connector only add scopes and any read scopes Jon needs. Expand to update only once preview approval and undo are verified.

- [x] Implement paste/review/apply. Use strict schema validation, a 16 KiB body limit and 25 operations per batch, plain text titles capped at 200 characters, and reject an entire batch if an operation is invalid. Bind a preview to the owner and its canonical payload for 15 minutes. Show an understandable list of changes and clearly identify the destination before applying.
- [x] Write Dot's reusable export instruction. When Jon says “send this to Controlfreak,” collect just the selected additions or edits, use the authorized tool once if available, and report its receipt. For paste export, produce one JSON batch of supported additions and no surrounding prose. Ask Jon to choose a destination or resolve ambiguity. Suggestions stay in chat or the reviewed import until he chooses to apply them.
- [ ] If the connection is supported, implement the OAuth-protected adapter on Workers and enforce scopes and list allowlists in the action service. Allow only requested, scoped additions to commit immediately. Agent edits submit a proposal for owner approval in the signed-in app. Avoid exposing agent deletion, archive, permissions, or repo access. Rate-limit write requests from authenticated connections to 10 attempts per connection per minute, returning `429` when exceeded. Provide a way to revoke each grant, and reject revoked grants on the next request.
- [x] Scope idempotency to owner/connection plus request ID, compare the canonical payload on retry, and return a conflict for the same key with different content. Use a caller-generated repeatable request ID in the MCP contract. Store actor, receipt, timestamps, and minimal inverse data for undo. Undo checks recorded revisions so a later manual edit is preserved.
- [x] Test `rejectsInvalidBatchWithoutPartialWrites`, `returnsSameReceiptOnRetry`, `conflictsOnReusedKeyWithChangedPayload`, `rejectsExpiredPreview`, `rejectsOutOfScopeTargetAndRevokedGrant` when MCP is enabled, `rejectsStaleRevisionDuringConcurrentWrite`, and `preservesLaterEditOnUndo`. Run `npm run check` and `npm run test:e2e`. Record one real Dot-to-app receipt when the configured client supports write access.

**Acceptance**

Jon can generate groceries in his existing chat, paste or send one batch, and see the exact resulting items in the private phone list. Retry leaves a single batch. A failed or unavailable agent connection leaves manual editing and paste import available.

Implementation and local verification: [Milestone 2 handoff](../../handoffs/milestone-2-imports.md). Conditional MCP/OAuth item remains deferred because Milestone 0 did not demonstrate eligible Work/Dot writes. Hosted owner login and physical iOS remain untested; checked implementation/tests above refer to the authenticated synthetic local surface.

## Milestone 3 · Additional clients, reminders, and usage indicators

**Files**

Extend `docs/handoffs/connectors.md` and `docs/handoffs/controlfreak-overview.md`. Keep optional implementation in `src/worker/reminders/`, `src/worker/telemetry/`, and `src/ui/indicators/` with corresponding Worker and UI tests.

- [ ] Connect Claude or Gemini only after testing the exact client and account. Reuse the same schema and separate OAuth grants, then verify authorized appends, cross-list denials, and revocation. Document desktop and phone availability independently. Leave paste import available to any client. Use Codex for development and diagnostics.
- [ ] If phone notifications are wanted, add opt-in Web Push with a distinct subscription per installed web app, server-side scheduling, cancellation on completion/archive, and delivery deduplication per reminder and subscription. Prove that a future reminder fires on an installed iPhone web app in Sydney time with Controlfreak closed. Verify stale subscriptions and daylight-saving boundaries. Reminder delivery makes zero AI calls.
- [ ] Evaluate supported telemetry from the actual host before building indicators. Where eligible, accept authenticated snapshots of short/weekly quota and active-thread context, with source, observation time, actual window/reset, and an expiry. Codex App Server is a candidate for Codex sessions. Use only known windows, and use the shorter real window when it is five hours. Hide unavailable bars or individual context indicators, show stale data as unavailable, and keep activity dots tied to confirmed update events or manual flags. Add accessible names and a tap detail for the docked blue/red bars. Test `hidesUnavailableOrExpiredTelemetry` and `showsActualWindowAndReset`.
- [ ] Consider a scheduled Dot review after interactive writes are verified. Confirm scheduling on that account can call the connector with the intended authority. Start with an explicit schedule that creates proposals for review and one bounded batch per run. Keep schedule management in ChatGPT and always record whether the test was interactive or scheduled.

**Acceptance**

Each enabled enhancement has separate evidence from its actual client, phone, or telemetry source. The core app has no dependency on these enhancements.
