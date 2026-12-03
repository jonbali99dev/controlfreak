# Controlfreak product brief

## Product

Controlfreak is a private mobile controller for what Jon needs to do in real life, what needs work in a project or chat, and what to buy. Start from the [Cloud Handbook project codes and workflow](https://github.com/jonbali99dev/cloud-handbook/blob/main/00-organization/REFERENCE-GUIDE.md). The handbook and project repos remain the references for project architecture and handoffs. Controlfreak stores links, short summaries, task state, and list state.

- **To Do** is the default. The master view groups Overdue, Today, Upcoming, and Unscheduled tasks. Each active task is a single record that may also appear in a list or project view. Tab counts show open tasks due today or earlier. Switch between timed and undated views. Provide list creation, sublists, item edits, moves, ordering, archive, and restore with touch and keyboard controls.
- **Projects** has a tab per active project. Show the project code, goal, stack, repo, deployment, canonical handoff, related task lists, and chat links. Reuse `code_Description` to suggest a project for a supplied chat title, preserving the description and allowing correction before linking. Show an activity dot for confirmed activity or a manually flagged update. Open existing private conversation links with their normal sign-in.
- **Shopping** supports simple named lists and sublists, quantities, and check-offs. A shopping list can be populated directly on request or from a suggestion batch that Jon reviews.
- **Phone design** uses React, TypeScript, and shadcn/ui. Use compact monochrome rows, thick square borders, clear hierarchy, visible checked and focus states, and an iPhone-safe bottom inset. To Do, Projects, and Shopping have distinct Home Screen entry routes and share data. Test the actual iOS installation behavior. Two slim bottom bars use blue for the short window and red for the weekly window, only when the underlying figures are available. Keep them visually unlabeled with accessible names and show the actual window and reset on tap. Show project chat context only when a supported source reports it.

## Architecture decisions

**Use one Worker application and database.** Workers Static Assets serves the mobile UI. The Worker API owns list operations and Cloudflare D1 holds app state. Use owner-only passkeys in the app for the browser, as Jon selected on 3 December 2026 to avoid a separate authentication subscription/onboarding. Require a private one-time first-enrollment code and keep an offline recovery code. Cloudflare Access remains an explicit legacy mode; it is not required for the passkey preview. GitHub stores code, migrations, and handoffs. Coding agents use GitHub for development activity.

**Use one server-side action layer and one optional MCP adapter.** The web UI, reviewed imports, and authorized MCP calls all use the same validation and mutation rules. Cloudflare can host the MCP transport and OAuth integration. It is the action service that enforces allowed operations, scopes, confirmation, batch limits, idempotency, and audit. Browser and agent authorization are separate trust paths. Start with an app service and thin adapters in one repository.

**Keep inference in the chat where Jon already works.** The Worker runs deterministic code. There are zero backend model calls for list reads and writes. Asking a model to reason or use a tool still consumes that provider's normal plan usage, and tool schemas, prompts, and responses contribute to context. Usage varies by client and conversation. Prefer one compact batch per explicit push, small receipts, targeted reads, and a saved export instruction for Dot. Use no model polling, chat transcript sync, API keys for inference, or new AI billing account. Dot can maintain a checklist within its existing conversation or an explicitly configured schedule and export just the requested changes. Controlfreak is the source of truth for saved items. Enable unattended writes only after separately proving the exact scheduling surface and reviewing the intended triggers and scopes with Jon.

## Integration choices and evidence

| Path | Decision and trade-off |
| --- | --- |
| Paste and review a structured batch | Ship this with the app. Dot, regular ChatGPT, Claude, and Gemini can produce the same small export. Jon opens Controlfreak, pastes, reviews, and applies. It works without granting a chatbot app access. |
| ChatGPT Work / Dot plugin with MCP | Preferred direct path. OpenAI documents personal plugin testing and Work tooling. Its custom-MCP help currently limits full custom-MCP writes to eligible Business and Enterprise/Edu workspaces and describes read/fetch for Pro. Verify actual eligibility, including desktop versus phone and interactive versus scheduled, on Jon's existing account. A plugin appearing in a directory is insufficient evidence of writable access. |
| Claude or Gemini over MCP | Reuse the authenticated tool endpoint and grant each client its own revocable scopes. Claude documents personal remote connectors. Google documents Gemini Apps developer-mode testing and console onboarding. Verify availability and OAuth for each actual account or client. |
| Embedded assistant, legacy GPT Actions, or storing live lists in GitHub | Leave out of the build. An embedded assistant changes billing and ownership of inference. Legacy GPT creation is restricted on personal accounts and GPT Actions are in retirement. GitHub would turn everyday edits into repository writes and give a list tool code access. |

Sources reviewed 3 December 2026.

- [Connect custom MCP servers in ChatGPT](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt) · [Package and test a Work plugin](https://developers.openai.com/plugins/build/plugins) · [Scheduled tasks in ChatGPT](https://help.openai.com/en/articles/10291617-scheduled-tasks-in-chatgpt) · [Custom GPT availability](https://help.openai.com/en/articles/8554397-creating-and-editing-gpts)
- [Claude custom remote connectors](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp) · [Gemini Apps Developer Mode](https://developers.google.com/connected-apps/mcp/dev-mode)
- [Workers Static Assets](https://developers.cloudflare.com/workers/static-assets/) · [Cloudflare D1](https://developers.cloudflare.com/d1/) · [Cloudflare MCP authorization](https://developers.cloudflare.com/agents/model-context-protocol/protocol/authorization/) · [Home Screen web apps and Web Push](https://webkit.org/blog/13878/)
- [Codex App Server telemetry](https://learn.chatgpt.com/docs/app-server) · [Work and Codex usage windows](https://help.openai.com/en/articles/20001516-managing-usage-with-gpt-6-astra-in-work-and-codex)
