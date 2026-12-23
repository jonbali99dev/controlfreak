# Controlfreak structure and operations

Controlfreak is the private workspace for daily tasks, projects, and shopping. ChatGPT and Dot use the Cloudflare Workflow as the single chat control point. Codex maintains the source, tests and deployment. Start here in a fresh chat.

## Production and preview

| Role                    | Location                                                                     |
| ----------------------- | ---------------------------------------------------------------------------- |
| Production app          | `https://controlfreak.jonbali99dev.workers.dev`                              |
| Chat control            | Cloudflare Workflow `controlfreak-control`                                |
| Production storage      | D1 `controlfreak` bound as `DB`                                                |
| Production source       | Private `jonbali99dev/controlfreak` repository                               |
| Previous app            | Worker `controlfreak-preview`, with separate D1 `controlfreak-owner-preview` |

Production and the previous app have independent databases. Use the production hostname for new work. The previous app has the original data and passkey for fallback. Changes made there after the copy stay there. The standalone MCP and its OAuth routes are retired on the production Worker.

## App and data paths

- `src/worker/index.ts` routes app APIs, static assets and auth. In passkey mode, the public login shell and its three assets support enrollment and login. Worker-first Static Assets protect the private app shell, bundles and manifests behind the owner session.
- `/todo`, `/projects`, `/shopping`, `/notes` and `/` share one workspace. The first three routes have individual phone home screen entry points. The browser keeps a local draft queue and sends owner mutations to `/api/v1/batches` with a stable idempotency key.
- `src/domain/contracts.ts`, `src/domain/lists.ts` and `src/domain/selectors.ts` define record shapes, validate operations and enforce hierarchy and visibility. `src/worker/service.ts` applies revision-guarded mutations and stores receipts and an audit trail. `migrations/` owns D1 schema history. Use all migrations in order for an empty database.
- `/notes` stores permanent text and checklists, grouped by section, with two-column cards or a list view. Notes use the same private batch API and local undo/redo queue. Apply `migrations/0005_notes.sql` before deploying the Notes-capable Worker.
- Projects carry a short code, goal, stack, repository, deployment and handoff. Task lists, sublists and chat links can be edited in the app or through the Cloudflare Workflow. Chat links need the actual conversation URL and confirmation. `docs/interface-design.md` records the phone layout and interaction conventions.
- `src/worker/passkeys.ts` handles the owner WebAuthn credential and session. The production origin and RP ID are the exact production hostname. A new hostname requires enrollment on that hostname. Setup authorization is one-use and expires after one hour. Save the new offline recovery code in a password manager. Recovery invalidates earlier owner sessions and connector grants.

## Live ControlFreak commands through Cloudflare

The `controlfreak-control` Workflow runs the `ControlfreakControl` entry point on the production Worker. It shares the app's main `DB` binding. Chat changes use the existing revision, hierarchy, idempotency and receipt rules, and are applied as soon as the workflow runs. The former inbox has no runtime binding. It remains available in Cloudflare as an archive of staged proposals. Staged proposals were never committed automatically. The app's manual paste import remains available.

