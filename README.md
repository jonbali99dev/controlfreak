# Controlfreak

Private phone-first task, project, and shopping lists. ChatGPT and Dot are the intended day-to-day assistants. Codex is for building and maintaining the project.

- [Product brief and decisions](docs/product-brief.md)
- [Development plan and acceptance checks](docs/superpowers/plans/2026-12-03-controlfreak.md)
- [Milestone 0 compatibility findings and signed-in probe](docs/handoffs/dot-compatibility.md)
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
