import OAuthProvider, {
  AuthorizationError,
  OAuthError,
  type OAuthHelpers,
  type OAuthResourceContext,
} from "@cloudflare/workers-oauth-provider";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";
import { ActionError } from "../domain/contracts";
import { listDestinationLabel, listIsVisible } from "../domain/selectors";
import type { Env } from "./index";
import {
  appendItems,
  appendSchema,
  applyWorkspaceBatch,
  grantSchema,
  listIdSchema,
  listItems,
  listTargets,
  mcpScopes,
  readWorkspaceRecords,
  workspaceApplySchema,
  workspaceReadSchema,
} from "./mcp-actions";
import { isActiveConnection } from "./mcp-grants";
import { authSettings, passkeyAuthVersion } from "./passkeys";
import { readBoundedBody } from "./request";
import { readWorkspace } from "./service";

const resourcePath = "/mcp";
const authorizePath = "/oauth/authorize";
const connectionsPath = "/oauth/connections";
const endpoints = new Set([
  resourcePath,
  authorizePath,
  connectionsPath,
  "/oauth/register",
  "/oauth/token",
  "/.well-known/oauth-authorization-server",
  "/.well-known/oauth-protected-resource",
  "/.well-known/oauth-protected-resource/mcp",
]);
type OAuthEnv = Env & { OAUTH_PROVIDER?: OAuthHelpers };
const escapeHtml = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        character
      ]!,
  );
const plain = (message: string, status: number) =>
  new Response(message, { status, headers: { "Cache-Control": "no-store" } });
function page(title: string, content: string, callback?: URL) {
  const formSources = callback
    ? " " + callback.origin + callback.pathname.replaceAll(";", "%3B")
    : "";
  return new Response(
    '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>' +
      escapeHtml(title) +
      "</title><h1>" +
      escapeHtml(title) +
      "</h1>" +
      content +
      "</html>",
    {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "Referrer-Policy": "same-origin",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy":
          "default-src 'none'; form-action 'self'" +
          formSources +
          "; base-uri 'none'; frame-ancestors 'none'",
      },
    },
  );
}

export function isMcpRoute(path: string) {
  return (
    endpoints.has(path) ||
    path.startsWith("/oauth/") ||
    path.startsWith("/mcp/")
  );
}

