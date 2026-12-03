# Controlfreak OAuth MCP probe

A disposable Cloudflare Worker for exercising ChatGPT's OAuth connection to an MCP server. The Worker issues OAuth grants and serves MCP at the same HTTPS hostname. The probe uses Cloudflare's Workers OAuth Provider and the MCP TypeScript SDK. It has two disposable KV namespaces and no Controlfreak database, passkey credentials, project files, or inference binding.

## Verify locally

Use Node 22 or later and run these from this directory.

```sh
npm ci
npm test
npm run build
```

The tests use an isolated Worker runtime and simulate a registered OAuth client. They run authorization code and PKCE exchange, exercise owner consent, inspect stored synthetic state, and verify that a read-only grant lacks the write tool. The build defaults to disabled workers.dev and preview aliases. This local proof does not establish ChatGPT workspace eligibility.

## Publish a short-lived probe on Cloudflare

1. In your Cloudflare account, create **two fresh Workers KV namespaces** for this probe. Copy the OAuth namespace ID to `PROBE_OAUTH_KV_ID` and the marker namespace ID to `PROBE_MARKERS_KV_ID` in the operator's deployment shell. The probe configuration is separate from the live app.
2. Identify the dedicated Worker origin. With workers.dev, it is `https://controlfreak-oauth-probe.<your-workers-subdomain>.workers.dev`. Use that exact origin for `PROBE_ORIGIN`. The URL to paste into ChatGPT is that origin followed by **`/mcp`**.
3. Build and deploy this directory with `npx cf deploy` using the intended account. For the first deploy leave `ENABLE_CONTROLFREAK_OAUTH_PROBE` unset. That creates the Worker without publishing its hostname. In its Cloudflare settings, add four **Secret** variables.

   | Variable | Value |
   | --- | --- |
   | `PROBE_ORIGIN` | The exact HTTPS origin, without a trailing slash |
   | `PROBE_REDIRECT_URI` | The exact callback from ChatGPT's plugin setup or management page. Use the stable callback only if the client displays that callback mode. |
   | `PROBE_OWNER_CODE` | 32 cryptographically random bytes encoded as 64 lowercase hex characters. Enter this only on the probe's own consent page. |
   | `PROBE_EXPIRES_AT` | An ISO timestamp within the next hour, for example a time 30 minutes ahead. The Worker stops serving requests at expiry. |

   If ChatGPT displays the callback only after it can reach the Worker, initially use the stable [OpenAI documented callback](https://developers.openai.com/plugins/build/auth#protect-callbacks-with-issuer-identification) for the discovery step. Compare the callback shown by ChatGPT before authorizing. Update the secret if needed and retry client registration. The Worker checks an exact callback match, and advertises issuer identification through the provider.
4. With the real namespace IDs still set, deploy again using `ENABLE_CONTROLFREAK_OAUTH_PROBE=1 npx cf deploy`. Verify that a signed-out MCP request returns `401` with an OAuth challenge. Check both discovery documents and verify that the advertised resource is the exact `/mcp` URL. Keep version preview aliases disabled. Tokens last 10 minutes and refresh tokens are disabled. Keep the owner code and access tokens out of chat and logs.

## Test from ChatGPT

1. In the intended Work workspace, open **Plugins → + → Add custom MCP server**. Name it **Controlfreak OAuth Probe**, paste the probe's HTTPS `/mcp` URL, select **OAuth**, and follow the private setup. The scaffold advertises Dynamic Client Registration (DCR).
2. On the probe consent page, enter the owner code and choose **Read only**. In a fresh Work chat, select the connector and ask it to use `synthetic_read` with run ID `cf-m0-work`. An empty marker returns `present: false`. Check that ChatGPT cannot use the write tool with this grant.
3. Start a fresh authorization for the probe, disconnecting and reconnecting privately if needed. Choose **Read and write**. Ask ChatGPT to call `synthetic_write` with that run ID and `present: true`. Compare its receipt ID with the marker in the probe KV namespace, then ask ChatGPT to return the same marker using `synthetic_read`.
4. Ask ChatGPT to clear the marker using the same run ID and `present: false`. Verify the marker is gone in Cloudflare. KV is eventually consistent across regions, so recheck if a different location briefly returns the older marker. Repeat from another chat if you want to confirm that chat can use the same connector.
5. Disconnect the ChatGPT probe. Disable the dedicated Worker hostname and remove its owner code. After confirming both KV namespaces belong to this probe, clean them up. Keep any outcome notes limited to synthetic receipts, the workspace type, and the chat surface tested.

If workspace policy disallows writes, record the read result and use Controlfreak's reviewed export for additions. The production integration can reuse the MCP resource pattern and apply list-level grants through the existing action service.
