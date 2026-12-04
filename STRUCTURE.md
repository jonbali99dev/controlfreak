# Controlfreak structure and operations

Controlfreak is the private workspace for daily tasks, projects, and shopping. ChatGPT and Dot use one OAuth MCP connection to work with approved lists or the full workspace. Codex maintains the source, tests and deployment. Start here in a fresh chat.

## Production and preview

| Role                    | Location                                                                     |
| ----------------------- | ---------------------------------------------------------------------------- |
| Production app          | `https://controlfreak.jonbali99dev.workers.dev`                              |
| ChatGPT MCP server      | `https://controlfreak.jonbali99dev.workers.dev/mcp`                          |
| Manage or revoke access | `https://controlfreak.jonbali99dev.workers.dev/oauth/connections`            |
| Production storage      | D1 `controlfreak` bound as `DB`, KV `controlfreak-oauth` bound as `OAUTH_KV` |
| Production source       | Private `jonbali99dev/controlfreak` repository                               |
| Previous app            | Worker `controlfreak-preview`, with separate D1 `controlfreak-owner-preview` |

Production and the previous app have independent databases. Use the production hostname for new work. The previous app has the original data and passkey for fallback. Changes made there after the copy stay there. The OAuth probe is the disposable experiment from PR #7. Use the production `/mcp` URL for new connections.

## App and data paths

- `src/worker/index.ts` routes app APIs, static assets and auth. In passkey mode, the public login shell and its three assets support enrollment and login. Worker-first Static Assets protect the private app shell, bundles and manifests behind the owner session.
- `/todo`, `/projects`, `/shopping` and `/` share one workspace. The first three routes have individual phone home screen entry points. The browser keeps a local draft queue and sends owner mutations to `/api/v1/batches` with a stable idempotency key.
- `src/domain/contracts.ts`, `src/domain/lists.ts` and `src/domain/selectors.ts` define record shapes, validate operations and enforce hierarchy and visibility. `src/worker/service.ts` applies revision-guarded mutations and stores receipts and an audit trail. `migrations/` owns D1 schema history. Use all migrations in order for an empty database.
- Projects carry a short code, goal, stack, repository, deployment and handoff. Task lists, sublists and chat links can be edited in the app or through a full-access MCP connection. Chat links need the actual conversation URL and confirmation. `docs/interface-design.md` records the phone layout and interaction conventions.
- `src/worker/passkeys.ts` handles the owner WebAuthn credential and session. The production origin and RP ID are the exact production hostname. A new hostname requires enrollment on that hostname. Setup authorization is one-use and expires after one hour. Save the new offline recovery code in a password manager. Recovery invalidates earlier owner sessions and connector grants.

## Connect ChatGPT or Dot once

1. Enroll the owner passkey on the production app. In ChatGPT's custom MCP setup, use the production `/mcp` URL, OAuth and Dynamic Client Registration. The configured callback is `https://chatgpt.com/connector_platform_oauth_redirect`. Use the stable callback mode and leave OIDC off.
2. Reconnect the same app to change its access. ChatGPT can start the OAuth flow with just `lists:read`. On the Controlfreak consent page, choose **Allow full workspace access** after signing in with your existing passkey. This grants `lists:read`, `lists:append` and `workspace:manage` for current and future workspace records, including archives. For limited access, use the separate **Selected lists only** form. Existing connections keep their original access until reauthorized.
3. Refresh the existing app's tools and use it in an eligible ChatGPT or Dot chat. For limited access, use `list_targets`, `list_items` and, if granted, `append_items`. For full access, ask chat to read a project with `workspace_read`, then make one requested change with `workspace_apply` and check it in the app. Revoke access from `/oauth/connections`.

`src/worker/mcp.ts` owns discovery, OAuth consent and MCP transport. OAuth uses PKCE S256 and one exact allowed callback. KV holds OAuth provider state. D1 holds revocable grants tied to the current owner auth version. `src/worker/mcp-actions.ts` applies the grant to each tool. Writes are limited to 10 attempts per connection per minute. The server makes no inference calls and requires no AI API billing. Gemini and Claude would need separate client compatibility and callback checks.

