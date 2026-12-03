# Controlfreak chat connection

The permanent app and its ChatGPT setup are recorded in [STRUCTURE.md](../../STRUCTURE.md). The owner-preview instructions below describe the original staging workflow.

This change adds the actual MCP resource to the passkey app from the interface branch. The [disposable OAuth probe](https://github.com/jonbali99dev/controlfreak/pull/7) established a signed-in ChatGPT read. The live app has a separate OAuth store and consent. Recreate the ChatGPT connector against the app's own HTTPS `/mcp` URL.

## Enable on the owner preview

1. Apply `migrations/0004_mcp_connections.sql` to the chosen Controlfreak D1 database after the existing migrations. Create a separate Cloudflare KV namespace for this app's OAuth data. Set `CONTROLFREAK_OAUTH_KV_ID` in the deployment shell or bind that namespace as `OAUTH_KV` in the Worker upload. Use distinct bindings for preview and production. The deployment has no OAuth namespace binding unless one is configured. The test harness supplies its own in-memory namespace.
2. Keep `AUTH_MODE=passkey`, the exact HTTPS `APP_ORIGIN`, and the passkey RP ID for the deployed hostname. Configure `MCP_REDIRECT_URI` as the exact HTTPS callback reported by the ChatGPT plugin, often `https://chatgpt.com/connector_platform_oauth_redirect`. Set `MCP_ENABLED=1` on the intended app when its database, OAuth namespace, and callback are ready. Connector routes return 404 until enabled.
3. In ChatGPT, add a private custom MCP server using the app's exact HTTPS `/mcp` URL. Choose **OAuth** and **Dynamic Client Registration**. Set the base scope `lists:read` for reading. Include `lists:append` if you want the option to approve additions. Keep OIDC off. The server uses PKCE S256 and accepts only the configured callback.
4. On Controlfreak's consent page, sign in with your passkey, select up to 25 existing lists, and leave the optional append box clear for read-only access. To test writes, choose one test list and explicitly allow appends.
5. In a fresh Work chat, select the plugin. Ask it to call `list_targets`, `list_items`, and, if approved, `append_items` with one test item and a stable request ID. Check that the item shows in Controlfreak and a retry returns the same receipt. Check an unrelated list is absent. Test the signed-in account's write entitlement independently.
6. Visit `/oauth/connections` in the signed-in Controlfreak app to revoke a test grant. The next tool call is rejected and refresh fails. Passkey recovery also invalidates grants issued under an earlier owner version. Remove any test items through the app.

For the existing direct-upload owner preview workflow, run `scripts/prepare-owner-deploy.mjs` with `CONTROLFREAK_MCP_ENABLED=1`, `CONTROLFREAK_OAUTH_KV_ID`, and `CONTROLFREAK_MCP_REDIRECT_URI` in the packaging environment. With the flag unset, the upload metadata omits connector configuration. The packager includes the build's Worker compatibility flags.

## Boundaries

- `list_targets` returns only approved, visible destinations. `list_items` returns at most 25 visible items per call and a next offset. It exposes item state and approved list titles. Parent titles, project metadata, repository files, and chat transcripts are outside the tool responses.
- `append_items` accepts one destination, one caller-supplied request ID, and at most 25 titles with optional due dates or shopping quantities as appropriate. The server generates item IDs and assigns positions. Reusing an ID with the same content returns the prior receipt. Changed content conflicts. Writes are limited to 10 attempts per connection per minute.
- Browser passkey sessions and OAuth tokens are separate. The app serves no general-purpose write tool. Lists/projects, hierarchy, status edits, archives, settings, and credentials are managed in Controlfreak. Existing reviewed paste imports remain available.
- The connector does not call an AI provider. Its client controls model use and tool approval. The adapter is standard MCP. To onboard another client, verify its workspace capability and register its exact trusted callback in a future configuration revision.

## Verification

Run `npm run check` and `npm run test:e2e`. The local tests include real D1 action checks and a browser passkey/OAuth flow using synthetic list data and a test callback. Verify the signed-in ChatGPT connector after enabling it on the chosen hostname. That hosted acceptance is pending.
