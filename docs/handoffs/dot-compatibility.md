# Controlfreak · Dot compatibility · Milestone 0

Recorded 3 December 2026 (Australia/Sydney). Base: `7b5ae47` on `main`. Scope: Milestone 0 from the [product brief](../product-brief.md) and [development plan](../superpowers/plans/2026-12-03-controlfreak.md).

## OAuth probe update

On 3 December 2026 at 9:46 pm Sydney time, Jon reported that his signed-in ChatGPT session called `synthetic_read` for `cf-m0-work` and returned `present: false`. A separate authenticated tool call from the Codex chat independently returned that same structured result. The callable plugin exposed the read tool under this grant. The signed-in ChatGPT read is confirmed. The separate write grant, marker write/readback/cleanup, and access from an existing Dot chat, phone, or schedule are pending.

The deployed [OAuth probe](../../experiments/oauth-probe/README.md) uses isolated synthetic markers and a separate grant store. No live Controlfreak list data was read or changed.

## Original bearer probe result

**Signed-in Work/Dot write: pending; no authenticated remote write was performed.** The available session is Codex in the desktop app using a managed Cloud computer, not the existing Dot session. Jon chose to run the signed-in probe from this handoff. This is an access limitation of this test session, not evidence that Jon's plan rejects writes.

A disposable [probe and runbook](../../experiments/dot-probe/README.md) is ready for that test. It has no production bindings or app data. Local HTTP checks proved bearer authentication, a persisted synthetic write, receipt verification, idempotent retry, removal, and credential expiry. They do **not** satisfy the Work/Dot remote-write proof. No app, production OAuth adapter, import UI, or schedule was implemented.

## Observed evidence

| Surface / check | Exact observation | Result |
| --- | --- | --- |
| Current execution surface | Codex desktop chat `ctrl_Verify`; managed Cloud workspace `/workspace/controlfreak` | Development surface only; not Work/Dot |
| Available browser inventory | CUA inventory returned one Cloud Chrome browser (`type: cdp`, id `1`) with `tabs: []`; no Dot or connected local extension browser appeared | Existing signed-in Work/Dot session not exposed |
| Cloud configuration | Environment `ccarenv_b64_Y2NhcmVudl9jOWY1OTdlMDkzNTA4MTkxYjU3OTZmYjkxZTAwYWU4Yw`; restricted networking, configured portal only SSH port 22; ChatGPT excluded from allowed hosts; browser initialization also reported `Domain forbidden` for ChatGPT telemetry | No remote HTTPS probe URL or authenticated ChatGPT session established; settings unchanged |
| Plugin discovery | Connected Plugin Management search for `Controlfreak` returned `plugins: []`; no Controlfreak tool in the callable tool inventory | No callable Controlfreak integration found; search is not an exhaustive install/eligibility check |
| Existing connected Pages API | Read access and writable metadata observed through the connected Pages plugin | Built-in/connected Pages capability only; no Page was written; not evidence for custom MCP writes |
| Local fixture | `node --test experiments/dot-probe/probe.test.mjs` on Node v24.22.3: 2 tests passed | Authenticated loopback HTTP write/read-back/remove passed; not a ChatGPT invocation |

The local test used `cf-m0-test-01` in a newly created OS temporary directory. It compared the persisted marker and returned receipt, verified retry equality, removed the marker, and deleted the temporary directory in cleanup. Credentials were test-only; no runtime state or tokens are committed. No remote server was deployed, so there was no remote fixture to remove.

## Compatibility matrix

