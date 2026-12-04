# Notes and control protocol production release

Published the integrated source `8885699` on 2026-12-04. It merges the exact previously deployed Notes commit `1898d35c111fe3d7836f200cc2c8a944f7a3c77b` (including its week-long sessions/task gestures predecessor) with the updated repository skill and [pull/update protocols](../control-protocols.md). The application source is unchanged from that Notes release; repository/source drift is reconciled by this integration.

- App: https://controlfreak.jonbali99dev.workers.dev/
- Worker version: `12be1a66-a798-4ca0-a210-b5bcba207f37` (100%).
- Deployment: `10180f96-687a-456e-bc04-d7aa18b69761`.
- Worker etag: `9f535caa8fa2fe6904245e15ecfd78140908fb8f31340ca08856fcee89c6ffbe`, identical to the prior Notes deployment, confirming the same runtime bundle.
- Existing production D1: `52b8ded6-da36-4015-a24a-c1de5dcfb0b7`; no migration, seed, credential or session reset performed. Notes migration 0005 was already present, demonstrated by live notes reads/writes before this deployment.
- Preserved passkey origin/RP, DB/assets bindings, compatibility settings and worker-first private assets. Version readback confirms `serve_directly:false`, `raw_run_worker_first:true` and named `ControlfreakControl` handler. The registered Workflow still targets Worker `controlfreak`.

Fresh verification: lint, TypeScript, 64 unit/Worker tests, production build and all 38 browser tests passed. After deployment, all 21 [HTTP checks](notes-protocol-release-verification.json) passed: protected app/API/manifests/bundles, login resources, cross-origin logout rejection, retired MCP/OAuth routes. A production Workflow read (`protocol-release-notes-read-20261204-v1`) completed with `ok:true`, workspaceRevision 35 and the previously archived verification note at revision 5. No new user content mutation was needed for this smoke check. Prior lifecycle/exact-retry evidence is in the protocol guide.

The environment initially denied HTTP connections to production because only the old preview host was allowed. Added the exact production hostname while preserving all existing grants; verified the enforced policy and reran all live HTTP checks successfully.

The separately uploaded user skill `controlfreak-cloudflare` is outside the Worker deployment and remains to be republished through its publishing surface. This session exposes skill read/list tools only. The updated repository skill is ready and linked from AGENTS.md and the protocol guide; deploying the app does not replace an uploaded ChatGPT skill.

Rollback must retain the Notes-capable domain/service schema. Do not restore a pre-notes strict validator over saved notes. Physical iPhone keyboard behavior remains a device acceptance check; automated mobile checks use Chromium.
