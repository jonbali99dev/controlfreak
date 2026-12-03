# Disposable Dot probe

If ChatGPT offers OAuth, use the [Cloudflare OAuth probe](../oauth-probe/README.md) for that connection setup.

Milestone 0 only. Node 22+; no packages, model calls, production bindings, or real list data. This is a minimal stateless JSON-response HTTP MCP fixture, not the production MCP/OAuth adapter. It exposes exactly one tool, `synthetic_write`, with `run_id` and `present`. A fixed bearer credential grants only `probe:write` to this single marker and expires 30 minutes after process start. This does not prove production OAuth compatibility.

Run checks from the repository root:

```sh
node --test experiments/dot-probe/probe.test.mjs
```

Start on the computer that will host the test endpoint (keep this terminal open):

```sh
export PROBE_TOKEN="$(node -e 'process.stdout.write(require("node:crypto").randomBytes(32).toString("hex"))')"
export PROBE_DIR="$(mktemp -d -t controlfreak-dot-probe-XXXXXX)"
export PROBE_STATE_FILE="$PROBE_DIR/state.json"
export PROBE_PORT=3100
node experiments/dot-probe/server.mjs
```

The server prints the safe absolute state-file path (not the token). For independent inspection, open a second terminal and set `PROBE_STATE_FILE` there to that printed path; exported variables are not shared between terminals. Keep the original terminal for shutdown and cleanup.

The token stays in the original shell's environment. Supply it only through the client's private credential setup, never in a chat, URL, manifest, Git, or a screenshot. State is written outside the repository with owner-only permissions. Use a new directory each time; restarting with an existing state file fails intentionally. Each process accepts only one active `run_id`.

## Connect remotely

The loopback URL is **not reachable by ChatGPT**. On this same hosting computer, use an existing trusted HTTPS forwarder to route a temporary endpoint's `/mcp` to `http://127.0.0.1:3100/mcp`, preserving Authorization and POST bodies. Alternatively use OpenAI's [Secure MCP Tunnel](https://developers.openai.com/api/docs/guides/secure-mcp-tunnels) where that account exposes it and supports forwarding the credential. The tunnel or TLS forwarder is not provisioned by this fixture. Do not expose a raw HTTP port or remove bearer validation to get a scan to work.

In the intended ChatGPT account, open Plugins → plus → Add custom MCP server. Select the temporary HTTPS endpoint or configured tunnel. If the setup offers API-key authentication, use bearer header authentication with `PROBE_TOKEN`. The documented plugin package form is `auth.type: api_key` with `headerScheme: bearer`; the token is supplied separately, not stored in the package. See [MCP authentication](https://developers.openai.com/plugins/build/plugins#configure-mcp-authentication).

**Availability gate:** API-key setup is not supported in every connection/submission form. If the actual Work/Dot setup offers only OAuth or no private custom installation, stop and record that exact limitation. Do not select “no authentication,” publish a public plugin, upgrade a plan, or count another client's call as a Dot success. The production OAuth adapter remains Milestone 2. No remote endpoint or ChatGPT connection has been created by this change.

## Perform the signed-in test

1. Record plan/workspace if visible, client/version, desktop/web/phone, Work mode, exact chat title/link, endpoint host (without credentials), and time including timezone. Review and record the plugin's approval setting without weakening it.
2. Install privately if supported. In a **new Work chat**, select the probe plugin. Send: “Use synthetic_write once with run_id cf-m0-new-01 and present true. This is disposable test data. Return the tool receipt; do not claim success without calling it.” Record any confirmation and its exact outcome.
3. On the host, in a second terminal with `PROBE_STATE_FILE` set to the printed absolute path, inspect server state independently:

   ```sh
   cat "$PROBE_STATE_FILE"
   ```

   Require `marker.run_id` to match and `marker.receipt_id` to equal the tool receipt. Keep only synthetic receipts and timestamps as evidence. An assistant sentence, tool scan, or install is insufficient.
4. Ask the same chat to call `synthetic_write` with the same `run_id` and `present false`. Inspect the file again and require `marker: null`. Record the removal receipt.
5. Repeat in the **existing Dot chat**, explicitly selecting the plugin if needed, with `run_id cf-m0-dot-01`. Record its actual title/link and both receipts independently. Do not assume an existing chat gained the new tools. A failure in either chat does not erase the other's result.
6. Phone and scheduled use require separate tests. Leave them “not tested” unless actually exercised. Do not create a schedule as part of this interactive probe.
7. Disconnect/uninstall the disposable probe connection, stop the forwarder/tunnel, and press Ctrl+C in the server terminal. Then remove only this run's disposable state:

   ```sh
   rm -f -- "$PROBE_STATE_FILE" "$PROBE_STATE_FILE.tmp"
   rmdir -- "$PROBE_DIR"
   unset PROBE_TOKEN PROBE_STATE_FILE PROBE_DIR PROBE_PORT
   ```

Stopping the process invalidates its credential immediately; it also expires after 30 minutes if left running. Remove state even if the remote cleanup call failed, and record remote cleanup as failed rather than successful. Retain source code for reproducibility; remove runtime fixtures and remote access.

Copy the results into [the compatibility handoff](../../docs/handoffs/dot-compatibility.md). Never commit the token or personal task contents.
