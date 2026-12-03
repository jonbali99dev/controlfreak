# Dot → Controlfreak export

Milestone 2, 3 December 2026 (Australia/Sydney). Built on merged mobile app `06a6b0b` (PR #2).

See the [live MCP handoff](live-mcp.md) for the app-hosted connector and rollout checks.

## Reusable instruction for Dot and other chats

> When I say “send this to Controlfreak,” collect only the additions or edits I explicitly selected. Ask me to resolve ambiguous titles, dates, quantities, or destinations. Suggestions stay in this chat until I select them. If an authorized Controlfreak tool is available, first establish its destination and granted scopes, call it once with one bounded batch and a caller-generated repeatable request ID, and report only its actual receipt. On an uncertain response, retry the identical request ID and payload; never make a new request ID to resolve uncertainty. Edits require explicit IDs, expected revisions and owner approval; never treat a proposal as a committed edit. Do not assume a tool exists or that an installed plugin grants writes.
>
> Otherwise use paste export: produce exactly one JSON object with `version: 1` and `operations`, with no Markdown fence or surrounding prose. Export only `tasks.add` with `title` and optional `dueDate` in `YYYY-MM-DD`, or `shopping.add` with `title` and optional string `quantity`. Use one destination kind per batch; split task and shopping additions. Maximum 25 operations, each plain text title 1–200 characters, quantity at most 80 characters, total UTF-8 JSON under 16 KiB. Ask me to split larger selections. Do not export edits, archive, delete, or permissions in the paste fallback. I choose the destination, review and apply in Controlfreak. An export is not a saved result. Never say it was saved without an app receipt. Do not use transcript sync, background polling or an inference API.

Shopping example:

```json
{"version":1,"operations":[{"op":"shopping.add","title":"Milk","quantity":"2 L"},{"op":"shopping.add","title":"Eggs","quantity":"12"}]}
```

To Do example (date stays a calendar date in Sydney):

```json
{"version":1,"operations":[{"op":"tasks.add","title":"Call the workshop","dueDate":"2026-12-04"}]}
```

## Paste, review, apply and undo

1. Open `/todo` or `/shopping`, choose **Import list**, choose an active destination and paste the JSON. Sublists are valid destinations. Create the list first if needed.
2. Select **Review changes**. Nothing is saved to the list yet. Check the destination and every title, quantity or due date. A task export requires a To Do list; shopping requires a Shopping list. Unsupported operations or one invalid operation reject the entire batch.
3. Select **Apply import** within 15 minutes. The app shows the committed count and receipt ID. If the response is lost, use **Apply import** again in the same dialog: it resolves the same preview and receipt without duplicating items. Keep the dialog open while reconnecting or signing in again. The draft is in memory, not durable across reloads.
4. Use **Undo import** before closing the receipt dialog to archive every imported item atomically. A later edit/completion/move/archive of any imported item blocks the entire undo; that edit is preserved. Retrying undo returns its original receipt. Archived items can be restored manually. Closing/reloading the dialog does not undo a committed import. Keep the receipt ID if later API undo is needed.

Changing or closing an uncommitted review does not apply it. Following an uncertain apply response, retry to resolve it before starting another import. A new review is a new intentional batch even when its text matches an earlier import.

## HTTP contract

All routes use the authenticated owner identity selected for the deployment: an owner passkey session for the current preview, or signed Access identity in legacy Access mode. Agent bearer credentials do not authenticate these browser routes. POSTs require same-origin JSON and have a streaming 16 KiB body limit, including the envelope; allow space for that envelope when exporting.

- `POST /api/v1/import-previews`: `{ "destinationId": "LIST_ID", "batch": { "version": 1, "operations": [...] } }`. Returns `previewId`, `expiresAt` (Unix milliseconds), selected destination metadata and validated operations. Preview IDs are random, owner-bound and backed by an immutable canonical payload with server-generated item IDs. No client-supplied item IDs or apply-time modifications. Selection and review show the parent/project path and stable list ID to distinguish same-named destinations.
- `POST /api/v1/import-previews/PREVIEW_ID/apply`: `{}`. The preview provides the stable request key (`import:PREVIEW_ID`) and full actions. Retries return the original `BatchReceipt` even after expiry if the batch already committed. An unused expired preview returns `410 PREVIEW_EXPIRED`; review again. Archived/missing destinations are checked again at commit. Atomic D1 workspace CAS guards concurrent writes. The reviewed destination kind is checked in that commit snapshot, and append positions are assigned at commit. An `import_commits` row links preview, owner and receipt in the same transaction. Replay verifies the canonical fingerprint and that provenance.
- `POST /api/v1/batches/BATCH_ID/undo`: `{}`. Only that owner's import receipts can be undone. Undo uses `undo:BATCH_ID`, the recorded item revisions, and the shared action transaction. It cannot undo a generic/manual batch or another owner's import.
- Receipts include `batchId`, `appliedCount`, up to five `affectedIds` and `workspaceRevision`. Stable error codes include `INVALID_BATCH` (and operation index when known), `DESTINATION_KIND_MISMATCH`, `ARCHIVED_DESTINATION`, `PREVIEW_NOT_FOUND`, `PREVIEW_EXPIRED`, `REVISION_CONFLICT` and `IDEMPOTENCY_CONFLICT`.

Ordinary browser batches continue to use caller-provided `Idempotency-Key`. Keys are scoped by actor ID. Public keys allow letters, digits, underscore and hyphen; colon-delimited internal import/undo keys are not accepted from browser batches, preserving older public keys and retries. JSON object key order is canonicalized; operation order and values remain significant. Existing pre-Milestone-2 receipt fingerprints still accept the original exact payload. Audit history stores only touched before/after records for new batches. Private payloads/history remain in D1, never diagnostics or Git.

## Direct ChatGPT Work / Dot status

**Not enabled; eligibility unproved.** Milestone 0 at `a691783` recorded no authenticated remote write from Work/Dot, and a local probe does not establish eligibility. This chat is a Codex development surface. Plugin discovery on 3 December returned no Controlfreak plugin; callable tools contain no Controlfreak list writer. This is not proof that Jon's account disallows writes. No OAuth/MCP adapter, grant, rate limiter, unattended schedule or remote endpoint was enabled. No real Dot-to-app receipt is claimed.

The action service now tests least-privilege add scopes (`tasks:add`, `shopping:add`) with explicit list allowlists, rejects generic record/list/admin mutations from those actors, and rechecks current capabilities on retries. These are internal action-layer tests, **not** proof of OAuth token validation or live revocation. `tasks:update` and read scope names are reserved for a future eligible adapter; scoped updates remain denied today.

Before enabling direct writes: complete [Milestone 0's signed-in probe](https://github.com/jonbali99dev/controlfreak/blob/codex/milestone-0-dot-compatibility/docs/handoffs/dot-compatibility.md) from the intended Work/Dot chat, record independent host state and cleanup, then implement/test the conditional OAuth adapter, scoped list reads capped at 25, connection revocation on the next request, 10 write attempts/minute and owner-approved edit proposals. Prove new chat, existing Dot, phone and scheduling independently. Keep paste import available throughout. Do not buy a plan or publish a public plugin to bypass eligibility.

The scoped action service validates malformed batches before inspecting their operations and assigns append position itself. See the [chat integration contract](chat-integration.md) for the allowed operations and the remaining signed-in connector work.
