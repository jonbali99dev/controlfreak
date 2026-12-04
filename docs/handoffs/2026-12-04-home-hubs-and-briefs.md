# Home hubs, Dot brief slot and project migration

Source `0a105dc` was pushed directly to main and deployed to https://controlfreak.jonbali99dev.workers.dev/ under the owner's standing authorization.

## Home page

- Four square coloured launch boxes open To Do, Projects, Shopping and Notes, with their standard symbols, open-item/record counts and attention/update badges. The palette uses measured contrasting text/icons. Supporting labels honour text-size controls.
- Quick list and project strips use assigned colours and open the correct destination. Today & urgent task rows now include coloured source badges, and these navigate out of Home to the right To Do/shopping list.
- A compact Task brief slot is first. It selects the latest valid, non-archived `cf-brief-morning` or `cf-brief-evening` note by a timestamp in its title, clips the preview and offers a full-reading dialog. Empty state makes no scheduling claim. Invalid/future timestamps are ignored; briefs older than 18 hours are labelled Previous, including a one-shot local expiry timer without network polling.
- Notes uses its existing schema: title `Morning brief · <ISO timestamp with explicit timezone>` or `Evening brief · <timestamp>`, plain text body, section Daily briefs. No database field, table or migration was added.
- App dates, Today/attention classifications, midnight rollover, brief time display and backup filenames now share the owner's current Asia/Shanghai timezone. The legacy Worker default for omitted sweep dates remains unchanged; the Dot prompt explicitly passes the current local `on` date.
- [Dot setup prompt](../dot-daily-brief-prompt.md) is available in Home → Dot setup with Copy prompt and a selectable fallback. It asks the chosen Dot to create flexible morning/evening jobs around 08:00 and 19:00 Asia/Shanghai, read current tasks through Cloudflare, save a Notes brief and send it in that Dot. It checks actual connector access and scheduler success. **No automation was created or changed here**, as the owner explicitly requested only the prompt.
- Home consumes the existing workspace response: no added server fetch, AI inference, paid service or continuous polling. A published brief appears on normal load/refresh. Unpushed drafts remain invisible to external readers.

## Approved project migration

The owner confirmed Studio, Slurps Up Events, Haru and Finance as the scope. The Cloud Handbook and canonical source handoffs were read, including Haru/Finance source caveats. Studio PR 21 was independently verified still open on 4 December 2026; its release/migration requirements are not claimed complete.

The existing Studio and Slurps records were reused, with their order, goals, stack and links preserved and colours assigned. Haru and Finance were added with source pointers and recorded access/publication caveats. Added four untabbed project task lists and ten source-backed next actions, with no invented deadlines or urgency. Existing order was preserved; new records were appended for the owner to arrange. Neither Overhead variant was imported or changed.

One 18-operation batch (6,558 UTF-8 JSON bytes with normal JSON spacing) completed through production Workflow `home-project-port-20261204-v1`. Receipt `ffe15ebb-8713-4b00-b63a-2cfcb8561174`, workspace revision 50. Trust the receipt; no routine readback was performed. The [migration record](project-migration-2026-12-04.json) contains sources and exact historical command. Do not copy old creates under a new request ID. No source application, infrastructure, event publication, financial balance or original chat history was moved or changed.

## Verification

- Lint, TypeScript and all 67 unit/Worker tests passed. New tests cover brief selection, timestamp validation, archived/empty/future rejection and expiry.
- Full 51-test browser suite passed after the functional/timezone changes. The final typography/wording build was followed by five focused browser checks; all passed. Coverage includes home links/counts/colours, 320px layout and Large text, empty/latest/Previous brief states, full reading, clipboard prompt, no added workspace pulls or batch writes, app midnight rollover and consistent Home/task labels.
- Reviewed 320px home-hub and populated-brief screenshots. Review found no remaining material findings after the timezone fix. Mobile Chromium is automated; physical iPhone appearance remains owner acceptance.
- All 21 [production HTTP checks](home-hubs-release-verification.json) passed. Private assets/API/manifests remain protected; entry routes redirect to auth; auth assets work; signed-out/cross-origin writes reject; retired MCP/OAuth routes remain unavailable.

## Deployment

- Source: `0a105dc`.
- Version: `3eab3018-2cad-4be8-a6f7-e7dea7874cd3`, 100%.
- Deployment: `0195ad0c-4e1c-4592-82f3-261795e59842`.
- Backend etag unchanged: `48663051e995699511a51412ff388255a443337ff4a94ba83b543eaf0df7e4bf`.
- Readback confirmed production D1 `52b8ded6-da36-4015-a24a-c1de5dcfb0b7`, passkey origin/RP, named ControlfreakControl Workflow handler, compatibility and private worker-first assets.

UI rollback is separate from the already committed project data. Any compensating content change needs fresh revisions and should preserve owner edits; retain Notes/showAsTab-aware validation from prior releases.
