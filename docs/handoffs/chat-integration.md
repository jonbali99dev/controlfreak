# Chat integration and project porting

3 December 2026, Australia/Sydney.

Use Controlfreak for current task and shopping state. Use the Cloud Handbook and the linked project repositories for architecture and handoffs. Each project port brings over a short record and verified links. Dot can add selected items to an existing destination once an authenticated connector is available.

## Server contract

| Operation | Initial chat grant | Owner workflow |
| --- | --- | --- |
| Read list targets and items | Require the read scope and explicit allowed list IDs. Return only active matching destinations and up to 25 items per request. | Choose which lists to grant. |
| Add tasks or shopping items | Require the relevant add scope and an existing allowed list ID. The server assigns append position. A batch can contain up to 25 operations and 16 KiB of standard input. | Select additions in chat, or use the existing paste-and-review import. |
| Edit or complete an existing item | Keep disabled for the initial connector. A future proposal requires the record ID, expected revision and owner approval. | Edit directly in the app. |
| Create projects, create or rename lists, move or reorder records, archive, delete, change settings or manage access | Reserve these operations for the authenticated owner. | Review project ports and apply structural edits in the app. |

Enforce authority at the action service. Keep browser-session and connector auth separate. Expose only narrow typed operations through MCP. Connector input cannot set item order or completion, pass arbitrary database operations, or receive infrastructure credentials. Keep batch receipts short and retry with the same request ID and payload. Preserve the existing copy/paste path. The app does not make model calls.

The action-layer checks cover malformed scoped batches, denied positions and completion, appended order, denied structural mutations and removed access on retry. The [app-hosted connector handoff](live-mcp.md) covers OAuth, revocable grants, scoped reads, rate limits, and the pending hosted acceptance.

## Work in focused chats

1. **`ctrl_Verify Dot connector`**

   The [disposable OAuth probe](https://github.com/jonbali99dev/controlfreak/pull/7) confirmed a signed-in read. Test an optional write on synthetic data separately. For a successful write, compare and clear the receipt. Verify each intended chat surface independently.
2. **`ctrl_Port handbook projects`**

   Use the [pilot cards](project-port-pilot.md). Review existing project codes in the signed-in app before creating anything. Import one project at a time, using Overhead first. Log the resulting project ID and confirm its links. Apply other cards after the first project looks right on the phone. Bring over tasks as separate reviewed batches only once the source project has confirmed they are still active.
3. **`ctrl_Wire live ChatGPT tools`**

   Use the [app-hosted connector handoff](live-mcp.md) to apply the migration, configure the owner preview, and verify one approved list. Give each client its own grant. Enable appends only when wanted, then check retries and revocation.

The probe and project review can proceed independently. Keep the passkey preview and interface branches in view when choosing the connector's integration base. The hosted rollout and owner-side project import can proceed independently.
