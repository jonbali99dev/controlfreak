# Owner-only passkey preview

3 December 2026 (Australia/Sydney). PR #3 merged as `5dbf86b`. Jon then selected built-in passkeys instead of Cloudflare Access/email PIN, confirmed hostname `controlfreak-preview.jonbali99dev.workers.dev`, and confirmed that the Cloudflare account is on **Workers Free**. The connection cannot independently read billing subscriptions (HTTP 403, missing Billing Read); no paid plan was enabled or upgraded. No Zero Trust enrollment or authentication vendor is needed.

## Infrastructure and current rollout

- Cloudflare account: `d784094a1968ac2f658c476271c94cdd`
- Dedicated Worker: `controlfreak-preview`
- Separate D1: `controlfreak-owner-preview`, `8aa84f6f-d56b-4289-a9a2-215c428df3b8`, Oceania/Sydney
- Migrations `0001_lists.sql`, `0002_imports.sql`, `0003_passkeys.sql` applied and tracked in `d1_migrations`
- Synthetic seed: 1 project, 3 lists, 2 items; no personal data. [Seed SQL](../../scripts/owner-preview/seed.sql) was applied once; do not rerun it over edits.
- Existing `overhead-sample-settings` database and unrelated Worker were not modified.
- Passkey schema initially has no credentials, no sessions, no setup/recovery authorization. First visitors cannot claim ownership.

**Live preview:** https://controlfreak-preview.jonbali99dev.workers.dev/auth?returnTo=/shopping

Live deployment and signed-out verification passed. Owner enrollment is intentionally pending on the real iPhone. Setup authorization is one-use and delivered privately in the chat, never in this document.

## Trust path and secrets

Set `AUTH_MODE=passkey`, `APP_ORIGIN=https://controlfreak-preview.jonbali99dev.workers.dev`, and `PASSKEY_RP_ID=controlfreak-preview.jonbali99dev.workers.dev`. These are configuration values, not user credentials. Bind **only the separate preview D1** plus Static Assets. Require `run_worker_first=true` so private app assets cannot bypass authentication. Enable only the selected workers.dev hostname; keep version/preview aliases disabled. Default source configuration leaves hostnames disabled until explicitly enabled during deployment.

Legacy Access remains a separate explicit mode. Missing mode plus passkey settings, blank modes and unknown modes fail closed. Passkey mode does not accept a legacy Access header/cookie as an owner session. There is no public signup, email reset, bearer-to-owner fallback or test authentication bypass.

The minimal `/auth` document and three exact login JS/CSS paths are public; the app shell, compiled app assets, manifests and API data remain private. Wrong-media/missing login assets fail closed rather than serving a private SPA fallback. Setup/recovery/session codes are 256-bit random tokens, hashed in D1. Session cookie `__Host-controlfreak` is Secure, HttpOnly, SameSite Strict, Path `/`, with a 24-hour lifetime. WebAuthn verifies exact origin, RP ID, challenge, signature, user presence and user verification. Registration uses a distinct random user handle for every candidate so an interrupted replacement does not overwrite the device's currently valid discoverable credential.

Challenges last five minutes and are consumed atomically with credential/session state. First enrollment consumes a one-hour operator-issued setup code. Recovery replaces the accepted public key, rotates the offline recovery code, increments the owner auth version and revokes prior sessions. Authentication attempts are limited to 10 per client IP/minute; only hashed client identifiers are retained for those buckets. No codes or credential payloads enter application logs or Git.

## Operator provisioning and recovery

Only perform provisioning for an independently confirmed owner. Never use first-visitor enrollment or a publicly accessible reset endpoint.

1. Read `SELECT auth_version FROM auth_owner WHERE id=1` and whether credentials exist from the **preview** D1. Never assume a version from an older run.
2. For first enrollment with **no credential**, run `node scripts/provision-passkey.mjs bootstrap EXPECTED_VERSION /tmp/controlfreak-setup-private.json`.
3. If already enrolled and the owner lost their recovery code or a registration/recovery response was lost, use **recovery**, not bootstrap: `node scripts/provision-passkey.mjs recovery EXPECTED_VERSION /tmp/controlfreak-recovery-private.json`. This preserves the working passkey while issuing fresh recovery authorization. It invalidates the prior recovery/setup codes, outstanding challenges and sessions.
4. The script makes no network call. It writes a new private file (0600, refuses overwrite), containing the raw code and a `body.batch` of SQL statements. Keep the code out of Git, diagnostics and command arguments. Submit the complete `body` as **one D1 batch** to the explicit preview database. Its version/existing-credential guards abort stale or wrong-mode provisioning. Never execute a partly selected SQL list.
5. Independently read back the expected next auth version and authorization presence. Share the code privately with the owner only after confirming the rollout and hostname. Bootstrap expires in one hour. Recovery authorization is one-use and remains valid until consumed or replaced, like the offline recovery code.
6. Delete private provisioning files after delivery/consumption. A re-provision increments the version again; do not reuse an older code or change a guessed version to force it through.

When registration committed but its HTTP response was lost, **Sign in with passkey** remains available without reloading. The new device credential can still log in, but the offline recovery code from that response may be unavailable. Use the independently authorized operator recovery procedure above to obtain a new saved recovery code. No server endpoint can retrieve an existing raw recovery code.

## Reproduce build and verification

```sh
npm ci --cache /tmp/controlfreak-npm-cache
npm run check
npm run test:e2e
```

Run build and browser tests sequentially. Dev, preview and build all prepare the pinned, locally served WebAuthn browser bundle. No CDN script, email provider or inference key is used. `scripts/test-preview.mjs` is loopback-only: Access fixture on port 3000, passkey fixture on localhost:3001, ephemeral signer/test control server on 4319. The reset endpoint and known setup code exist **only in that disposable harness**, never the deployed Worker.

