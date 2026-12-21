# Push notifications and timezone alignment

## Execution plan

1. Confirm the date mismatch at the Sydney/Shanghai midnight boundary; share a single UTC+8 day helper between app, domain grouping and Workflow sweep.
2. Keep standalone MCP source and preview support for future clients. Preserve the current production authentication, named Workflow and disabled production MCP/OAuth routes.
3. Add optional, private Web Push for saved Dot morning/evening briefs and one daily overdue reminder. Use existing Workers/D1, a notification-only service worker, standard Web Crypto Web Push, server VAPID secrets and an additive subscription table. Keep Dot schedules unchanged.
4. Audit with focused boundary, freshness, authorization, fake-push delivery/dedup and browser opt-in checks, plus repository checks. Push checked changes directly to main as authorized in AGENTS.md.
5. Apply the additive production migration, upload the checked build with existing bindings/secrets, provision stable VAPID keys without printing them, attach one half-hour cron, verify signed-out protections and the unchanged Workflow. Never send a real test notification or change billing.

## Implementation and audit

- Confirmed mismatch: at `2026-12-02T14:00:00Z`, Sydney was already December 3 while Asia/Shanghai was December 2. The implicit sweep and legacy domain grouping used Sydney. App, grouping and implicit sweep now agree on December 2, rolling at `16:00Z`. Removed the superseded Sydney-only helper.
- MCP source, dependency and tests retained. Production packager still rejects enabling standalone MCP, matching the current operating configuration.
- Opt-in path: User menu → Controls → Notifications → Enable notifications. Also provides Disable notifications and Send test notification. No browser permission request, service-worker registration or subscription happens before enable.
- Five device cap, restricted push destinations, existing owner auth and origin/body checks, generic lock-screen text, server-only subscription storage. Worker-first assets and no caching preserve app privacy.
- Fresh saved briefs alert on the half-hour check. When both periods are saved before the same check, only the latest produces a generic alert; normally the separated morning/evening saves each alert. Timestamp watermark prevents old content resurfacing after archive from notifying. New subscriptions use current saved brief/date as baseline. Daily overdue starts after 08:00 UTC+8 the next day. See [delivery and setup details](../push-notifications.md).
- Atomic claims prevent duplicate sends during overlapping schedules. Expired endpoints are deleted; failed sends are best effort with no automatic replay.
- Repository lint/typecheck, 72 unit/Worker tests and build passed. Focused fake-push tests use ephemeral keys and a fake fetch; no real notification endpoints are contacted. Tests cover encrypted/authenticated payload construction, concurrent dedup, expired endpoint deletion, device cap/renewals, origin/endpoint rejection, stale/future briefs and timezone agreement.
- Browser suite: 51 checks passed on first run. New notification test initially assumed headless permission was `default`; headless Chromium reports `denied`. Corrected the test to measure calls to requestPermission directly, which verifies the intended behavior without assuming browser policy. Final rerun recorded below.

## Cost and production preflight

Published Free quotas: Workers 100,000 requests/day, 10 ms CPU per invocation, five cron triggers/account; D1 5 million row reads/day, 100,000 writes/day and 5 GB. This feature adds 48 scheduled invocations/day and at most five devices/ten pushes per invocation, using existing D1 and no paid notification service, AI call or new subscription. No-device checks only read the bounded subscription table. Native WebCrypto reduces JS overhead; live delivery CPU under the 10 ms cap remains unmeasured because no real subscriptions/notifications were used. Quota exhaustion can suppress delivery; the implementation does not upgrade a plan.

Cloudflare billing subscription read returned 403 because the connector lacks billing:read; account plan cannot be independently verified through this connection. No billing writes or plan changes were attempted. Existing production D1 verified as `52b8ded6-da36-4015-a24a-c1de5dcfb0b7`, passkey origin/RP correct, workers.dev enabled with preview aliases off, and Workflow `controlfreak-control` still uses Worker `controlfreak` / class `ControlfreakControl`. Existing cron list empty. Pre-release code version `3eab3018-2cad-4be8-a6f7-e7dea7874cd3`, deployment `0195ad0c-4e1c-4592-82f3-261795e59842`.

## Release result

Corrected focused browser test passed (zero calls to requestPermission; disabled setup state; cross-origin subscription blocked). An additional focused rerun verified signed-in `/sw.js` returns 200, JavaScript Content-Type, no-store, and the expected push listener. Combined with the initial run, all 52 browser checks passed. Final lint/typecheck and production build passed. Production package contains 16 private worker-first assets. Implementation pushed to main as `16342e4`. Production deployed with Worker version `94f4a04c-de88-45ab-b1f8-aa41d34f477b`, deployment `3371e945-9b03-43aa-8334-4659dcb8c164` at 07:40 UTC on 21 December 2026. Seven changed assets uploaded across three batches. Live bindings preserve the existing D1, passkey origin/RP and private assets; all three VAPID bindings are secret_text. Keys were generated and consumed inside the Cloudflare connector runtime; private material never appeared in local files or output. One `*/30 * * * *` cron is attached. Named Workflow remains unchanged.

All nine [live HTTP checks](push-http-verification.json) passed: app routes redirect to auth, workspace/push APIs and service worker require authentication, retired MCP/OAuth endpoints return 404, login resources return 200. The initial Python urllib probe returned uniform 403 responses; curl from the same environment reached the app and verified each expected status.

Live Workflow smoke `push-release-smoke-20261221-0741` completed with `ok:true`, implicit `on:2026-12-21`, workspace revision 98. Subscription table readback confirmed zero devices after deployment: no browser was enrolled and no real push/test notification was sent. The first live scheduled delivery has not been observed; browser/OS receipt and live crypto CPU remain unverified until the owner enables a device. Existing Dot jobs, user content, credentials and sessions were not changed. No unrelated PR closure or speculative resource deletion was performed.
