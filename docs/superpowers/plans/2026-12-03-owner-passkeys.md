# Owner Passkeys Implementation Plan

> For agentic workers: use superpowers:executing-plans inline, with test-driven-development and one fresh final security review.

Goal: Replace preview email PIN with owner-only passkey sign-in, preserving imports and free infrastructure.
Architecture: explicit auth mode, SimpleWebAuthn server verifier, D1 atomic challenges/credentials/sessions, public minimal login assets and private app routes.
Spec: ../specs/2026-12-03-owner-passkeys-design.md
Global constraints: no paid service or inference; exact origin/RP; no public signup; random setup/recovery codes; secret hashes only; owner-only sessions; preserve drafts; separate seeded preview database.
Review focus: initial ownership races, recovery races/replay and lost responses, incorrect origins/alternate hostnames, session fixation/revocation and CSRF, free plan status and actual iPhone limits.

- [x] Write failing Worker tests for fail-closed session auth, bootstrap denial, challenge expiry/replay, rate limits and CSRF. Implement migration 0003 and src/worker/passkeys.ts. Expected: Vitest green, real D1 guards atomic transitions.
- [x] Write served WebAuthn tests for real virtual-authenticator enrollment, login/logout, recovery revoking old sessions, origin denial and shopping import. Implement public login client/assets and explicit auth-mode integration. Expected: new E2E and existing app tests green.
- [x] Read the full diff in a fresh security review; fix Important findings with RED→GREEN tests. Run npm run check and npm run test:e2e sequentially. Commit and create a reviewable PR.
- [x] Confirm chosen hostname and Workers/D1 Free billing; provision only hashed temporary setup code, apply migration 0003 to separate preview DB, deploy passkey mode with preview aliases disabled. Verify signed-out app/data denial and live login document; provide owner setup and iPhone acceptance instructions without claiming actual-device success.

Completed implementation and live signed-out deployment verification. Actual owner iPhone enrollment and acceptance are pending; see ../../handoffs/owner-preview.md. Reviewer Important findings fixed in one regression pass; three auth minors and the earlier internal scoped-input minor are documented there. User confirmed the hostname and Workers Free plan; no paid plan was enabled.
