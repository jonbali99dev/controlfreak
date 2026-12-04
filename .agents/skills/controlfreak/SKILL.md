---
name: controlfreak
description: Use when the owner asks for a ControlFreak sweep or asks to change tasks, shopping, lists, projects, or chat links.
---

# Use the live ControlFreak workspace

Use the Cloudflare connector and Workflow `controlfreak-control`. It reads and applies changes in the same database as the app. Use the workflow commands for content. Leave SQL, migrations, source edits, deployment, and credentials to separate maintenance work.

- For a sweep, send `{"action":"sweep"}`. Return the relevant open items, using the Sydney date provided in the result. Read another page only if needed, using its `nextOffset`. Get a fresh sweep when the owner asks again.
- Read specific records with `{"action":"read","entity":"lists"}`. Entities are `projects`, `lists`, `items`, `chats`, and `notes`. Optional filters are `id`, `projectId` for lists and chats, and `listId` for items.
- Apply an explicit request with `{"action":"apply","requestId":"unique-id","batch":{"version":1,"operations":[...]}}`. Use up to 25 ordered `<entity>.create`, `.update`, `.archive` or `.restore` operations. Each has an `id`. Create and update include `data`. Updates, archives and restores require the latest `expectedRevision`. Only send the requested fields and use confirmed chat URLs. Use this same ID and payload on retry. For a revision conflict, read the record again before writing a new request. Use the schema already advertised by ControlFreak's `workspace_apply` tool if available.
- Call Cloudflare with `POST /accounts/<accountId>/workflows/controlfreak-control/instances` and body `{ "instance_id": "<unique-id>", "params": "<JSON-encoded command>" }`. For apply, use the command's request ID as the instance ID. Then check `GET` on the same path plus `/<instance_id>` until the instance finishes. Read `result.output`, parsing JSON if it is a string. A queued run is pending. An apply is saved when the output returns `ok: true` and a receipt.
- For task or shopping additions when Cloudflare is unavailable, use the app's paste import.

## Notes

Notes use `notes.create/update/archive/restore`. Data includes `title` (1–200 characters), `body` (up to 8000), optional `section` (up to 80), and `checklist` (up to 80 `{id,text,checked}` entries; text 1–200). Notes share the owner workspace and are independent of task lists. Read current revisions before editing.

## Example apply batch

```json
{
  "action": "apply",
  "requestId": "b75d0dfb-504f-4a4c-8c29-2e67490bcf83",
  "batch": {
    "version": 1,
    "operations": [
      {
        "op": "items.create",
        "id": "2e934c21-0e35-45aa-b2f4-fc7a1e73559c",
        "data": { "listId": "<existing-shopping-list-id>", "title": "Spaghetti", "quantity": "500 g" }
      }
    ]
  }
}
```