Use the [ControlFreak skill](.agents/skills/controlfreak/SKILL.md) with the Cloudflare connector. It calls the [Workflows REST API](https://developers.cloudflare.com/workflows/build/trigger-workflows/) and reads the result. The entry point accepts three version 1 commands:

- `sweep` returns the current workspace revision, Asia/Shanghai-date counts and up to 15 open items with dates, list names and record revisions. It excludes completed or hidden items and prioritizes overdue and due-today work. A sweep reads saved state at invocation.
- `read` returns paged note, project, list, item or chat records with ID and supported parent filters. See the [pull/update protocols](docs/control-protocols.md) for the verified deployed notes contract and source drift warning.
- `apply` creates, updates, archives and restores notes, tasks, lists, projects and chat links through the shared operation schema. There is no ControlFreak review step. A successful output includes the saved receipt. Reading again after the receipt sees the committed state.

The Cloudflare account authorizes workflow starts. The web app uses owner passkey sign-in. ChatGPT decides which connector actions to surface and when to ask for confirmation. Use this workflow in Dot only where the Cloudflare connector is available. This path is on demand and does not schedule chat messages.

When deploying the Workflow for the first time, use Cloudflare `PUT /accounts/<accountId>/workflows/controlfreak-control` with script name `controlfreak` and class name `ControlfreakControl` after the Worker is live. On later deploys confirm the same definition and smoke-test against the new runtime. The Workflow keeps small execution records, while the authoritative data and mutation receipts stay in D1.

## Project port

The initial cutover copied preview at workspace revision 20, including one existing project, four lists, seven items and 19 batch receipts. Production has clean owner authentication and OAuth state. The first handbook port added `ovh` Overhead, `qzs` Quiz Studio and `su` Slurps Up Events in one guarded batch, producing workspace revision 21. The cards include verified repository and handoff links, and a deployment when available.

Use `docs/handoffs/project-port-pilot.md` and the [Cloud Handbook project registry](https://github.com/jonbali99dev/cloud-handbook/blob/main/PROJECTS.json) for later batches. Check the code and existing card first, including archived records. Review Haru and Finance separately before choosing their app codes. Add tasks or chat links when their current contents and destinations have been verified. Source repositories and the handbook remain the canonical project references.

## Notifications

Optional browser Web Push sends deterministic 06:00/19:00 Bali (UTC+8) morning/evening brief summaries as well as generic alerts for newly saved Dot morning/evening briefs and visible overdue tasks. It uses existing Workers/D1 with no external APIs or LLM calls, and does not schedule Dot or read chat notifications. See [setup, limits and delivery behavior](docs/push-notifications.md). MCP source and preview integration remain available for a future client; the current production standalone endpoint stays disabled.

## Release and recovery

Current notification/timezone release: source `16342e4`, Worker version `94f4a04c-de88-45ab-b1f8-aa41d34f477b`, deployment `3371e945-9b03-43aa-8334-4659dcb8c164` (21 December 2026). Adds opt-in generic Web Push alerts from saved Dot briefs/daily overdue tasks and aligns default dates to Asia/Shanghai. [Release evidence](docs/handoffs/2026-12-21-push-and-timezone.md) includes tests, cost limits, live checks and delivery verification limits.

Earlier production release: source `a99ee92`, Worker version `4bef8f05-7957-4b60-99b2-bae522aac49e`, deployment `ab13b494-f497-491c-892c-0ddd42e0a126` (4 December 2026). Adds seven-day passkey sessions, subtask entry within the editor, swipe deletion and task motion feedback. [Release evidence](docs/handoffs/2026-12-04-task-interactions.md) records checks and live HTTP verification limits. Existing D1/passkey configuration and the chat Workflow are preserved.

The preceding production Worker without standalone MCP is version `b7fe2333-ca9b-482a-a3f2-e0e72739be19`, deployment `2b95a1e3-a7f7-4e14-8f13-54359f448ee8`. The production package omits MCP and OAuth KV bindings. The Cloudflare Workflow uses the same Worker entry point and main D1. Avoid rolling back to a version with standalone MCP enabled.

The live commands were introduced on Worker version `6a46b8ab-e067-4ffd-8859-9511e461ba31`, deployment `1f4d4fdd-703a-43a2-a854-12c85ce178ab`, from commit `a8f7705` ([PR #11](https://github.com/jonbali99dev/controlfreak/pull/11)). Production uses only the main D1 binding and the registered `controlfreak-control` Workflow. No D1 migration was needed.

The earlier reviewed inbox used Worker version `f1062e22-3c2d-43dc-a0e3-742a3a881a01` in deployment `9d61a24e-d462-47b1-86ea-6ebd18a5580e` from commit `667d5ff` ([PR #10](https://github.com/jonbali99dev/controlfreak/pull/10)). Its migration ran only against the dedicated inbox D1.

The consent fix is Worker version `b9c41f79-3561-4e0c-a8e1-57a47e3f1fb2` in deployment `e070f632-63c0-4ee5-a8a0-05bb0cbb8178` from commit `ba46cb2`. It makes the full workspace choice visible even when ChatGPT requests only its initial read scope.

The first full-access MCP release used Worker version `6beea4d3-7611-4a3c-8103-6734a332279c` in deployment `bdfed376-91d2-44c7-83d7-4e0c47126137` from commit `6e60f81` ([PR #9](https://github.com/jonbali99dev/controlfreak/pull/9)). It uses the existing production D1 and OAuth KV bindings and has no database migration.

The initial production release is Cloudflare Worker version `e1a505c4-096b-43fd-b95e-e061a3907ee9`, deployment `a3d0e015-1348-439d-bffa-9ca9a592c421`. The runtime source is commit `3a0ff7f` with the production build configuration from [PR #8](https://github.com/jonbali99dev/controlfreak/pull/8). Cloudflare readback verified the production D1 and KV bindings, exact passkey origin, MCP configuration, and disabled preview-version aliases.

1. From the intended source commit run `npm ci`, `npm run check`, and `npm run test:e2e`. The E2E harness is local and disposable. It tests passkey setup and the production-default disabled MCP route.
2. For a production package set `CONTROLFREAK_DEPLOY_TARGET=production` and `CONTROLFREAK_D1_ID` for production D1. Rebuild with `npm run build`, then run `node scripts/prepare-owner-deploy.mjs /tmp/controlfreak-production.json`. The packager rejects the preview D1 for a production release. Build packages and upload tokens belong outside Git.
3. Upload worker module and static assets through Cloudflare, use worker-first routing, and keep preview-version aliases disabled. Read back bindings, the deployed version and the workers.dev settings. Signed-out tests should show `404` on `/mcp`, an auth redirect on private app pages and `401` on the workspace API. Run a live Workflow sweep after deployment.
4. Record the source commit and deployed Worker version in the handoff. Roll back production code using Cloudflare versions and deployments. D1 data is independent of the Worker version and requires its own recovery procedure. Use guarded operator authorization from `docs/handoffs/owner-preview.md` against the selected environment if access needs to be restored. Never commit a passkey setup or recovery code.

A Workflow sweep in Dot's chat verifies that chat can use the Cloudflare plugin.
