---
name: controlfreak
description: Read and update ControlFreak notes, checklists, tasks, shopping, lists, projects and chat links through the Cloudflare Workflow. Minimize calls and preserve concurrent changes.
---

# ControlFreak through Cloudflare

Use the existing Cloudflare connector and production Workflow `controlfreak-control` (Worker `controlfreak`, class `ControlfreakControl`). It shares the app database. Standalone `/mcp` is retired. For routine content work, do not inspect D1, download source, redeploy or install another connector.

Read [the pull and update protocols](../../../docs/control-protocols.md) for the action matrix, schemas, error handling and verified notes compatibility. These supersede older four-entity instructions. Production notes support was verified on 2026-12-04. The deployed Notes source (1898d35) is now integrated with these protocols. Never deploy a pre-notes validator over saved notes.

## Smallest reliable operation

1. Discover only Cloudflare execute/search tools. Search the exact Workflow instance POST/GET paths once per session if needed. Use injected accountId for the single authorized account.
2. Pull only necessary records with `{action:"read",entity:"notes"|"projects"|"lists"|"items"|"chats",id?,projectId?,listId?,offset?:0}`. Page size 10. Follow nextOffset only as needed; null ends pagination. Exclude archived records/ancestors from active destinations. projectId filters lists/chats; listId filters items; notes accept id, not section/project filters. Unknown destination: read lists/projects first. New independent note/list/project needs no read when structure is known.
3. Batch requested mutations into `{action:"apply",requestId,batch:{version:1,operations}}`, at most 25 operations AND 16 KiB UTF-8 JSON. Parent creates precede children. Use stable record IDs, and current expectedRevision on update/archive/restore. Send partial updates, preserving unrelated fields. Combine repeated edits before sending.
4. POST `/accounts/${accountId}/workflows/controlfreak-control/instances`, body `{instance_id:requestId,params:JSON.stringify(command)}` for writes (unique instance ID for reads). Save exact command/IDs. GET the same path plus instance ID. Compose POST plus one GET in execute when practical. Queued/running is pending: poll the same instance with backoff, not another write. Require complete + output.ok + write receipt. No routine readback after a receipt.
5. Return a concise outcome. Never claim measured quota savings or guaranteed call counts.

## Notes

Use notes.create/update/archive/restore. On create title is required, trimmed 1–200 characters. Optional body max 8,000; section trimmed max 80; position integer 0–1,000,000. checklist defaults [] and has at most 80 `{id,text,checked}` entries: stable unique ID matching `^[a-zA-Z0-9_-]{1,80}$`, trimmed text 1–200, checked boolean. Read current note before editing body/checklist. A checklist update replaces its whole array: merge by row ID and preserve unrelated rows. Section is text, not another entity. Notes have no projectId, listId, color, dueDate, parentId or completed. Archive is reversible; there is no hard-delete command.

## Other operations

Use ENTITY.create with id/data; ENTITY.update with id/expectedRevision/partial data; ENTITY.archive or restore with id/expectedRevision. Entities include notes. Do not send read-only revision/archivedAt in data. Revisions are per record, not workspaceRevision. Each operation increments revision, including sequential operations on one record in a batch.

Items support listId, parentId, title, position, description, urgent, dueDate, quantity and completed. Task parents must share listId; reject cycles and preserve kind on moves. Lists support required kind on create, showAsTab (default true; false keeps tasks in the overview without a tab), parentId, projectId, color, title and position. Projects support required code on create, goal, stack, repo/deployment/handoff, activity, color, title and position. Chats require a real supported conversation URL, projectId and confirmed:true. Only list/project colors use the exact app palette. Omit fields not needed.

For a due summary use `{action:"sweep",on:"YYYY-MM-DD",offset?:0}` with the user's current local date. It returns open visible tasks/shopping, at most 15 per page, not notes. Get fresh data when asked again. There is no delta feed, title/section search or periodic sync command. Do not background-poll. App drafts must be pushed before chat can see them.

## Recovery

On ambiguous transport outcomes, check the original instance first. Retry exact batch and requestId only; do not regenerate IDs or change payload. Exact replay returns the original receipt. On revision conflict, read the affected record, merge requested fields and use a new requestId/current revision; do not erase concurrent note changes. On idempotency conflict investigate the original request. On schema drift inspect only the exact failing schema once. Auth failures are connection failures, not reasons to use SQL. Separate batches are not atomic together; report partial completion. Settings, auth, reviewed imports and scheduling use separate documented surfaces, not invented Workflow actions.
