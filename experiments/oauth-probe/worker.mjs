import { timingSafeEqual } from 'node:crypto';
import OAuthProvider, { AuthorizationError } from '@cloudflare/workers-oauth-provider';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { z } from 'zod';

const scopes = ['probe:read', 'probe:write'];
const runId = z.string().regex(/^cf-m0-[a-zA-Z0-9-]{1,64}$/);
const encoder = new TextEncoder();
const page = `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Controlfreak OAuth probe</title>
<h1>Allow Controlfreak probe access</h1>
<p>This temporary connection can use synthetic test markers.</p>
<form method="post" autocomplete="off">
<p><label>Probe owner code <input type="password" name="owner_code" required maxlength="64"></label></p>
<fieldset><legend>Access</legend>
<label><input type="radio" name="access" value="read" checked> Read only</label>
<label><input type="radio" name="access" value="read-write"> Read and write</label>
</fieldset>
<p><button type="submit">Authorize probe</button></p>
</form></html>`;

function reply(text, status, extraHeaders = {}) {
  return new Response(text, { status, headers: { 'cache-control': 'no-store', ...extraHeaders } });
}

function normalizeOwnerCode(value) {
  const code = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return /^[a-f0-9]{64}$/.test(code) ? code : null;
}

function ownerCodeUnavailable() {
  return reply('Probe owner code is missing or malformed in Cloudflare.', 503);
}

async function authorize(request, env) {
  if (new URL(request.url).pathname !== '/authorize') return reply('Not found', 404);
  const ownerCode = normalizeOwnerCode(env.PROBE_OWNER_CODE);
  if (!ownerCode) return ownerCodeUnavailable();
  if (!['GET', 'POST'].includes(request.method)) return reply('Method not allowed', 405);
  if (request.method === 'POST' && request.headers.get('origin') !== env.PROBE_ORIGIN) {
    return reply('Forbidden origin', 403);
  }
  let authorization;
  try {
    authorization = await env.OAUTH_PROVIDER.parseAuthRequest(request);
  } catch (error) {
    if (error instanceof AuthorizationError) return reply('Invalid authorization request', 400);
    throw error;
  }
  if (
    authorization.redirectUri !== env.PROBE_REDIRECT_URI ||
    authorization.codeChallengeMethod !== 'S256' ||
    authorization.resource !== env.PROBE_ORIGIN + '/mcp'
  ) return reply('Invalid authorization request', 400);

  if (request.method === 'GET') {
    const callback = new URL(authorization.redirectUri);
    const callbackPath = callback.origin + callback.pathname.replaceAll(';', '%3B');
    return reply(page, 200, {
      'content-type': 'text/html; charset=utf-8',
      'content-security-policy': "default-src 'none'; form-action 'self' " + callbackPath + "; base-uri 'none'; frame-ancestors 'none'",
      // Chromium sends an opaque POST Origin with no-referrer on the form page.
      'referrer-policy': 'same-origin',
    });
  }
  if (!request.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded')) {
    return reply('Unsupported form', 415);
  }
  const fields = new URLSearchParams(await request.text());
  const submitted = normalizeOwnerCode(fields.get('owner_code'));
  const access = fields.get('access');
  if (!submitted ||
      !timingSafeEqual(encoder.encode(submitted), encoder.encode(ownerCode)) ||
      !['read', 'read-write'].includes(access)) return reply('Forbidden', 403);

  const granted = scopes.filter((scope) => authorization.scope.includes(scope) &&
    (scope === 'probe:read' || access === 'read-write'));
  if (!granted.includes('probe:read')) return reply('Probe read scope must be requested', 400);
  const { redirectTo } = await env.OAUTH_PROVIDER.completeAuthorization({
    request: authorization,
    userId: 'probe-owner',
    metadata: {},
    scope: granted,
    props: { probe: true },
  });
  return reply(null, 303, { location: redirectTo, 'referrer-policy': 'no-referrer' });
}

const toolResult = (record) => ({
  content: [{ type: 'text', text: JSON.stringify(record) }],
  structuredContent: record,
});

