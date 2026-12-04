# ControlFreak pull and update protocols

Verified against the production `controlfreak-control` Workflow on 2026-12-04. Use the Cloudflare connector, Worker `controlfreak`, class `ControlfreakControl`. The standalone `/mcp` connector is retired. Do not use D1 SQL or deployments for routine content changes.

## Transport and completion

Start a command with `POST /accounts/${accountId}/workflows/controlfreak-control/instances`, body `{instance_id, params: JSON.stringify(command)}`. Use the connection's injected accountId; do not guess or list accounts unless ambiguous. For writes, use the unique requestId as instance_id. Save both IDs and the exact command before submission.

Fetch `GET` on that path plus `/${instance_id}`. Return only instance ID, status, output and error; parse output if it is a JSON string. POST followed by one GET may be composed in one execute. Queued/running means pending, not success. Poll the same instance with backoff (for example 2, 5, 10 seconds, then slower); never start another write to poll. Success requires `status: complete`, `output.ok: true` and, for apply, a receipt. Terminal Workflow errors and `output.ok: false` are failures even if the transport succeeded.

## Pull rules

`{action:"read", entity:"notes"|"projects"|"lists"|"items"|"chats", id?, projectId?, listId?, offset?:0}` returns version, workspaceRevision, records and nextOffset. Pages contain at most 10 records. Filters are exact and combined with AND. Use projectId only for lists/chats and listId only for items. Notes support id, not section/project filters. Archived records are included: exclude archived records from normal destination selection and consider archived ancestors when deciding visibility.

Read only the records needed to answer or prepare a mutation. If destination is unknown, resolve lists/projects first, then pull its items. Stop paging once enough information is available; follow nextOffset until null only when completeness is required. A non-null nextOffset means more results exist. Missing a title on page one does not prove absence. For an exhaustive multi-page operation, detect differing workspaceRevision values and restart/reconcile the affected scope before applying changes. Offsets are not snapshot cursors.

Reuse IDs and revisions within the current operation. Refresh for a new request or when concurrent activity could matter. There is no supported `since`, delta token, ETag, title search, section filter, multi-ID read or subscription command. workspaceRevision identifies a snapshot; it is not a delta cursor. A scoped response currently loads the workspace server-side, so smaller responses reduce transport/context, not necessarily D1 rows read. Avoid background polling and full-workspace sweeps for simple edits.

`{action:"sweep", on:"YYYY-MM-DD", offset?:0}` returns counts and up to 15 open visible tasks/shopping items. Supply the user's current local date (Sydney if current session context says Sydney). Sweep does not include notes or completed items and is not a complete backup.

## Action matrix

| Intent                                                                                        | Minimum pull                                                   | Update protocol                                                                                                                    |
| --------------------------------------------------------------------------------------------- | -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Answer about a known record                                                                   | entity + id                                                    | None                                                                                                                               |
| Find list/project/note by title                                                               | Page that entity until found; exhaust for uniqueness if needed | None until destination is resolved                                                                                                 |
| Create independent note/project/list                                                          | None if structure is known                                     | One create; stable fresh record ID                                                                                                 |
| Add tasks, groceries, sublists or chat links                                                  | Destination and required ancestors unless freshly known        | Ordered creates; parents before children                                                                                           |
| Rename, describe, date, mark urgent, complete/reopen, change quantity/colour/project metadata | Target id and current revision                                 | One partial update containing only requested fields; combine edits to the same record                                              |
| Edit note body or section                                                                     | Note id and revision                                           | Partial notes.update; section is a string, not a separate entity                                                                   |
| Add/edit/check/reorder/remove note checklist rows                                             | Full current note                                              | Merge by checklist row ID; send the complete resulting checklist array, preserving unrelated rows                                  |
| Reorder tasks/lists/projects/notes                                                            | Relevant siblings, including enough pages to know neighbours   | Update position of affected records only; use gaps when available; rebalance only when necessary                                   |
| Nest/unnest task or list                                                                      | Target, proposed parent and necessary ancestry                 | Update parentId (null to unnest); reject cycles; task parent must share listId                                                     |
| Move task between lists                                                                       | Target, destination and affected subtree                       | Preserve kind; update listId and parentId consistently for children in ordered operations; split only at valid intermediate states |
| Attach list to project / move chat                                                            | Target and active project                                      | Update projectId; preserve unrelated fields                                                                                        |
| Archive / restore                                                                             | Record revision plus destination/ancestors for restore         | entity.archive / entity.restore; archive is reversible, not hard delete; restore ancestors first if needed                         |
| Replace a shopping meal/subtree                                                               | Relevant list/parent/children                                  | Archive old parent to hide descendants, create replacement parent then children; preserve unrelated groceries                      |
| Bulk edits                                                                                    | Only affected scopes, all necessary pages                      | Batch up to 25 operations AND 16 KiB UTF-8 JSON per batch; both limits apply                                                       |
| Undo a change                                                                                 | Current affected records and prior values                      | Compensating partial updates/archive/restore with fresh revisions; no generic Workflow undo/delete command                         |
| Backup/export                                                                                 | All five entities, all pages, archived rows included           | Read-only; reconcile revisions if data changes during export                                                                       |
| App controls, auth, imports, reminders or scheduling                                          | Use their documented separate surface                          | No Workflow commands for these; never invent operations or change infrastructure to fulfil content edits                           |

