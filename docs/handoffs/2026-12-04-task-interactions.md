# Session and task interaction updates

Based on current main `799548f`. Read `STRUCTURE.md`, the interface handoff/design reference and maintenance rules before editing. The initial Cloud checkout was outdated; it was fast-forwarded before implementation.

- Passkey enrollment/recovery and login issue matching seven-day server sessions and persistent secure cookies. Explicit logout and recovery revocation still apply. Existing one-day sessions expire on their original schedule; the next sign-in receives seven days. Access-mode JWT expiry validation is unchanged.
- Add subtask opens focused input fields inside the task editor. Save queues the parent edit/creation and up to 24 new children together through the existing local draft/batch path. Cancel discards the new fields. No migration.
- Each task supports horizontal pointer/touch swiping independently of its drag handle. Left swipe reveals Delete; releasing beyond half the row width deletes. Vertical scrolling and pinch zoom remain enabled. Delete uses archive so recovery remains available through Archive.
- Rows animate their position after reorder/nesting, and deletion fades/slides out before updating the local queue. Reduced-motion preference skips animations. Existing typography, colours and layout are preserved.

Verification: `npm run check` passed lint, TypeScript, all 61 unit/Worker tests and production build. Browser verification recorded below after completion. Tests use disposable local fixtures; no owner login, production data, database migration or deployment was performed.

The first browser run reproduced three drag failures after introducing position animation. The animation pass now cancels prior row animations before measuring and runs on item changes rather than drag-target renders. Pointer drag cancels remaining movement; browser drag fixtures wait for motion to settle before taking coordinates.

Physical Safari/iOS persistence and gestures still need a device check. Newly issued sessions last seven days; clearing cookies or signing out ends that device's session sooner.

Final verification: `npm run check` passed again (61 tests plus lint, typecheck and build); full browser suite passed 36/36. A final focused regression also passed using mouse swipe-to-reveal and native Chromium touch events for the beyond-halfway deletion. Final lint/typecheck and `git diff --check` pass. No deployment performed.

## Production deployment

Deployed source `a99ee92` on 4 December 2026 at 01:47 UTC, authorized by the owner's “Deploy” instruction. Production Worker version `4bef8f05-7957-4b60-99b2-bae522aac49e`, deployment `ab13b494-f497-491c-892c-0ddd42e0a126`, 100% traffic. Previous version `b7fe2333-ca9b-482a-a3f2-e0e72739be19` remains the code rollback target.

Production package used the existing production D1 `52b8ded6-da36-4015-a24a-c1de5dcfb0b7`, exact production passkey origin/RP ID, worker-first static assets and no standalone MCP/OAuth bindings. Readback confirmed unchanged bindings, enabled production workers.dev hostname and disabled preview aliases. Three changed static assets uploaded successfully. No migration, credential provisioning or owner data mutation.

The live `controlfreak-control` read smoke instance `fb872787-4ef1-488c-bb74-a61c96e96709` completed with `output.ok=true`. Direct public HTTP checks were blocked by this task's network policy (production hostname is absent from the allowed-host list), so live page/auth/asset HTTP behavior and actual iPhone behavior remain unverified here. The local full suite and native touch regression passed before release.
