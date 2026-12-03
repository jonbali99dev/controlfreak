# Interface restructure — 3 December 2026

The app remains React 19 / TypeScript / Vite, Cloudflare Workers with owner-only Access authentication, and D1. Browser reads use `/api/v1/workspace`; revision-checked, idempotent writes use `/api/v1/batches` (25 operations / 16 KiB maximum). No dependencies were added.

## Interface

Charcoal #191919 and off-white #e9e7e2, text brand, compact page title and due-notification button. `/` is now Today: Sydney date, due/overdue count, due and urgent tasks, and links to To Do, Projects and Shopping. Account icon opens Controls and confirmed sign out. Archive and JSON backup sit at the page bottom; persistent navigation and push controls respect phone safe areas.

Lists have inline add buttons, comma-separated quick entry, and touch/pointer/keyboard drag handles. Drop in the top/bottom quarter to reorder or centre to nest. Parent controls collapse descendants. Keyboard: Space to pick up, Up/Down to select visible target, Right to nest, Left to place before, Enter to drop, Escape to cancel. Dragging is within the same list; task cards provide list selection. Moving a parent with descendants to another list is disabled to preserve same-list dependencies; move/detach children first. Cards edit the title directly and expose full description, date/quantity, urgency, parent selection and subtask creation. Adding a subtask first saves the parent card. Rows truncate descriptions to one line and show dates/urgency at right.

Form controls use 16px text to avoid Safari focus zoom. Pinch zoom remains available. Browser coverage is Chromium mobile emulation; actual iPhone Safari remains a manual check.

## Data compatibility

No SQL migration, new table, or remote database change. Item JSON gains `parentId: string | null`, `description: string` (max 2,000 characters), `urgent: boolean`. Defaults are applied when reading legacy records. Existing create/update operations remain compatible. Validation rejects missing parents, cross-list parent links and cycles. Archiving a task hides descendants without changing their archive state; restoring it reveals them. Dot/agent clients may use the new optional fields through the same action schema.

## Saving and efficiency

Edits validate and appear immediately in memory. A versioned sessionStorage draft preserves the queue, workspace and exact in-flight request across same-tab reloads, even when the API is unavailable. Session storage is tab-local, not a durable offline database; closing the tab can lose unpushed work. A browser leave warning appears when dirty. Backups export the current local workspace.

The fixed Push changes button is grey when clean and red when dirty. Manual push drains bounded batches; edits can continue during a push. Enabled by default, idle auto-push runs after 90 seconds without pointer, key, input or scroll activity, and waits while an editor is open. Controls can disable it for the tab. It runs only while the app is open, makes no requests when clean, and stops automatic retries after errors. Exact request/key preservation makes lost-response retries safe. Conflicts preserve the draft and require deliberate export/discard rather than silently replacing changes. Session-expired drafts can be reauthenticated and pushed.

Batches persist touched rows once per batch; this reduces request count and full workspace reloads compared with saving every interaction. Server validation still reads the workspace and audit history still stores before/after snapshots per batch, so exact D1 usage depends on workspace size. No periodic database writes or reads are made by the idle timer itself.

## Verification and remaining integration

`npm run check`: lint, TypeScript, 18 domain/auth/D1/queue tests and production build passed. `npm run test:e2e`: 17 authenticated local-browser tests passed, including touch nesting, keyboard visible targets, 320/390/430px layout/manifest checks, narrow date inputs, parent edits during child creation, zero writes before idle/one batch after idle, multi-batch writes with continued editing, exact lost-response retry after reload, stale reads, conflicts, offline draft recovery, Sydney midnight and confirmed-signout dialog.

No deployment or remote D1 mutation was performed. Today provides the requested daily overview and shortcuts. Dot scheduling/delivery, agent authorization and paste/import remain later integrations; no schedule or send action was added. Actual Access logout on the hosted owner session and physical iPhone behavior are not proven by the synthetic local test identity.

## Deployment integration

