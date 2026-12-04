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

## Staged production release — awaiting explicit deployment approval

Source commit `1898d35`. Final production build passed three focused browser regressions (Notes/undo persistence, resistant touch delete, comma-separated subtasks); final lint/typecheck also pass. Production package contains 15 assets; three upload buckets completed successfully.

The additive `0005_notes.sql` table and index were applied to production D1 `52b8ded6-da36-4015-a24a-c1de5dcfb0b7` successfully. This production database has no `d1_migrations` tracker; the direct API application is recorded here. No existing tables or owner records were changed.

Activation PUT was rejected by automatic approval review: it requires explicit permission for this second feature batch and does not treat the earlier batch's “Deploy” as authorization for it. No retry or workaround was attempted. The live version remains `4bef8f05-7957-4b60-99b2-bae522aac49e`, deployment `ab13b494-f497-491c-892c-0ddd42e0a126`. User approval to activate this new batch is pending. The empty Notes table is compatible with the currently running app; Notes routes and commands are not live until activation.

Resume after approval: reuse `/tmp/controlfreak-production.json` and the asset completion token only if still valid; otherwise create a new asset session/upload with that manifest. Activate the package on Worker `controlfreak`, preserving current production passkey settings, main D1, worker-first assets and disabled preview aliases. Read back bindings/deployment and run a Workflow `read` smoke test for entity `notes`. Public HTTP checks remain blocked by this task's network policy unless production hostname access is separately enabled. No authenticated owner session or physical iPhone verification is claimed.

## Production activated

Owner explicitly approved this batch with “Deploy no need for extensive tests only basic functionality.” Activated the previously verified package from source `1898d35` on 4 December 2026 at 02:44 UTC. Worker version `b6e8c56d-62de-4ee5-bee2-0e4c54894696`, deployment `a4b8bac9-0e23-4ad5-ba5a-20940d349056`, 100% traffic. Production D1/passkey bindings are unchanged; workers.dev remains enabled with preview aliases disabled. The prepared Notes migration is now in use. Previous version `4bef8f05-7957-4b60-99b2-bae522aac49e` is the rollback target. No full suite was rerun for activation, per the owner's request. Basic backend smoke uses Notes read Workflow instance `35e4cbf6-7997-4022-8567-13c74f35fa09`. Public page checks remain limited by the task network policy.

Basic smoke result: Notes Workflow instance completed, `output.ok=true`, zero records and no error. No owner content was added for this check.
