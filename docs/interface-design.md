# Controlfreak interface direction

This is the persistent reference for future interface work, based on the owner's refinements on 3 December 2026.

## Visual language

Keep the **brutalist, blocky aesthetic**: square corners, flat monochrome blocks, high-contrast 1px rules, compact bold headings, plainly visible input borders, and direct functional labels. Use near-black `#0b0b0b` and off-white `#f8f8f6` to reduce glare. Use neutral greys for secondary text and borders. Avoid rounded pills, soft floating cards, gradients, blurred glass, ornamental logos and motivational copy. A hard offset shadow is acceptable on dialogs/menus. Reserve red for pending Push changes in the base UI; assigned header accents may use the full palette.

Use the system monospace stack (`SFMono-Regular`, Consolas, Liberation Mono, monospace) for an industrial, bold typographic voice without external font downloads. Titles and actions use strong weights. Remove redundant microcopy and decorative counts; useful labels, dates and supporting text must remain readable (at least 13px, normally 14px or larger), even in Compact mode. Keep input text at least 16px. Use thin bright rules rather than thick or low-contrast borders.

The brand is plain `controlfreak` text at the top left and links to `/`. Push changes sits directly beside the account icon at the top right. Account controls include text size, idle-save preference, backup/discard and sign-out with confirmation. Keep all existing authentication and draft-preservation behavior.

## Navigation

`/` is a standalone daily overview with shortcuts to `/todo`, `/projects`, and `/shopping`. It has its own Home Screen manifest/start URL. Do not put Home/Today in the bottom navigation. The three segment pages share the bottom tab strip; the overview has no bottom strip. The brand provides access back to the overview.

Use small, condensed titles at left and the selected list/project controls at right. Put attention counts on the relevant bottom grouping and list/project tabs; do not repeat a bell/notification box beside the heading. Keep archive, backup and import as visually small footer utilities with generous separation from content and the bottom navigation. Keep adequate touch targets even when their visible text/icons are small.

## Tasks and input

A list-header `+` opens an inline blank task-title row and focuses its visible, bordered input within the tap event so mobile keyboards can open. It does not immediately open task details. Enter/check creates the task locally and leaves another blank row ready. Escape/cancel closes the row. Main quick entry retains comma-separated additions.

Clicking an existing task opens its card editor; the title must clearly look like a text input. Show full descriptions there and clip row descriptions to one line. Due dates stand prominently at right with a separate urgency indicator.

Do not show dotted drag handles. A normal tap opens the task card; a 350ms hold picks up a task or list heading, with a square floating preview. Movement before pickup cancels it so scrolling and swipe-to-delete work normally. Keep keyboard reordering available on focusable task rows/list headings. Dropping in the gap between tasks updates sibling positions immediately; dropping into the central part of a row nests it. Make insertion gaps and the current drop destination clear. Preserve collapse/expand controls and reject cyclic nesting. Persist order through the existing queued batch flow.

## Readability and persistence

Default to Comfortable text, slightly larger than the original compact interface. Controls offers Compact, Comfortable and Large, persisted on the device. Scale task titles, supporting text and general controls. Form fields remain at least 16px to prevent iOS focus zoom; preserve pinch zoom.

Edits appear immediately. Manual push and optional 90-second idle batching persist changes through the existing revision/idempotency API. Changes to appearance/navigation/preferences do not require database schema changes.

## Optional header colours

Lists and projects may have an assigned colour. Put a small rainbow block beside the actual list/project heading, including All tasks sections, never inside the tab selector. Tapping opens exactly 32 swatches in an 8-column by 4-row grid (eight rainbow hues across four strengths), plus Remove colour. Apply the chosen background to the header and its corresponding list/project/sublist tab block. Choose black or white text by measured contrast, at least 4.5:1, and propagate it to icons, action borders, counts and other elements within the coloured block. Keep the rest of the layout monochrome.

Assignments persist in the existing list/project JSON through the local draft queue and batch API; no SQL migration is needed. Unassigned and legacy records remain neutral and show the rainbow trigger.

## 4 December interaction refinements

The list/project/Notes tab strip uses a grey neutral background, vertical dividers and a thick white active frame; assigned colours remain solid. Do not animate a shine on this strip. Red is also used for destructive swipe actions. Swipe rows resist travel beyond the revealed action, snap back on short swipes and require a deliberate long pull to delete. Animate the entire swipe container during reordering so sibling rows visibly make room, respecting reduced motion.

Undo and redo are icon-only header actions beside Push. They operate on local edit groups before a request is sent, including deletions; push/retry identity must remain immutable. The history boundary resets at Push. Comma-separated entry applies to subtasks as well as main tasks.

Notes is the rightmost bottom navigation destination. It stores permanent text and optional checklist items, grouped by an optional section. Offer two-column cards on mobile and a sectioned list alternative, preserving the shared typography and square controls. Notes save through the private draft queue and batch API. Keep the paintbrush visible on neutral/black surfaces. Task-add buttons retain comfortable hit targets with a smaller visible square.

## Overview and list sections