For connector deployment without exposing the connector's credentials, `node scripts/prepare-owner-deploy.mjs /tmp/controlfreak-owner-deploy.json` packages the tested build, full manifest and explicit preview metadata. Use the documented Cloudflare direct-asset upload session and its short-lived upload JWT, then attach the completion token in multipart Worker metadata. Do not print upload tokens. Read back bindings and asset routing before enabling the hostname. No temporary account or paid deployment command is used.

After the fresh security review fix pass: **44 Worker/unit tests and 22 E2E tests pass**, plus lint, typecheck and the production build. Tests cover real native WebAuthn with a virtual authenticator, bootstrap/login/recovery, still-live old-session revocation, challenge replay/expiry, current-version operator recovery, no private SPA fallback, distinct user handles, explicit trust modes, lost committed enrollment responses, unavailable status, import persistence and the original 19 mobile/import tests. The reviewer identified five Important issues; all were fixed with regression evidence or the completed operator handoff. Physical iPhone/iCloud/device-provider behavior and live routing are separate checks.

Deferred minors: logout network failure currently escapes the click handler; unknown auth routes/methods return a `NOT_FOUND` body with HTTP 200; expired session rows remain until logout/recovery (they cannot authenticate). The prior internal-only malformed narrow-actor validation minor also remains gated before any external MCP adapter is enabled. No direct Dot write eligibility is claimed.

## Owner iPhone acceptance

After the agent supplies the verified deployed URL and private setup code:

1. In iPhone Safari, open `/auth?returnTo=/shopping`. Enter the private setup code, choose **Create owner passkey**, and approve your device's Face ID/Touch ID/screen-lock prompt. Save the displayed recovery code in a password manager or another safe offline place, confirm **I saved my recovery code**, then **Open Controlfreak**. There is no email PIN step.
2. Confirm **Preview groceries** and the separately seeded **Synthetic oats** appear. Use **Sign out** and sign back in with your passkey. A different/unregistered device credential must not get app data.
3. Use Safari **Add to Home Screen** from `/shopping`. Launch the icon and record standalone launch, session behavior and bottom inset. `/todo` and `/projects` have their own manifests/start routes and share the same data; install them from their corresponding routes if desired. Actual iCloud passkey synchronization/recovery behavior must be tested on your device, not inferred from Chromium emulation.
4. Ask Dot: “Export two selected shopping additions for Controlfreak: Milk, quantity 2 L; Eggs, quantity 12. Return only version 1 JSON operations using shopping.add. I will paste and review in Preview groceries. Do not claim it was saved.”
5. In the Home Screen app, choose **Import list** → **Shopping / Preview groceries [preview-groceries]**, paste Dot's JSON, review exactly Milk · 2 L and Eggs · 12, then apply. Record the actual receipt. Reload and confirm one of each beside oats. Retry a lost response in the same review; do not create another import to resolve uncertainty.

This is a Dot-generated **paste import**, not proof of direct MCP writes. Report device/iOS version and whether enrollment, sign-in, Home Screen launch and import passed.

## Rollback

If a live signed-out test exposes private app content/data or accepts a write, immediately disable only this Worker's hostname and keep the database for diagnosis. Do not weaken authentication or enable Access bypass. Record the previous deployed Worker version before replacing an existing deployment. Code rollback does not restore D1; preserve migrations and existing credentials, and use the guarded operator recovery process if an independently verified owner needs access restored. Do not delete the database or alter unrelated account resources.

## Observed live rollout

Deployed from the tested passkey implementation `942e440` plus the separately committed migration/handoff artifacts. Worker version/deployment: `8160ec99-8df1-4b98-b3f8-9e75b497c9f3`. Source SHA-256: `6bb0ecefba8a1274ae5a8c47e32d7bee3d39dc1d0ef89b08e217da2dba916222` (checked again during upload). Used the existing connected account, no temporary account or CLI login. All 13 static assets were uploaded through the documented short-lived asset session; the Worker code was uploaded as an ES module with the connector. Route publication used a separate explicit subdomain update.

Read back the deployed version: `raw_run_worker_first=true`, `serve_directly=false`, SPA handling enabled behind the Worker, exact passkey origin/RP, and only the separate D1 binding. Dedicated workers.dev hostname enabled; `previews_enabled=false`. The version metadata's `has_preview` flag does not mean its hostname route is enabled; the explicit subdomain settings were checked independently.

[Live HTTP evidence](owner-preview-verification.json): **21 passed, 0 failed**. `/auth` and its three expected JS/CSS resources returned 200. Signed-out page navigations redirected to `/auth`; API reads, manifests, index.html and app JS/CSS returned 401. Signed-out batch/import writes and forged owner/Access credentials returned 401; cross-origin logout returned 403. No owner was enrolled by the agent. Initial 1042 responses during route propagation cleared before these checks; they were not counted as successful security tests.

Preview D1 after provisioning: auth version 1, setup authorization enabled, zero credentials/sessions, two synthetic items, zero saved batches, and no foreign-key violations. The operator setup code expires one hour after provisioning and is not stored in Git. If it expires before enrollment, re-read the version and issue a new guarded bootstrap authorization while the credential table remains empty.

User confirmed Workers Free. The agent did not enable a paid plan, an email/PIN service, Zero Trust, a custom-domain purchase or inference. Billing Read remains unavailable through the connector, so billing status is based on the user's confirmation rather than a successful API billing inspection.

Actual iPhone enrollment, iCloud synchronization, Home Screen launch and Dot-generated paste receipt remain the owner's acceptance checks. No live owner-authenticated result is claimed from the signed-out checks.