Before publication, incorporated merged import work from `origin/main` (`5dbf86b`) and the already-live passkey implementation from `codex/owner-passkeys` (`f1eb555`, PR #4). The interface PR depends on that branch so it does not merge the separate authentication PR into main. Kept imports in the footer; opening imports first pushes any pending edits and idle saving pauses while the import dialog is open. Confirmed sign-out now calls the passkey logout API, retaining the Access-mode fallback and handling network failure.

This integration inherits the existing WebAuthn dependencies, auth schema and import audit improvements; it adds no additional remote migration. Existing hosted D1, credentials, sessions, passkey origin/RP settings and private-asset routing are preserved. Import auditing stores touched records rather than full-workspace snapshots. The prior sections describe the initial interface implementation; this integration supersedes their Access-only deployment and unconnected-import notes.

Combined verification before release: `npm run check` passed (lint, TypeScript, 49 Worker/unit tests, production build); `npm run test:e2e` passed all 27 tests, including native virtual-authenticator passkey enrollment, confirmed logout/login, recovery and import. Preview publication uses the existing deployment packager and dedicated D1; no schema, seed or credential changes are needed.

## Published preview

Published interface code from `d377809` to the existing preview at https://controlfreak-preview.jonbali99dev.workers.dev/. Cloudflare version `e7c803bb-e53e-48d1-aed3-fa36db3ae090`, deployment `bfd3d73d-4259-4867-8015-d07fd2c67fff`. Previous version `8160ec99-8df1-4b98-b3f8-9e75b497c9f3` remains the rollback target. [PR #5](https://github.com/jonbali99dev/controlfreak/pull/5) targets the existing passkey branch and is ready for review; no merge to main was performed.

Final sign-out review found dismissal could allow edits during pending logout; guarded Close/Escape/outside click and disabled Cancel while busy. The reproducing delayed-response browser regression failed before the fix and passed afterward. Reran `npm run check` (49 tests plus lint/types/build) and all 3 passkey E2E flows after the fix.

Deployment readback confirms the original D1 binding and passkey settings, `raw_run_worker_first=true`, `serve_directly=false`, the selected hostname enabled and preview aliases disabled. No migration, data write, credential provisioning or session reset was performed by the release.

[Live signed-out checks](interface-live-verification.json): 16 passed, 0 failed. Private API, index, manifests and new app JS/CSS remain 401; page navigation redirects to sign-in; only auth resources are public; signed-out writes are denied and cross-origin logout is 403. Owner-authenticated hosted use and actual iPhone rendering remain the owner's acceptance checks.

## Owner refinements

The canonical [interface design reference](../interface-design.md), linked from `AGENTS.md`, now records the square brutalist aesthetic for future work. Sync moved beside the account icon; `/` is a standalone overview with a root-start manifest and no bottom navigation. Segment pages keep only To Do, Projects and Shopping. Inputs/cards/menus/buttons are square, the login page uses the same charcoal/off-white palette, footer utilities are smaller with additional separation, and text defaults to Comfortable with device-persisted Compact/Large options in Controls.

List + buttons now open a focused, visibly bordered inline title row rather than details. Enter/check adds a task and leaves the blank row ready; Escape/cancel closes it. Adding a subtask from Today or any project list preserves the parent edit and opens the inline row for the correct list. The overview includes unfinished descendants of due/urgent parents so newly added subtasks remain visible in their context.

Explicit drop gaps reorder siblings immediately; every row hit nests instead. Keyboard ordering and collapse behavior remain supported. All item/order mutations continue through the existing queue/API; no SQL or auth schema change.

Verification: lint, TypeScript and 49 Worker/unit tests passed; full browser suite passed 32 tests. Reproductions for missing overview/secondary-list subtask inputs and row-edge nesting failed before their fixes and passed afterward. After matching the login palette, the final build and 4 focused overview/text-size/passkey flows passed, including Large text at 320px. Physical iPhone keyboard behavior remains a device acceptance check.

Refinements published from `cf88d0d` as Cloudflare version `f51849c5-a0d3-4ee5-a194-63f8bada2345` (deployment `6407b3c9-6c8f-4c0c-9611-c224ccb5cd65`). Previous version `e7c803bb-e53e-48d1-aed3-fa36db3ae090` is the immediate rollback target. Reconfirmed unchanged D1/passkey bindings, worker-first private routing and disabled preview aliases. Updated live signed-out evidence covers the root manifest and dark login stylesheet as well as protected app data/assets.

## Deeper brutalist typography pass

Near-black `#0b0b0b` replaces the softer charcoal across the app, login and launch manifests. Stronger-contrast 1px rules define fields, sections and navigation. A system monospace stack supplies bold industrial typography without new dependencies or font downloads. Task titles/dates are stronger; useful secondary labels are at least 13px (normally 14px), including filters, metadata, footer actions and badges. Removed redundant project-notes/comma captions and decorative subtask counts. Header action reads Push while retaining a full accessible name and a distinct busy state. The design reference records these choices.

Validation for this visual pass: lint, TypeScript, production build and all 32 browser flows passed, including narrow 320/390/430px layouts, Large text at 320px, queued writes during edits and native passkey flows. No database, authentication or batch API changes.

Published the typography pass from `77ec4ba` as version `bd4c48c6-56d9-4359-b486-2dd29fbb3c99`, deployment `f122c61b-716c-45c0-b0b0-c0deb8f5020c`. Previous version `f51849c5-a0d3-4ee5-a194-63f8bada2345` is the rollback target. All 17 live signed-out checks pass, including the new login palette and protected app assets. Worker-first/private routing and existing bindings are retained.

## Brighter whites and optional header colours

Brightened base text to `#f8f8f6` and secondary neutrals. List headings (including All tasks sections) and project headings now have a rainbow colour trigger, kept out of the tab selector. It opens an 8-column by 4-row grid of 32 colours: eight hues at deep, strong, soft and pale strengths, plus Remove colour. Assigned headings, root/sublist tabs and project tabs use the selected background with contrast-derived black/white text, icons, counters, outlines and focus indicators. Palette selection remains square and keyboard accessible.

Assignments use optional `color` fields on existing list/project JSON records. The action schema accepts only one of the 32 palette values or null; legacy/unassigned records remain neutral. This is a JSON contract extension, not a SQL migration. Updates use the current record revision and the existing local queue/batch API. Idle push pauses while the picker is open. Metadata edits preserve assigned colours.

Full validation passed lint, TypeScript, 51 Worker/unit tests and 34 browser tests. All 32 swatches meet at least 4.5:1 contrast with their selected text colour. Browser checks cover exact grid dimensions at 320px, dark/light foregrounds on nested actions and tab counts, persistence/reload, removal and project metadata preservation. A review found no material correctness/security issues. Narrow colour-picker/list/project screenshots were inspected; project edit remains a labelled icon on phones to keep the heading compact.

Published header colours from `2add656` as version `ef9d4426-e9d8-4f45-b3e6-f0e5fbb65bfc` (deployment `b883d385-6aca-4eac-b390-29b615798446`). Final focused list/project checks also pass at 320px after compacting the project edit control and matching focus indicators to accent ink. All 17 live signed-out checks pass; D1/passkey bindings and worker-first private assets remain intact. No migration, seed or owner credential operation was performed.

Rollback compatibility: the prior version `bd4c48c6-56d9-4359-b486-2dd29fbb3c99` predates the optional list/project `color` contract. After records are written by this release, retain the colour-compatible Worker validator when reverting visual assets; do not blindly restore the old strict action schema over the extended JSON records or strip user assignments.
