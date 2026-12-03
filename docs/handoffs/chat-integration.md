# Chat integration and project porting

3 December 2026, Australia/Sydney.

Use Controlfreak for current task and shopping state. Use the Cloud Handbook and the linked project repositories for architecture and handoffs. Each project port brings over a short record and verified links. Dot can add selected items to an existing destination once an authenticated connector is available.

## Server contract

| Operation | Initial chat grant | Owner workflow |
| --- | --- | --- |
| Read list targets and items | Planned. Require the relevant read scope and explicit allowed list IDs. Return only active matching destinations and up to 25 items per request. | Choose which lists to grant. |
| Add tasks or shopping items | Require the relevant add scope and an existing allowed list ID. The server assigns append position. A batch can contain up to 25 operations and 16 KiB of standard input. | Select additions in chat, or use the existing paste-and-review import. |
| Edit or complete an existing item | Keep disabled for the initial connector. A future proposal requires the record ID, expected revision and owner approval. | Edit directly in the app. |
| Create projects, create or rename lists, move or reorder records, archive, delete, change settings or manage access | Reserve these operations for the authenticated owner. | Review project ports and apply structural edits in the app. |

Enforce authority at the action service. Keep browser-session and connector auth separate. Expose only narrow typed operations through MCP. Connector input cannot set item order or completion, pass arbitrary database operations, or receive infrastructure credentials. Keep batch receipts short and retry with the same request ID and payload. Preserve the existing copy/paste path. The app does not make model calls.

The action-layer checks cover malformed scoped batches, denied positions and completion, appended order, denied structural mutations and removed access on retry. A live connector still needs OAuth, independently revocable grants, scoped reads and rate limits as specified in the [implementation plan](../superpowers/plans/2026-12-03-controlfreak.md).

## Work in focused chats

1. **`ctrl_Verify Dot connector`**

   Resume the [disposable probe](https://github.com/jonbali99dev/controlfreak/pull/1). Check the signed-in Work account's private custom connector setup. Prove one synthetic scoped read and one synthetic write independently on that account. The existing fixture currently exposes only a synthetic write; extend it with a harmless synthetic read for this check. Keep the probe separate from the owner's preview and list data. Record a host-confirmed receipt and clean up. Test an existing Dot chat and a new Work chat separately. If the account blocks writes, record whether reads work and continue using reviewed exports.
2. **`ctrl_Port handbook projects`**

   Use the [pilot cards](project-port-pilot.md). Review existing project codes in the signed-in app before creating anything. Import one project at a time, using Overhead first. Log the resulting project ID and confirm its links. Apply other cards after the first project looks right on the phone. Bring over tasks as separate reviewed batches only once the source project has confirmed they are still active.
3. **`ctrl_Wire live ChatGPT tools`**

   Start from the integrated branch that actually powers the owner preview. Use the signed-in probe result to decide which methods to enable. Start with read plus append where available, using a single allowed project list and short responses. Provide a separate grant per client and prove revocation, bounded reads, and retries. Keep Claude and Gemini unconfigured until requested.

The probe and project review can proceed independently. Keep the passkey preview and interface branches in view when choosing the connector's integration base. This handoff records work on the shared action layer and source cards. The signed-in probe, connector rollout, and owner-side project import are separate acceptance steps.
