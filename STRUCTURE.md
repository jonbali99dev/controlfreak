# Controlfreak structure and operations

Controlfreak is the private workspace for daily tasks, projects, and shopping. ChatGPT and Dot use one OAuth MCP connection to work with lists you approve. Codex maintains the source, tests and deployment. Start here in a fresh chat.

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
- Projects carry a short code, goal, stack, repository, deployment and handoff. Attach task lists through the app. Chat links need the actual conversation URL and confirmation. `docs/interface-design.md` records the phone layout and interaction conventions.
- `src/worker/passkeys.ts` handles the owner WebAuthn credential and session. The production origin and RP ID are the exact production hostname. A new hostname requires enrollment on that hostname. Setup authorization is one-use and expires after one hour. Save the new offline recovery code in a password manager. Recovery invalidates earlier owner sessions and connector grants.

## Connect ChatGPT or Dot once

1. Enroll the owner passkey on the production app. In ChatGPT's custom MCP setup, use the production `/mcp` URL, OAuth and Dynamic Client Registration. The configured callback is `https://chatgpt.com/connector_platform_oauth_redirect`. Use the stable callback mode and leave OIDC off.
2. Set `lists:read` as a base scope. Add `lists:append` as a default scope if you want to grant additions. On Controlfreak's consent page select up to 25 lists. The append checkbox is optional. Select the same connection in each eligible ChatGPT or Dot chat.
3. In a fresh eligible chat, ask for `list_targets` and read a test list with `list_items`. With append approved, add one test item and check it in the app. An exact retry with the same request ID returns the original receipt. Revoke from `/oauth/connections` when access is no longer needed.

`src/worker/mcp.ts` owns discovery, OAuth consent and MCP transport. OAuth uses PKCE S256 and one exact allowed callback. KV holds OAuth provider state. D1 holds revocable grants, tied to the current owner auth version. `src/worker/mcp-actions.ts` limits reads and appends to approved visible lists. Reads return up to 25 items per page. Appends accept up to 25 items to one list, at 10 attempts per connection per minute. Tasks accept dates and shopping accepts quantities. Use the app or reviewed paste flow for structural changes. The server has no inference calls or separate model billing. Gemini and Claude would need separate compatibility and callback checks if requested later.

## Project port

The initial cutover copied preview at workspace revision 20, including one existing project, four lists, seven items and 19 batch receipts. Production has clean owner authentication and OAuth state. The first handbook port added `ovh` Overhead, `qzs` Quiz Studio and `su` Slurps Up Events in one guarded batch, producing workspace revision 21. The cards include verified repository and handoff links, and a deployment when available.

Use `docs/handoffs/project-port-pilot.md` and the [Cloud Handbook project registry](https://github.com/jonbali99dev/cloud-handbook/blob/main/PROJECTS.json) for later batches. Check the code and existing card first, including archived records. Review Haru and Finance separately before choosing their app codes. Add tasks or chat links when their current contents and destinations have been verified. Source repositories and the handbook remain the canonical project references.

## Release and recovery

The initial production release is Cloudflare Worker version `e1a505c4-096b-43fd-b95e-e061a3907ee9`, deployment `a3d0e015-1348-439d-bffa-9ca9a592c421`. The runtime source is commit `3a0ff7f` with the production build configuration from [PR #8](https://github.com/jonbali99dev/controlfreak/pull/8). Cloudflare readback verified the production D1 and KV bindings, exact passkey origin, MCP configuration, and disabled preview-version aliases.

1. From the intended source commit run `npm ci`, `npm run check`, and `npm run test:e2e`. The E2E harness is local and disposable. It tests passkey setup and OAuth grants with synthetic data.
2. For a production package set `CONTROLFREAK_DEPLOY_TARGET=production`, `CONTROLFREAK_D1_ID` for the production D1, `CONTROLFREAK_OAUTH_KV_ID` for the production KV, `CONTROLFREAK_MCP_ENABLED=1` and `CONTROLFREAK_MCP_REDIRECT_URI` to the exact callback above. Rebuild with `npm run build`, then run `node scripts/prepare-owner-deploy.mjs /tmp/controlfreak-production.json`. The packager rejects the preview D1 for a production release. Build packages and upload tokens belong outside Git.
3. Upload worker module and static assets through Cloudflare, use worker-first routing, and keep preview-version aliases disabled. Read back bindings, the deployed version and the workers.dev settings. Signed-out tests should show OAuth metadata publicly, an OAuth challenge on `/mcp`, an auth redirect on private app pages and `401` on the workspace API.
4. Record the source commit and deployed Worker version in the handoff. Roll back production code using Cloudflare versions and deployments. D1 data is independent of the Worker version and requires its own recovery procedure. Use guarded operator authorization from `docs/handoffs/owner-preview.md` against the selected environment if access needs to be restored. Never commit a passkey setup or recovery code.

Owner-device enrollment and a signed-in ChatGPT read and append are the final acceptance checks for the live connection.
