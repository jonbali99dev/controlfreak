# Controlfreak

Private phone-first task, project, and shopping lists. ChatGPT and Dot are the intended day-to-day assistants. Codex is for building and maintaining the project.

- [Production structure and operating guide](STRUCTURE.md)
- [Cloudflare pull and update protocols, including notes](docs/control-protocols.md)
- [Interface design reference](docs/interface-design.md)
- [Interface restructure and saving behavior](docs/handoffs/interface-restructure.md)
- [Product brief and decisions](docs/product-brief.md)
- [Development plan and acceptance checks](docs/superpowers/plans/2026-12-03-controlfreak.md)
- [Chat integration and project porting](docs/handoffs/chat-integration.md)
- [Live Controlfreak MCP setup](docs/handoffs/live-mcp.md)
- [Project codes and handbook workflow](https://github.com/jonbali99dev/cloud-handbook/blob/main/00-organization/REFERENCE-GUIDE.md)

## Start a fresh Codex chat

Use the private repository `jonbali99dev/controlfreak`. Run these in order from current `main`. Use a separate branch for each milestone and merge it before starting work that depends on it. Each chat should record the commit or PR, verification, and any open decisions in its handoff.

1. **`ctrl_Verify Dot write access`**

   “Read the Controlfreak product brief and implement Milestone 0 only. Verify one authenticated synthetic write on my existing ChatGPT Work/Dot surface if my account and session allow it. Record the exact surface and result. Use disposable test data. Keep the paste-and-review path in scope if direct writes are unavailable.”
2. **`ctrl_Build mobile lists`**

   “Read the product brief, Milestone 0 findings if available, and the development plan. Implement Milestone 1. Build and verify the manually editable To Do, Projects, and Shopping views on a phone viewport and an authenticated preview.”
3. **`ctrl_Connect Dot and list import`**

   “Read the product brief, the Milestone 0 findings, and the development plan. Implement Milestone 2 against the merged mobile app. Verify paste-and-review and any eligible ChatGPT Work/Dot write path end to end. Prove retries, scopes, and rollback behavior.”
4. **`ctrl_Verify other clients and reminders`**

   “Read the product brief and the development plan. Implement the applicable Milestone 3 slices one at a time, beginning with Claude or Gemini if requested. Verify each client and phone surface independently. Show quota or context only when backed by a verified source.”

## Mobile app development

Milestone 1's manual app is merged. Milestone 2 adds paste/review/apply imports and guarded undo; see the [Dot export instruction](docs/handoffs/dot-export.md) and [verification handoff](docs/handoffs/milestone-2-imports.md). Direct Work/Dot writes remain conditional on eligibility evidence. Read the [app handoff](docs/handoffs/controlfreak-overview.md) for commands, auth, bindings, deployment setup, and remaining owner-preview/iOS checks.

```sh
npm ci
npm run check
npm run test:e2e
```

The browser suite uses a loopback-only signed synthetic identity and temporary local D1 state. It does not prove owner email-PIN sign-in or iOS installation. No inference API keys are used.

The production app uses owner-only passkey authentication. See the [production structure and operating guide](STRUCTURE.md) and the [passkey recovery runbook](docs/handoffs/owner-preview.md). The minimal login page is public; app routes, data and app assets require a verified owner session.
