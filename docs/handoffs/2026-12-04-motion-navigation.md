# Mobile motion and bottom navigation release

Implementation `ccab09a` was tested, pushed directly to main and deployed as authorized by the owner. Production: https://controlfreak.jonbali99dev.workers.dev/

## Interface

- Removed dotted task/list drag handles. Tap tasks to edit; hold for 350ms to pick up a square preview that follows the pointer. Early movement cancels pickup for scrolling/swiping. Pointer leave cancels pending mouse pickup; release/cancel/unmount removes the preview. Preserve swipe-to-delete and keyboard task/list ordering.
- Before/after targets cover generous row edges, with 7px hysteresis; the middle nests a task. Drop markers use absolute positioning and never resize their targets. Increase task indentation to 24px per level (capped depth); deepen sublist section indentation.
- Animate measured collapse height, reorder displacement, dialog/menu reveals and inline entry. Respect reduced motion. Only actual task-order/hierarchy/priority changes trigger task FLIP, using document-relative coordinates so scrolling cannot replay stale displacement. List FLIP is gated by sibling order per parent, preventing double movement of nested groups and replay on ordinary edits/navigation.
- Source badges sit beside task titles in a condensed square, with the source list colour and contrasting foreground; descriptions retain their own line. Full source/dependency context remains in the tooltip and badge navigation.
- List/project/Notes-section tabs now sit in a fixed dock directly above main navigation. Sublists share the dock. Selected outlines cover the entire coloured block edge. Measure dock height to reserve content space, including safe areas; lower the main navigation and keep footer utilities clear with 80px content separation.
- Selected list/project title replaces its repeated content header. Colour/add/settings actions sit at the top right. All-view group headers have colour and plus; their titles open the corresponding page, including empty untabbed lists, while separate chevrons collapse contents. Sublists remain collapsible with remembered preferences. Settings is no longer between colour and plus in group headers.
- Notes tabs filter existing Section values, with an independent null All selection so a section named `all` remains valid. Selected sections omit repeated headings; new notes inherit the selected section.
- Replace the heading bell with attention counts on the relevant segment/list/project tabs. Count open urgent or due/overdue tasks; preserve the daily overview's date summary. Use a solid opaque heading surface without masks/gradients.
- Pull-to-refresh now needs actual travel of at least half the viewport height. Short pulls do nothing; active drag/edit blocks it. Preserve push-before-read, failed-save retention and exact retry identity.

No database migration, new data fields, connector protocol changes, dependencies or production content writes were needed. Existing notes, revision checks, draft batching, imports and authentication are preserved. The design direction is recorded in [interface-design.md](../interface-design.md).

## Verification

- `npm run check`: lint, TypeScript, 64 unit/Worker tests and production build passed.
- `npm run test:e2e`: all 46 browser tests passed on the final build, including actual touch drag/nesting/list ordering, keyboard reorder, stable insertion markers, tap/hold cancellation, scroll/edit motion regression, reduced motion, half-screen refresh, footer/dock clearance at 320px, untabbed empty-list settings and Notes section filtering. Existing passkey, recovery, imports, conflicts and exact retries passed.
- Reviewed narrow-phone overview, docked-list and Notes screenshots. Browser tests use mobile Chromium; physical iPhone Safari interaction remains a device acceptance check.
- All 21 [live HTTP checks](motion-navigation-release-verification.json) passed: private API/assets/manifests reject signed-out access; entry routes redirect to auth; auth assets load; signed-out/cross-origin writes reject; retired standalone MCP/OAuth routes stay unavailable.
- Code review found no remaining material findings after navigation, hold-cancellation, Notes sentinel and stale-motion fixes.

## Deployment

- Source: `ccab09a`.
- Worker version: `b3be0972-359f-4140-abf4-821f71d5ec05`, 100%.
- Deployment: `e7209570-0f18-4511-bb0a-0a6e0f19c7a1`.
- Worker etag: `48663051e995699511a51412ff388255a443337ff4a94ba83b543eaf0df7e4bf` (backend source unchanged).
- Verified original D1 `52b8ded6-da36-4015-a24a-c1de5dcfb0b7`, production passkey origin/RP, compatibility settings and named `ControlfreakControl` Workflow handler. Assets remain worker-first (`serve_directly:false`, `raw_run_worker_first:true`).

Rollback presentation independently if needed. Retain Notes and showAsTab-compatible validation/service support from previous releases.