## Write contract and limits

`{action:"apply", requestId:"stable-unique-id", batch:{version:1, operations:[...]}}` supports all five entities. Each operation has `op` and `id`:

- `ENTITY.create`: data with required fields.
- `ENTITY.update`: current expectedRevision and partial data.
- `ENTITY.archive` / `ENTITY.restore`: current expectedRevision, no data.

IDs match `^[a-zA-Z0-9_-]{1,80}$`; request IDs use the same characters, up to 100. Record revisions are positive integers. An operation increments its record revision, including sequential operations on one record in the same batch. Do not use workspaceRevision as expectedRevision. Do not send id, revision or archivedAt inside data. Strict schemas reject unknown fields.

| Entity   | Data fields                                                                                                                                                                                                            |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| All      | title: trimmed 1–200 characters (required on create); position: integer 0–1,000,000, default 0                                                                                                                         |
| notes    | body: up to 8,000 characters, default empty; section: trimmed up to 80 characters, default empty; checklist: up to 80 `{id,text,checked}` objects; text trimmed 1–200, checked boolean; preserve stable unique row IDs |
| lists    | kind: todo/shopping (required create); showAsTab: boolean (default true, false keeps tasks in the overview without a list tab); nullable parentId/projectId; nullable color from the app's 32-colour palette           |
| items    | listId (required create); nullable parentId; description up to 2,000; urgent boolean; nullable dueDate YYYY-MM-DD; quantity up to 80; completed boolean                                                                |
| projects | code required create, `^[a-z][a-z0-9]{0,15}$`; goal up to 2,000; stack up to 1,000; repo/deployment/handoff empty or credential-free HTTPS URLs up to 2,048; activity boolean; nullable palette color                  |
| chats    | projectId and actual conversation url required create; confirmed:true; supported ChatGPT/Claude/Gemini hosts only; never fabricate URLs                                                                                |

Defaults may be omitted. Clear nullable fields with null and text with an empty string. Notes do not have listId, projectId, color, dueDate, parentId or completed fields. A checklist is embedded note content, not nested task records. Read current body/checklist before appending or replacing; never truncate silently to fit limits. An 8,000-character body may still exceed batch bytes when encoded, especially with non-ASCII text: measure UTF-8, and report an unsplittable record instead of losing content.

Batch related authorized changes in one atomic apply. It saves touched records once per batch. Separate batches are not one transaction; await each receipt, keep valid hierarchy at boundaries, and report any partial completion. There is no guaranteed append-to-end operation for this Workflow: assign positions from current siblings when ordering matters. The default 0 is not an append guarantee.

## Conflicts, retries and efficiency