| Intended surface | Plan / account | Authentication and scope | Confirmation shown | Write / cleanup |
| --- | --- | --- | --- | --- |
| New ChatGPT Work chat | Unknown; account UI not inspected | Not connected | Not reached | Not tested / not applicable |
| Existing Dot chat | Exact chat not available; plan unknown | Not connected | Not reached | Not tested / not applicable |
| Work desktop personal plugin | Directory UI not accessible from this session | Installation not attempted | Not reached | Not tested / not applicable |
| ChatGPT web | No signed-in browser session exposed | Not connected | Not reached | Not tested / not applicable |
| Phone / iOS | Not available | Not connected | Not reached | Not tested / not applicable |
| Scheduled Dot run | No schedule created or invoked | Not connected | Not reached | Not tested / not applicable |
| Codex localhost test runner | Not a ChatGPT subscription test | Fixed bearer, `probe:write`, single synthetic marker, 30-minute lifetime | No ChatGPT confirmation layer involved | Passed / temporary state removed |

## Current documentation checked

These sources were fetched on 3 December 2026; they describe different paths and are not an account entitlement check.

- [Custom MCP connections](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt): describes full MCP on Business/Enterprise/Edu web, limited custom read/fetch for Pro, workspace permissions, and context-dependent write confirmation.
- [Plugin packaging and personal testing](https://developers.openai.com/plugins/build/plugins): describes personal/repository plugin testing, registered MCP connections, and API-key bearer configuration. Local packaging alone does not establish writable access; fixed bearer credentials do not prove OAuth support.
- [Connect and test](https://developers.openai.com/plugins/deploy/connect-chatgpt): describes HTTPS or Secure MCP Tunnel setup and testing actual tool calls. API Playground tests would be a different surface and are not used here.

## Signed-in test still required

Follow the [probe runbook](../../experiments/dot-probe/README.md). First establish a trusted temporary remote endpoint and check whether the account permits private authenticated installation. If bearer authentication or installation is unavailable, record the visible blocker and retain the fallback below. The probe deliberately does not implement an OAuth service to work around that gate.

For each new-chat and existing-Dot run, append:

```text
Test time and timezone:
Plan/workspace (or unknown):
Client/version/device/mode:
Exact chat title/link:
Endpoint host (no token):
Private plugin setup/auth method:
Scope: probe:write (one disposable synthetic marker)
Run ID:
Tool selected and actual arguments:
Confirmation: shown / not shown / blocked, with outcome
Tool receipt ID and timestamp:
Independent host state matched receipt: yes / no
Removal receipt and host marker null: yes / no
Plugin disconnected, process/tunnel stopped, state removed: yes / no
Result: proved / blocked / not tested (include exact visible error)
```

Do not mark the plan's remote-write checkbox complete until tool and host evidence match. Manual app work and paste import can proceed independently.

## Paste-and-review path retained

Give Dot this reusable instruction now; the import UI remains Milestone 2:

> When I say “send this to Controlfreak,” export only the additions I explicitly selected. If an authorized Controlfreak tool is available and its destination and scopes are clear, call it once and report its actual receipt. Otherwise produce one JSON object with version 1 and operations, with no Markdown fence or surrounding prose. Use only tasks.add with title and optional dueDate in YYYY-MM-DD, or shopping.add with title and optional quantity as a string. Ask me to resolve ambiguous titles, dates, quantities, or destinations before exporting. Use at most 25 operations, titles of at most 200 characters, and a total UTF-8 payload of at most 16 KiB; ask me to split larger selections. Do not export edits, archive, delete, or permission operations through this addition-only fallback. Keep suggestions in chat until I select them. I choose the destination, review, and apply in Controlfreak. An export is not a saved result; never claim it was applied without an app receipt.

Disposable example (format only; not imported):

```json
{"version":1,"operations":[{"op":"tasks.add","title":"DISPOSABLE Controlfreak probe"},{"op":"shopping.add","title":"DISPOSABLE test item","quantity":"1"}]}
```

The eventual app must validate the full batch, show the chosen destination and exact changes, and require owner apply. This handoff does not claim that an import endpoint or review screen exists yet.

## Handoff decision

Proceed with manual Milestone 1 and keep paste-and-review in Milestone 2. Direct Dot integration stays conditional on the signed-in evidence above. No plan upgrade, paid infrastructure, public plugin publication, account-wide permission change, or unattended write was enabled.
