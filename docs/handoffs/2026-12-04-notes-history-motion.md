# Notes, draft history and motion refinements

Based on `2a94c4f` after the initial sessions/gestures deployment. Preserve private worker-first assets, passkeys and queued mutation retry identity.

- Reorder FLIP animation targets complete swipe containers, so translated rows are not clipped by their own swipe surface; sibling rows animate into place over 380ms. Motion is skipped under reduced motion.
- Delete is red, resists movement beyond the first 80px, and requires a pull beyond 85% of the row (minimum 200px). Shorter swipes reveal the explicit Delete button and spring back. Existing archive/restore remains the recovery path after Push.
- Icon-only Undo/Redo sit beside Push. Whole local edit groups restore both workspace and queued operations. New edits clear redo. No history operation can rewrite a request in flight; starting/acknowledging a push resets history. History survives tab reloads and is bounded to 30 groups/roughly 1.5MB of past snapshots.
- Neutral tabs have a subtle moving shine, reduced-motion aware. Paintbrush has an explicit high-contrast neutral treatment. Task + visual squares shrink within larger hit targets. Narrow headers compact Push to its icon.
- Comma-separated input creates separate subtasks in the editor and inline input.
- `/notes` adds permanent notes with title, optional section, plain text and checklists. Default two-column mobile cards and an alternate grouped list view. Local edits, archive and checks use the existing draft/batch path and participate in undo. Note editor pauses idle push.

New migration: `0005_notes.sql`, an additive notes table/index. Apply it to the intended database before deploying this Worker; older code may coexist with the empty table. Notes are a new workspace entity and share owner/scoped authorization rules. Do not roll back to an older strict domain validator after making Notes mutations without considering its workspace/audit compatibility.

Reference reviewed: https://ui.shadcn.com/docs/components/drawer . Kept the project's existing Radix Dialog/Button primitives rather than introducing a whole modal drawer for row actions; the resistance/snap behavior is a small local gesture implementation.

Verification: `npm run check` passed lint, TypeScript, 64 Worker/unit tests and production build. Full E2E suite passed 38/38, including two animated siblings during keyboard reorder, touch resistance (65% pull does not delete; deliberate long pull does), queue history boundaries, comma-separated subtask undo/redo, Notes checklist/section persistence across Push/reload and card/list layouts at 320px. Phone screenshots inspected. Deployment evidence follows.
