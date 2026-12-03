---
name: controlfreak-inbox
description: Use when the owner asks a chat to send task or shopping additions to ControlFreak for review.
---

# Stage additions in ControlFreak

Use the Cloudflare connector to write to D1 `controlfreak-inbox` (`3867b8b0-45ab-46a9-b433-3d333b4843d6`). The owner reviews and applies the result in ControlFreak.

1. Resolve the destination to an existing list ID and its kind. Use the ControlFreak list tool if available, or use the ID provided by the owner. Ask for the destination when it is ambiguous.
2. Prepare one request with up to 25 additions of one kind. Use `tasks.add` with `title` and optional `dueDate` in YYYY-MM-DD, or `shopping.add` with `title` and optional string `quantity`. The payload limit is 16 KiB. Generate one UUID v4 for the request.
3. Send one parameterized D1 query. Reuse the same ID and exact JSON for a retry. Return the ID after the insert succeeds. If the cloud response was uncertain and the insert finds an existing ID, check that row's payload for an exact match before reporting success.

The D1 query path is `/accounts/<accountId>/d1/database/3867b8b0-45ab-46a9-b433-3d333b4843d6/query`. Example request body:

```json
{
  "sql": "INSERT INTO inbox_requests(id,payload) VALUES (?,?) ON CONFLICT(id) DO NOTHING RETURNING id",
  "params": [
    "e04ad293-ead6-47ce-9d02-07e729b5629f",
    "{\"destinationId\":\"list-id\",\"batch\":{\"version\":1,\"operations\":[{\"op\":\"shopping.add\",\"title\":\"Spaghetti\",\"quantity\":\"500 g\"}]}}"
  ]
}
```

Say “Staged” and give the request ID. In ControlFreak, the owner opens **Import → Pull from inbox**, enters the ID, reviews the additions and selects **Apply import**.

Inbox work is limited to resolving the target, inserting a proposal and checking its receipt by ID. Leave workspace records, other databases, database schemas, source files, and deployment settings to the separate maintenance workflow. If the Cloudflare connector is missing in the chat, return the same JSON batch for the owner to paste into ControlFreak.