- Success: trust the saved receipt; no routine readback. affectedIds may show only five IDs; appliedCount is the total. Do not infer subsequent record revisions from a receipt replay.
- Unknown transport result: check the original Workflow instance first. If POST was lost, query its deterministic instance ID. If necessary retry the exact command with the same requestId; never regenerate record IDs or alter content. For an existing instance conflict, fetch its status. If deliberately starting a recovery instance, retain the original apply requestId and exact batch.
- REVISION_CONFLICT: read only affected records, merge the user's requested change with current values, then use fresh revisions and a new requestId. For notes preserve concurrent body/checklist additions; ask only when the intended merge is ambiguous. Never automatically overwrite the entire note.
- IDEMPOTENCY_CONFLICT: the key was reused with different content; investigate original command/receipt rather than blindly choosing a new key.
- INVALID_COMMAND / INVALID_BATCH / INVALID_OPERATION: inspect the exact failing schema once. Do not retry unchanged or repeatedly download Worker bundles. NOT_FOUND, archived destinations, invalid parent/move and duplicate IDs require resolving the target/structure first.
- Authentication/permission failures: report the connection problem; do not switch to SQL or deploy a workaround. Transient platform failures: back off and retain identity. Avoid busy polling and don't claim unavailable quota measurements.
- Independent scoped reads can run concurrently. Writes that depend on each other must run sequentially or in one ordered batch. Collapse repeated edits to a record before submission. No periodic pull or push when nothing has changed. App edits awaiting its own Push are not yet visible to the Workflow; ask the owner to push if expected changes are absent.

## Verification and source drift

Production read succeeded for notes. A dedicated synthetic note `protocol-notes-check-20261204` was created, updated (body and checked checklist), archived, restored and archived again in one five-operation batch. Receipt: batch `84a2f228-cb6a-4ee1-8c6a-1060e929a3b0`, workspaceRevision 35. A scoped read verified revision 5 and archived state. Exact batch replay returned the same receipt/revision, proving no duplicate application. Existing notes were not edited. Workflow instance IDs: `protocol-notes-lifecycle-20261204-v1`, `protocol-notes-readback-20261204-v1`, `protocol-notes-replay-20261204-v1`.

At initial verification, GitHub main `799548f` still lacked the deployed notes schema. A one-time targeted extraction of the production schema confirmed the fields and read support above. The subsequent release integration recovered the exact deployed source commit `1898d35c111fe3d7836f200cc2c8a944f7a3c77b` and merged it with these protocols, including its session/gesture predecessor. No new database migration is required on production, where Notes already works. Do not deploy older pre-notes validators over existing notes. The separately uploaded user skill `controlfreak-cloudflare` also predates notes; the repository skill and this guide are the updated protocol, but a cloud-skill replacement requires its publishing surface (not exposed by this session's read-only skill tools).

## Optional home-page brief publisher

Home can display two ordinary Notes records: `cf-brief-morning` and `cf-brief-evening`. Their required title format is `Morning brief · <actual ISO 8601 timestamp with explicit timezone>` or `Evening brief · <timestamp>`. Use plain text in body and section `Daily briefs`. The client chooses the newest valid non-archived note by the title timestamp, ignores invalid/future content, and labels content older than 18 hours as Previous. No new field, operation or database table is involved.

Read the exact note before publishing; create only if absent, otherwise use notes.update with its revision. Restore archived brief records before updating, incrementing the expected revision for the update. If a reserved ID has unrelated title/section content, stop for review. Preserve other note fields, and never edit tasks to produce a report. Sweep is paginated and includes all open visible items, not a completion history; do not infer completed work from an absent item. Always supply explicit user-local `on`, because the legacy Worker fallback date remains Sydney while the app and current publisher prompt use Asia/Shanghai.

The [Dot setup prompt](dot-daily-brief-prompt.md) describes scheduling, transport and exact retries. The owner requested a prompt to paste into their chosen Dot; no schedule was created by adding this UI. App drafts must be pushed before a publisher can see them, and a saved brief appears on the next ordinary app load/refresh rather than through polling.