function redirect(location: string, status = 303) {
  return new Response(null, {
    status,
    headers: {
      Location: location,
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}

async function signedInVersion(request: Request, env: Env) {
  try {
    return await passkeyAuthVersion(request, env);
  } catch (error) {
    if (error instanceof ActionError && error.code === "UNAUTHENTICATED")
      return null;
    throw error;
  }
}

function hasFormOrigin(request: Request, origin: string) {
  return (
    request.headers.get("Origin") === origin &&
    request.headers.get("Sec-Fetch-Site") !== "cross-site" &&
    request.headers.get("Content-Type")?.split(";")[0] ===
      "application/x-www-form-urlencoded"
  );
}

async function consent(
  request: Request,
  env: OAuthEnv,
  origin: string,
  callback: URL,
) {
  if (!["GET", "POST"].includes(request.method))
    return plain("Method not allowed", 405);
  const oauth = env.OAUTH_PROVIDER;
  if (!oauth) return plain("OAuth is unavailable", 503);
  let authorization;
  try {
    authorization = await oauth.parseAuthRequest(request);
  } catch (error) {
    if (error instanceof AuthorizationError)
      return plain("Invalid authorization request", 400);
    throw error;
  }
  if (
    authorization.redirectUri !== callback.href ||
    authorization.resource !== origin + resourcePath ||
    authorization.codeChallengeMethod !== "S256" ||
    !authorization.scope.includes("lists:read")
  )
    return plain("Invalid authorization request", 400);
  if (request.method === "POST" && !hasFormOrigin(request, origin))
    return plain("Forbidden origin", 403);
  const authVersion = await signedInVersion(request, env);
  if (authVersion === null) {
    if (request.method !== "GET")
      return plain("Sign in again before granting access", 401);
    const login = new URL("/auth", origin);
    login.searchParams.set(
      "returnTo",
      authorizePath + new URL(request.url).search,
    );
    return page(
      "Sign in to connect Controlfreak",
      '<p><a href="' +
        escapeHtml(login.pathname + login.search) +
        '">Continue with your passkey</a></p>',
    );
  }
  const client = await oauth.lookupClient(authorization.clientId);
  if (!client) return plain("Unknown OAuth client", 400);
  const clientName = client.clientName?.slice(0, 100) || "ChatGPT";
  const state = await readWorkspace(env.DB);
  const activeLists = state.lists.filter((list) =>
    listIsVisible(state, list.id),
  );
  const canAppend = authorization.scope.includes("lists:append");
  const canManage = authorization.scope.includes("workspace:manage");
  if (request.method === "GET") {
    const choices = activeLists
      .map(
        (list) =>
          '<p><label><input type="checkbox" name="list" value="' +
          escapeHtml(list.id) +
          '"> ' +
          escapeHtml(listDestinationLabel(state, list.id)) +
          "</label></p>",
      )
      .join("");
    return page(
      "Allow Controlfreak access",
      "<p>Registered client: " +
        escapeHtml(clientName) +
        ". Callback host: " +
        escapeHtml(callback.hostname) +
        ".</p><p>For limited access, select up to 25 lists.</p>" +
        (choices
          ? '<form method="post">' +
            choices +
            (canAppend
              ? '<p><label><input type="checkbox" name="append" value="yes"> Also allow adding items to these lists</label></p>'
              : "") +
            '<p><button type="submit">Allow access</button></p></form>'
          : "<p>Create a list in Controlfreak before connecting.</p>") +
        (canManage
          ? '<form method="post"><p>Full access allows this connection to read and edit all current and future projects, chats, lists and items, including archived records. It can reorganize and archive workspace data.</p><p><button type="submit" name="access" value="workspace">Allow full workspace access</button></p></form>'
          : "") +
        '<p><a href="' +
        connectionsPath +
        '">Manage connections</a></p>',
      callback,
    );
  }
  const fields = new URLSearchParams(await request.text());
  const fullAccess = fields.get("access") === "workspace";
  if (fullAccess && !canManage)
    return plain("Full workspace access was not requested", 400);
  const listIds = fullAccess ? [] : [...new Set(fields.getAll("list"))];
  const grant = grantSchema.safeParse({
    id: crypto.randomUUID(),
    listIds,
    scopes: [
      "lists:read",
      ...(canAppend && (fullAccess || fields.get("append") === "yes")
        ? ["lists:append"]
        : []),
      ...(fullAccess ? ["workspace:manage"] : []),
    ],
  });
  if (
    !grant.success ||
    listIds.some((id) => !activeLists.some((list) => list.id === id))
  )
    return plain("Select 1 to 25 available lists", 400);
  await env.DB.prepare(
    "INSERT INTO mcp_connections(id,auth_version,client_name,created_at) SELECT ?,auth_version,?,? FROM auth_owner WHERE id=1 AND auth_version=?",
  )
    .bind(grant.data.id, clientName, Date.now(), authVersion)
    .run();
  if (!(await isActiveConnection(env.DB, grant.data.id)))
    return plain("Sign in again before granting access", 401);
  try {
    const result = await oauth.completeAuthorization({
      request: authorization,
      userId: "controlfreak-owner",
      metadata: {},
      scope: grant.data.scopes,
      props: grant.data,
    });
    return redirect(result.redirectTo);
  } catch (error) {
    await env.DB.prepare("DELETE FROM mcp_connections WHERE id=?")
      .bind(grant.data.id)
      .run();
    throw error;
  }
}

async function connections(request: Request, env: Env, origin: string) {
  if (!["GET", "POST"].includes(request.method))
    return plain("Method not allowed", 405);
  const authVersion = await signedInVersion(request, env);
  if (authVersion === null)
    return plain("Open Controlfreak and sign in first", 401);
  if (request.method === "POST") {
    if (!hasFormOrigin(request, origin)) return plain("Forbidden origin", 403);
    const id = listIdSchema.safeParse(
      new URLSearchParams(await request.text()).get("id"),
    );
    if (!id.success) return plain("Invalid connection", 400);
    await env.DB.prepare(
      "UPDATE mcp_connections SET revoked_at=? WHERE id=? AND auth_version=? AND revoked_at IS NULL",
    )
      .bind(Date.now(), id.data, authVersion)
      .run();
    return redirect(connectionsPath);
  }
  const rows = await env.DB.prepare(
    "SELECT id,client_name,created_at FROM mcp_connections WHERE auth_version=? AND revoked_at IS NULL ORDER BY created_at DESC",
  )
    .bind(authVersion)
    .all<{ id: string; client_name: string; created_at: number }>();
  const cards = rows.results
    .map(
      (row) =>
        '<form method="post"><p>' +
        escapeHtml(row.client_name) +
        " · " +
        new Date(row.created_at).toISOString() +
        ' <input type="hidden" name="id" value="' +
        escapeHtml(row.id) +
        '"><button type="submit">Revoke</button></p></form>',
    )
    .join("");
  return page(
    "Chat connections",
    (cards || "<p>No active connections.</p>") +
      '<p><a href="/todo">Back to Controlfreak</a></p>',
  );
}

async function toolResult<T extends Record<string, unknown>>(
  fn: () => Promise<T>,
) {
  try {
    const data = await fn();
    return {
      content: [{ type: "text" as const, text: JSON.stringify(data) }],
      structuredContent: data,
    };
  } catch (error) {
    const data = {
      code: error instanceof ActionError ? error.code : "INTERNAL_ERROR",
      ...(error instanceof ActionError && error.operationIndex !== undefined
        ? { operationIndex: error.operationIndex }
        : {}),
    };
    return {
      isError: true,
      content: [{ type: "text" as const, text: JSON.stringify(data) }],
    };
  }
}
const scopeMeta = (scope: (typeof mcpScopes)[number]) => ({
  securitySchemes: [{ type: "oauth2", scopes: [scope] }],
});

async function serveMcp(
  request: Request,
  env: Env,
  ctx: OAuthResourceContext<unknown>,
  origin: string,
  callback: URL,
) {
  const requestOrigin = request.headers.get("Origin");
  if (
    requestOrigin &&
    requestOrigin !== origin &&
    requestOrigin !== callback.origin
  )
    return plain("Forbidden origin", 403);
  const props = grantSchema.safeParse(ctx.props);
  if (!props.success || !(await isActiveConnection(env.DB, props.data.id)))
    return plain("Connection revoked or unavailable", 403);
  const grant = {
    ...props.data,
    scopes: props.data.scopes.filter((scope) => ctx.auth.scope.includes(scope)),
  };
  const server = new McpServer({ name: "Controlfreak", version: "0.1.0" });
  if (grant.scopes.includes("lists:read")) {
    server.registerTool(
      "list_targets",
      {
        description:
          "Find the Controlfreak lists approved for this connection.",
        inputSchema: z.strictObject({}),
        annotations: { readOnlyHint: true, openWorldHint: false },
        _meta: scopeMeta("lists:read"),
      },
      () =>
        toolResult(async () => ({ lists: await listTargets(env.DB, grant) })),
    );
    server.registerTool(
      "list_items",
      {
        description:
          "Read up to 25 visible items in one approved list. Use list_targets to find its ID.",
        inputSchema: z.strictObject({
          listId: listIdSchema,
          offset: z.number().int().min(0).default(0),
        }),
        annotations: { readOnlyHint: true, openWorldHint: false },
        _meta: scopeMeta("lists:read"),
      },
      ({ listId, offset }) =>
        toolResult(() => listItems(env.DB, grant, listId, offset)),
    );
  }
  if (grant.scopes.includes("lists:append")) {
    server.registerTool(
      "append_items",
      {
        description:
          "Add up to 25 selected items to one approved list. Use the same requestId and payload on a retry. Requires the user's requested additions.",
        inputSchema: appendSchema,
        annotations: {
          readOnlyHint: false,
          destructiveHint: false,
          idempotentHint: true,
          openWorldHint: false,
        },
        _meta: scopeMeta("lists:append"),
      },
      (input) => toolResult(() => appendItems(env.DB, grant, input)),
    );
  }
  if (grant.scopes.includes("workspace:manage")) {
    server.registerTool(
      "workspace_read",
      {
        description:
          "Read Controlfreak projects, attached lists, items or confirmed chat links, including archives. Use IDs and revisions from these records when editing. Follow nextOffset for additional pages.",
        inputSchema: workspaceReadSchema,
        annotations: { readOnlyHint: true, openWorldHint: false },
        _meta: scopeMeta("workspace:manage"),
      },
      (input) => toolResult(() => readWorkspaceRecords(env.DB, grant, input)),
    );
    server.registerTool(
      "workspace_apply",
      {
        description:
          "Save an explicitly requested Controlfreak change. Use version 1 and up to 25 ordered create, update, archive or restore operations. Supply stable IDs, the latest expectedRevision for existing records, and only changed fields on updates. Use real chat URLs the user has confirmed. Reuse the same requestId with the same payload on exact retries.",
        inputSchema: workspaceApplySchema,
        annotations: {
          readOnlyHint: false,
          destructiveHint: true,
          idempotentHint: true,
          openWorldHint: false,
        },
        _meta: scopeMeta("workspace:manage"),
      },
      (input) => toolResult(() => applyWorkspaceBatch(env.DB, grant, input)),
    );
  }
  const transport = new WebStandardStreamableHTTPServerTransport({
    enableJsonResponse: true,
  });
  await server.connect(transport);
  return transport.handleRequest(request);
}

export async function handleMcpRequest(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
) {
  const url = new URL(request.url);
  if (!endpoints.has(url.pathname) || env.MCP_ENABLED !== "1")
    return plain("Not found", 404);
  if (
    env.AUTH_MODE !== "passkey" ||
    !env.APP_ORIGIN ||
    !env.MCP_REDIRECT_URI ||
    !env.OAUTH_KV
  )
    return plain("Chat connections are not configured", 503);
  const { origin } = authSettings(request, env);
  const callback = URL.parse(env.MCP_REDIRECT_URI);
  if (
    !callback ||
    callback.protocol !== "https:" ||
    callback.username ||
    callback.password ||
    callback.hash ||
    callback.href !== env.MCP_REDIRECT_URI ||
    callback.origin === origin
  ) {
    return plain("Chat connections are not configured", 503);
  }
  if (request.body)
    request = new Request(request, { body: await readBoundedBody(request) });
  if (url.pathname === connectionsPath)
    return connections(request, env, origin);
  return new OAuthProvider<OAuthEnv>({
    apiRoute: resourcePath,
    apiHandler: {
      fetch: (req, bindings, context) =>
        serveMcp(
          req,
          bindings,
          context as OAuthResourceContext<unknown>,
          origin,
          callback,
        ),
    },
    defaultHandler: {
      fetch: (req, bindings) => consent(req, bindings, origin, callback),
    },
    authorizeEndpoint: authorizePath,
    tokenEndpoint: "/oauth/token",
    clientRegistrationEndpoint: "/oauth/register",
    clientIdMetadataDocumentEnabled: false,
    clientRegistrationTTL: 30 * 86400,
    accessTokenTTL: 600,
    refreshTokenTTL: 30 * 86400,
    scopesSupported: [...mcpScopes],
    requiredScopes: ["lists:read"],
    resourceMetadata: {
      resource: origin + resourcePath,
      authorization_servers: [origin],
    },
    clientRegistrationCallback({ clientMetadata }) {
      const redirects = clientMetadata.redirect_uris;
      if (
        !Array.isArray(redirects) ||
        redirects.length !== 1 ||
        redirects[0] !== callback.href
      )
        return {
          description: "The callback is outside the configured allowlist.",
        };
    },
    async tokenExchangeCallback({ props, env: bindings }) {
      const grant = grantSchema.safeParse(props);
      if (
        !grant.success ||
        !(await isActiveConnection(bindings.DB, grant.data.id))
      ) {
        throw new OAuthError("invalid_grant", {
          description: "Connection revoked or unavailable",
        });
      }
    },
  }).fetch(request, env, ctx);
}