async function mcp(request, env, ctx) {
  if (!normalizeOwnerCode(env.PROBE_OWNER_CODE)) return ownerCodeUnavailable();
  const requestOrigin = request.headers.get('origin');
  if (requestOrigin && requestOrigin !== env.PROBE_ORIGIN &&
      requestOrigin !== new URL(env.PROBE_REDIRECT_URI).origin) return reply('Forbidden origin', 403);
  const granted = ctx.auth.scope;
  const server = new McpServer({ name: 'Controlfreak OAuth Probe', version: '0.1.0' });
  if (granted.includes('probe:read')) {
    server.registerTool('synthetic_read', {
      description: 'Read the presence and receipt of one disposable marker.',
      inputSchema: z.strictObject({ run_id: runId }),
      annotations: { readOnlyHint: true, openWorldHint: false },
      _meta: { securitySchemes: [{ type: 'oauth2', scopes: ['probe:read'] }] },
    }, async ({ run_id }) => toolResult(
      await env.PROBE_MARKERS.get(run_id, 'json') ?? { run_id, present: false }
    ));
  }
  if (granted.includes('probe:write')) {
    server.registerTool('synthetic_write', {
      description: 'Set or clear one disposable marker. Only synthetic test data.',
      inputSchema: z.strictObject({ run_id: runId, present: z.boolean() }),
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
      _meta: { securitySchemes: [{ type: 'oauth2', scopes: ['probe:write'] }] },
    }, async ({ run_id, present }) => {
      if (!present) {
        await env.PROBE_MARKERS.delete(run_id);
        return toolResult({ run_id, present: false });
      }
      const current = await env.PROBE_MARKERS.get(run_id, 'json');
      if (current) return toolResult(current);
      const record = { run_id, present, receipt_id: crypto.randomUUID() };
      await env.PROBE_MARKERS.put(run_id, JSON.stringify(record), { expirationTtl: 3600 });
      return toolResult(record);
    });
  }
  const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true });
  await server.connect(transport);
  return transport.handleRequest(request);
}

export default {
  async fetch(request, env, ctx) {
    const expiresAt = Date.parse(env.PROBE_EXPIRES_AT);
    if (!/^https:\/\/[^/]+$/.test(env.PROBE_ORIGIN ?? '') ||
        !/^https:\/\/[^/]+\/.+$/.test(env.PROBE_REDIRECT_URI ?? '') ||
        !Number.isFinite(expiresAt)) {
      return reply('Probe host, callback, or expiry is misconfigured.', 503);
    }
    const remaining = expiresAt - Date.now();
    if (remaining <= 0) return reply('Probe test window has expired.', 503);
    if (remaining > 3600000) return reply('Probe expiry must be within the next hour.', 503);
    const url = new URL(request.url);
    if (url.origin !== env.PROBE_ORIGIN) return reply('Unknown probe host', 421);
    if (url.pathname.startsWith('/mcp') && url.pathname !== '/mcp') return reply('Not found', 404);
    if (request.body) {
      const chunks = [];
      let size = 0;
      for await (const chunk of request.body) {
        size += chunk.byteLength;
        if (size > 16384) return reply('Request body too large', 413);
        chunks.push(chunk);
      }
      request = new Request(request, { body: new Blob(chunks) });
    }
    if (url.pathname === '/oauth/register' && request.method !== 'POST') {
      return reply('Method not allowed', 405);
    }
    return new OAuthProvider({
      apiRoute: '/mcp',
      apiHandler: { fetch: mcp },
      defaultHandler: { fetch: authorize },
      authorizeEndpoint: '/authorize',
      tokenEndpoint: '/oauth/token',
      clientRegistrationEndpoint: '/oauth/register',
      clientIdMetadataDocumentEnabled: false,
      clientRegistrationTTL: 3600,
      accessTokenTTL: 600,
      refreshTokenTTL: 0,
      scopesSupported: scopes,
      requiredScopes: scopes,
      resourceMetadata: { resource: env.PROBE_ORIGIN + '/mcp', authorization_servers: [env.PROBE_ORIGIN] },
      clientRegistrationCallback({ clientMetadata }) {
        const redirects = clientMetadata.redirect_uris;
        if (!Array.isArray(redirects) || redirects.length !== 1 || redirects[0] !== env.PROBE_REDIRECT_URI) {
          return { description: 'The probe accepts only the configured client callback.' };
        }
      },
    }).fetch(request, env, ctx);
  },
};