Active list/project/Notes tabs have a 3px white square outline at the outside edge of the entire block; filters have a square outline alongside the selected-tab shine. All tasks/shopping starts with collapsed list sections; All views and parent tabs remember sublist collapse state on the device. A selected list uses the page heading and a local Main list disclosure for its own contents. List headings support long-press dragging and keyboard arrows to reorder siblings through the draft queue. All tasks puts urgent/dated tasks first and loose tasks next, above the list sections. This overview is hideable. Source badges sit beside the task title in a condensed square block, inherit the source list colour with contrasting text, truncate long labels and navigate to their list; dependent tasks include their parent in the badge. Lists can turn off Show as a list tab, persisting showAsTab:false in existing JSON, to keep their tasks in the overview without a tab. No SQL migration.

Only All tasks/shopping keeps the main quick-entry bar; individual lists use the inline header plus. Pull down at the top to refresh: push drafts first and stop on failure. Refresh in the account menu and Ctrl/Cmd+R use the same flow. Browser-controlled reload cannot await asynchronous saving; keep the draft in session storage and retry its push after reload, retaining exact request identity.

## Bottom navigation and motion

Keep the list/project/Notes-section tabs in a fixed dock immediately above the main To Do / Projects / Shopping / Notes navigation. Sublists do not occupy the bottom dock: put ↳ sublist links beside a Main list disclosure under the page title, followed by + Sublist. Keep this guide on one line with horizontal scrolling on narrow screens. Selected sublists offer a back-to-parent guide. Use the full assigned colour block and an edge-to-edge 3px white active outline. The strip is neutral grey (#242424) elsewhere, with only vertical dividers on idle entries. Reserve the measured dock height in document padding, including iPhone safe areas. Keep the main navigation low on the screen, with no arbitrary bottom gap. Give it 14px top breathing room from the list strip and comfortable 60px destination targets; its active icons/text are bright white and idle icons/text light grey, without selection blocks or frames. Allow horizontal tab scrolling without changing the document's horizontal width.

A selected list or project uses its title at top left with colour/add/settings at right, rather than repeating its group header in content. Settings belongs at top right of the selected page, not between colour and plus in All-view section headers. Coloured page/group headings span the mobile app width edge to edge while maintaining the page gutter for text/actions and alignment with root task checkboxes. Preserve nested indentation inside full-width sublist headings. All-view titles open their list pages (including empty untabbed lists); a separate chevron expands/collapses their contents. Source badges also navigate. Notes section tabs use the existing Section string; All notes is an independent UI selection, never a reserved section name.

Use short, subtle 160–240ms transitions for dialogs, menus, reveal/collapse and reorder motion, respecting reduced motion. Animate measured section height so following content moves smoothly. Reorder indicators must be absolutely positioned and must never change row/section dimensions. Use generous before/after zones and a small hysteresis band; use the middle of a task for nesting. Increase subtask indentation to 24px per visible level, capped on narrow screens. Keep descriptions under the task title, separate from its source badge.

The header is sticky at the top, solid opaque near-black, with 16px top breathing room plus the iPhone top safe-area inset. Never use a gradient, mask or fading notification panel. Archive/import/backup belong at the bottom of the segment's content area with 80px separation from the last content, clear of the fixed dock. Pull-to-refresh requires an actual downward travel of at least half the current viewport height; shorter pulls do nothing. Push drafts before reading, retaining exact retry identity and stopping on failure. A pull must not activate during drag or editing. Preserve pinch zoom and normal scrolling.

The Main list disclosure only hides/shows the selected list's own tasks; sublist sections remain independent. Remember its state per segment/selected list using the existing collapse preferences. Header plus must synchronously reveal this section before focusing inline entry so the iPhone keyboard can open. This is a presentation guide, not a new list entity or data relationship.

## Root launch page and Dot briefs

The root page uses the shared square palette, symbols and compact badges. Four coloured launch boxes open To Do, Projects, Shopping and Notes. Show open-item/record counts separately from attention badges (open urgent/due tasks, or projects with activity/attention). Quick list and project strips reuse their assigned colours and navigate directly to the right list/project. Today & urgent rows include source badges that also navigate out of the overview.

Place a compact Task brief slot first, with generated time, Morning/Evening label, a clipped preview and a full-reading dialog. Reuse existing Notes records `cf-brief-morning` and `cf-brief-evening`; title contract is `Morning brief · <ISO timestamp with timezone>` or `Evening brief · <ISO timestamp with timezone>`, with plain brief text in body and section Daily briefs. Select the latest non-archived valid record, reject future/invalid timestamps and label content older than 18 hours Previous. Never present an empty slot as a scheduled or generated brief. Opening Home uses the normal workspace response, with no extra fetch, background polling or in-app AI request.

App day boundaries, date labels, backup filenames and the provided Dot prompt currently use the owner's Asia/Shanghai timezone. Keep midnight rollover and task attention/Today labels consistent with the displayed day. The Worker retains its legacy default for omitted sweep dates, so agents must always send an explicit user-local `on` date.

Dot setup provides [the copyable prompt](dot-daily-brief-prompt.md) in a dialog with a copy button and selectable fallback. It asks the chosen Dot for flexible daily briefs around 08:00 and 19:00 Asia/Shanghai. This is a setup prompt, not a live schedule or proof that Dot has access. Schedules must be created and confirmed in that Dot after checking the actual connected Workflow. Do not create a separate automation when the owner asks only for the prompt.