### When ChatGPT can read but cannot write

Controlfreak's OAuth grant and ChatGPT's enabled tools are separate. A full OAuth grant includes `lists:append` and `workspace:manage`. If those are already present, repeating consent does not update ChatGPT's saved tool list.

- In a Business or Enterprise/Edu workspace, refresh the existing app's tools in workspace settings. Where tool controls are available, enable `append_items` and `workspace_apply`, then select the app again in a new regular ChatGPT web chat to test a write.
- ChatGPT Pro custom MCP connections support read and fetch. Deep Research and company knowledge are also read-only for custom MCP. Use the signed-in Controlfreak app or its reviewed paste import to save changes from those sessions. See [OpenAI's custom MCP guide](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt).

### Workspace tools and compatibility

- `workspace_read` version 1 returns up to 10 records of one entity type per page, including IDs, revisions and archive timestamps. It can filter by exact record ID, project ID for lists and chats, or list ID for items. Project records include title, code, goal, stack, repository, deployment, handoff, activity, colour and position. Read lists, items and chats for the related records.
- `workspace_apply` uses the same version 1 batch schema as the app. A batch can create, update, archive or restore up to 25 projects, lists, items and chats. Use the existing IDs, send only changed fields on updates, and supply the current record revision for edits, archive and restore. Relationships and position are editable. Order dependent operations so parent records exist before their children. Use the same request ID and payload for an exact retry. On a revision conflict, reread and check the intended change before creating a new request. Writes are atomic and audited. Archive is reversible.
- Treat the MCP route, tool names, versioned fields and record IDs as a public contract. Source files, components and D1 tables can move independently when the Worker continues to translate to the same contract. Add optional fields compatibly and keep existing meanings and defaults. For a breaking rename, type change or removal, accept the old fields through the version 1 adapter and add a new contract before retiring the old one. Keep OAuth bindings and the hostname during a code-only release so grants can survive.
- When a field or relationship changes, update the shared domain schema, storage mapping and app together. Exercise old records and omitted patch fields, verify the discovered tool schemas and test read and write over OAuth with both old and new grants before deploying. When a client caches the tool catalog, refresh tools in the existing connector. Request fresh consent when adding scopes.

## Live ControlFreak commands through Cloudflare

The `controlfreak-control` Workflow runs the `ControlfreakControl` entry point on the production Worker. It shares the app's main `DB` binding. Chat changes use the existing revision, hierarchy, idempotency and receipt rules, and are applied as soon as the workflow runs. The former inbox has no runtime binding. It remains available in Cloudflare as an archive of staged proposals. Staged proposals were never committed automatically. The app's manual paste import remains available.

Use the [ControlFreak skill](.agents/skills/controlfreak/SKILL.md) with the Cloudflare connector. It calls the [Workflows REST API](https://developers.cloudflare.com/workflows/build/trigger-workflows/) and reads the result. The entry point accepts three version 1 commands:

- `sweep` returns the current workspace revision, Sydney-date counts and up to 15 open items with dates, list names and record revisions. It excludes completed or hidden items and prioritizes overdue and due-today work. A sweep reads saved state at invocation.
- `read` uses the same paged records and filters as `workspace_read`.
- `apply` uses the same task, list, project and chat operations as `workspace_apply`. There is no ControlFreak review step. A successful output includes the saved receipt. Reading again after the receipt sees the committed state.

The Cloudflare account authorizes workflow starts. Keep the public app's owner sign-in and the existing MCP OAuth grants. ChatGPT decides which connector actions to surface and when to ask for confirmation. Use this workflow in Dot only where the Cloudflare connector is available. This path is on demand and does not schedule chat messages.

When deploying the Workflow for the first time, use Cloudflare `PUT /accounts/<accountId>/workflows/controlfreak-control` with script name `controlfreak` and class name `ControlfreakControl` after the Worker is live. On later deploys confirm the same definition and smoke-test against the new runtime. The Workflow keeps small execution records, while the authoritative data and mutation receipts stay in D1.

## Project port

The initial cutover copied preview at workspace revision 20, including one existing project, four lists, seven items and 19 batch receipts. Production has clean owner authentication and OAuth state. The first handbook port added `ovh` Overhead, `qzs` Quiz Studio and `su` Slurps Up Events in one guarded batch, producing workspace revision 21. The cards include verified repository and handoff links, and a deployment when available.

Use `docs/handoffs/project-port-pilot.md` and the [Cloud Handbook project registry](https://github.com/jonbali99dev/cloud-handbook/blob/main/PROJECTS.json) for later batches. Check the code and existing card first, including archived records. Review Haru and Finance separately before choosing their app codes. Add tasks or chat links when their current contents and destinations have been verified. Source repositories and the handbook remain the canonical project references.

## Release and recovery

The live commands are deployed on Worker version `6a46b8ab-e067-4ffd-8859-9511e461ba31`, deployment `1f4d4fdd-703a-43a2-a854-12c85ce178ab`, from commit `a8f7705` ([PR #11](https://github.com/jonbali99dev/controlfreak/pull/11)). Production uses only the main D1 binding and the registered `controlfreak-control` Workflow. No D1 migration was needed.

The earlier reviewed inbox used Worker version `f1062e22-3c2d-43dc-a0e3-742a3a881a01` in deployment `9d61a24e-d462-47b1-86ea-6ebd18a5580e` from commit `667d5ff` ([PR #10](https://github.com/jonbali99dev/controlfreak/pull/10)). Its migration ran only against the dedicated inbox D1.

The consent fix is Worker version `b9c41f79-3561-4e0c-a8e1-57a47e3f1fb2` in deployment `e070f632-63c0-4ee5-a8a0-05bb0cbb8178` from commit `ba46cb2`. It makes the full workspace choice visible even when ChatGPT requests only its initial read scope.

The first full-access MCP release used Worker version `6beea4d3-7611-4a3c-8103-6734a332279c` in deployment `bdfed376-91d2-44c7-83d7-4e0c47126137` from commit `6e60f81` ([PR #9](https://github.com/jonbali99dev/controlfreak/pull/9)). It uses the existing production D1 and OAuth KV bindings and has no database migration.

The initial production release is Cloudflare Worker version `e1a505c4-096b-43fd-b95e-e061a3907ee9`, deployment `a3d0e015-1348-439d-bffa-9ca9a592c421`. The runtime source is commit `3a0ff7f` with the production build configuration from [PR #8](https://github.com/jonbali99dev/controlfreak/pull/8). Cloudflare readback verified the production D1 and KV bindings, exact passkey origin, MCP configuration, and disabled preview-version aliases.

1. From the intended source commit run `npm ci`, `npm run check`, and `npm run test:e2e`. The E2E harness is local and disposable. It tests passkey setup and OAuth grants with synthetic data.
2. For a production package set `CONTROLFREAK_DEPLOY_TARGET=production`, `CONTROLFREAK_D1_ID` for the production D1, `CONTROLFREAK_OAUTH_KV_ID` for the production KV, `CONTROLFREAK_MCP_ENABLED=1` and `CONTROLFREAK_MCP_REDIRECT_URI` to the exact callback above. Rebuild with `npm run build`, then run `node scripts/prepare-owner-deploy.mjs /tmp/controlfreak-production.json`. The packager rejects the preview D1 for a production release. Build packages and upload tokens belong outside Git.
3. Upload worker module and static assets through Cloudflare, use worker-first routing, and keep preview-version aliases disabled. Read back bindings, the deployed version and the workers.dev settings. Signed-out tests should show OAuth metadata publicly, an OAuth challenge on `/mcp`, an auth redirect on private app pages and `401` on the workspace API.
4. Record the source commit and deployed Worker version in the handoff. Roll back production code using Cloudflare versions and deployments. D1 data is independent of the Worker version and requires its own recovery procedure. Use guarded operator authorization from `docs/handoffs/owner-preview.md` against the selected environment if access needs to be restored. Never commit a passkey setup or recovery code.

A signed-in ChatGPT workspace read and write are the final acceptance checks for full access.
