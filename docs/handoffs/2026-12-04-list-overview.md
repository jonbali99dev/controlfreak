# Collapsible lists and priority overview release

Source `7fc5cb5` was pushed directly to main after checks passed, as authorized by the owner. This preference is recorded in AGENTS.md for future requested edits.

## Behaviour

- Square inset outlines supplement selected-tab motion and selected date filters.
- All tasks/shopping initially collapses list sections. Root lists and sublists expand individually, with localStorage preferences keyed by segment, selected tab and list ID. Selected list tabs default open and remember later changes. Reorder sibling lists using touch/pointer handles or keyboard arrows; changes enter the shared draft queue and persist with Push. Removed duplicate selected-list title/edit/order tools; keep New sublist and section-header controls.
- All tasks places open urgent/dated tasks first, then loose tasks from untabbed lists. This combined overview can be hidden. These tasks are not duplicated inside the All tasks list sections. Source badges sit below titles for narrow-phone readability; dependent tasks show an arrow and parent context, truncated visually with full tooltip. Clicking opens the corresponding list view. Completed tasks remain in their list sections.
- List editor offers Show as a list tab. Its optional `showAsTab` boolean defaults true in existing list JSON. False removes root/sublist shortcuts and surfaces that list's ordinary open tasks in the To Do overview. No SQL migration was added or applied. Protocol and repository skill document the field. Existing records remain compatible.
- Main quick entry is retained only in All tasks/shopping; individual lists use the focused header-plus row. Inline entry accepts comma-separated titles (2,000-character input limit; each task title still validates at 200).
- Pull down at the top to refresh. Pending batches push first; failed push stops refresh and keeps the draft/error. Account-menu Refresh and Ctrl/Cmd+R share this flow. Browser-controlled toolbar reload cannot await async saving: preserve the existing beforeunload warning and exact sessionStorage draft, mark pending work on pagehide, and automatically retry it after reopening. Gesture refresh does not reload application bundles. Pinch zoom remains available.

## Verification

Fresh lint, TypeScript, 64 unit/Worker tests and production build passed. All 42 browser tests passed, including collapse persistence, priority/untabbed grouping, source navigation, one inline editor when priority tasks are present, hidden sublist shortcuts, list/sublist order persistence, actual touch list reordering, save-before-refresh and failed-save preservation. Existing passkey recovery, imports, notes, task dragging, conflicts and exact retry tests also passed. Reviewed the 320px overview screenshot; moved badges below titles after it exposed excessive title wrapping. Code review confirmed duplicate-editor and hidden-sublist fixes, with no remaining actionable findings.

Production: https://controlfreak.jonbali99dev.workers.dev/

- Version `ca64b485-6477-4223-9dd8-b2655ecd5865`, 100%.
- Deployment `b6c45eb4-23bb-4ee1-9014-1cafeecde3d4`.
- Worker etag `48663051e995699511a51412ff388255a443337ff4a94ba83b543eaf0df7e4bf`.
- Version readback verified original production DB, passkey origin/RP, compatibility settings, named Workflow handler and worker-first private assets (`serve_directly:false`, `raw_run_worker_first:true`).
- All 21 [live HTTP checks](list-overview-release-verification.json) passed. Post-deploy Workflow read `list-overview-release-notes-read-20261204` completed successfully at workspace revision 41, returning the unchanged archived verification note at revision 5. No production content was mutated by release checks; no credential/session reset or migration was performed.

Rollback must retain Notes and the `showAsTab`-compatible validator/service. Once records contain that field, pre-field strict validators can reject their updates. Revert presentation independently or retain schema support when reverting runtime code. Physical iPhone gesture/keyboard behaviour remains a device acceptance check; browser automation uses mobile Chromium.
