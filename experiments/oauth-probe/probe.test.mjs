import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createHash, randomBytes } from 'node:crypto';
import { build } from 'esbuild';
import { Miniflare } from 'miniflare';

const origin = 'https://probe.example.test';
const resource = origin + '/mcp';
const redirect = 'https://client.example.test/callback';
const ownerCode = randomBytes(32).toString('hex');
let mf;
let workerOptions;

before(async () => {
  const result = await build({
    entryPoints: ['worker.mjs'], bundle: true, format: 'esm', write: false,
    platform: 'browser', conditions: ['workerd'], external: ['cloudflare:*', 'node:*'],
  });
  workerOptions = {
    modules: true, script: result.outputFiles[0].text,
    compatibilityDate: '2026-07-30', compatibilityFlags: ['nodejs_compat'],
    kvNamespaces: ['OAUTH_KV', 'PROBE_MARKERS'],
    bindings: { PROBE_ORIGIN: origin, PROBE_REDIRECT_URI: redirect,
      PROBE_OWNER_CODE: ' ' + ownerCode.toUpperCase() + '\n', PROBE_EXPIRES_AT: new Date(Date.now() + 1800000).toISOString() },
  };
  mf = new Miniflare(workerOptions);
});
after(async () => mf?.dispose());

const request = (path, init) => mf.dispatchFetch(origin + path, { ...init, redirect: 'manual' });
const postForm = (body, originHeader = origin) => ({
  method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', origin: originHeader },
  body: new URLSearchParams(body),
});
const postJson = (body, token) => ({
  method: 'POST', headers: { 'content-type': 'application/json',
    accept: 'application/json, text/event-stream', ...(token ? { authorization: 'Bearer ' + token } : {}) },
  body: JSON.stringify(body),
});
const rpc = (method, params = {}) => ({ jsonrpc: '2.0', id: 1, method, params });
const call = async (token, name, args = {}) => {
  const response = await request('/mcp', postJson(rpc('tools/call', { name, arguments: args }), token));
  assert.equal(response.status, 200, await response.clone().text());
  return (await response.json()).result;
};

async function register(redirectUri = redirect) {
  return request('/oauth/register', postJson({ client_name: 'Disposable ChatGPT test',
    redirect_uris: [redirectUri], grant_types: ['authorization_code'],
    response_types: ['code'], token_endpoint_auth_method: 'none' }));
}

async function authorize({ write, tryWrongCode = false }) {
  const registration = await register();
  assert.equal(registration.status, 201, await registration.clone().text());
  const { client_id } = await registration.json();
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const query = new URLSearchParams({ client_id, response_type: 'code', redirect_uri: redirect,
    code_challenge: challenge, code_challenge_method: 'S256', resource,
    scope: 'probe:read probe:write', state: 'fixture-state' });
  const path = '/authorize?' + query;
  const consentPage = await request(path);
  assert.equal(consentPage.status, 200);
  assert.equal(consentPage.headers.get('referrer-policy'), 'same-origin');
  assert.equal(consentPage.headers.get('content-security-policy'),
    "default-src 'none'; form-action 'self' " + redirect + "; base-uri 'none'; frame-ancestors 'none'");
  const fields = { owner_code: ownerCode, access: write ? 'read-write' : 'read' };
  const rejected = await request(path, postForm(fields, 'https://other.example.test'));
  assert.equal(rejected.status, 403);
  if (tryWrongCode) {
    const wrong = await request(path, postForm({ ...fields, owner_code: 'wrong' }));
    assert.equal(wrong.status, 403);
  }
  const consent = await request(path, postForm(fields));
  assert.equal(consent.status, 303, await consent.clone().text());
  const callback = new URL(consent.headers.get('location'));
  assert.equal(callback.origin + callback.pathname, redirect);
  assert.equal(callback.searchParams.get('state'), 'fixture-state');
  assert.equal(callback.searchParams.get('iss'), origin);
  const tokenRequest = { client_id, grant_type: 'authorization_code', redirect_uri: redirect,
    code: callback.searchParams.get('code'), code_verifier: verifier, resource };
  const wrongVerifier = await request('/oauth/token', postForm({ ...tokenRequest, code_verifier: 'x'.repeat(43) }));
  assert.equal(wrongVerifier.status, 400);
  const token = await request('/oauth/token', postForm(tokenRequest));
  assert.equal(token.status, 200, await token.clone().text());
  const { access_token } = await token.json();
  assert.ok(access_token);
  return { accessToken: access_token, tokenRequest };
}

test('publishes OAuth discovery and keeps unauthenticated MCP requests out', async () => {
  const unauthorized = await request('/mcp', postJson(rpc('tools/list')));
  assert.equal(unauthorized.status, 401);
  const match = unauthorized.headers.get('www-authenticate').match(/resource_metadata="([^"]+)"/);
  assert.ok(match);
  const metadata = await (await mf.dispatchFetch(match[1])).json();
  assert.equal(metadata.resource, resource);
  assert.deepEqual(metadata.authorization_servers, [origin]);
  const serverMetadata = await (await request('/.well-known/oauth-authorization-server')).json();
  assert.equal(serverMetadata.authorization_endpoint, origin + '/authorize');
  assert.ok(serverMetadata.code_challenge_methods_supported.includes('S256'));
  assert.equal((await register('https://unapproved.example.test/callback')).status, 400);
  assert.equal((await request('/oauth/register')).status, 405);
});

test('issues a read-only grant and denies write calls', async () => {
  const { accessToken: token } = await authorize({ write: false, tryWrongCode: true });
  const listed = await request('/mcp', postJson(rpc('tools/list'), token));
  assert.deepEqual((await listed.json()).result.tools.map(({ name }) => name), ['synthetic_read']);
  const read = await call(token, 'synthetic_read', { run_id: 'cf-m0-read' });
  assert.deepEqual(read.structuredContent, { run_id: 'cf-m0-read', present: false });
  const denied = await call(token, 'synthetic_write', { run_id: 'cf-m0-read', present: true });
  assert.equal(denied.isError, true);
});

test('writes and clears a synthetic marker with an explicitly approved write grant', async () => {
  const { accessToken: token, tokenRequest } = await authorize({ write: true });
  const data = { run_id: 'cf-m0-work', present: true };
  const write = await call(token, 'synthetic_write', data);
  assert.equal(write.structuredContent.present, true);
  assert.ok(write.structuredContent.receipt_id);
  const read = await call(token, 'synthetic_read', { run_id: data.run_id });
  assert.deepEqual(read.structuredContent, write.structuredContent);
  const kv = await mf.getKVNamespace('PROBE_MARKERS');
  assert.deepEqual(await kv.get(data.run_id, 'json'), write.structuredContent);
  const clear = await call(token, 'synthetic_write', { ...data, present: false });
  assert.equal(clear.structuredContent.present, false);
  assert.equal(await kv.get(data.run_id), null);
  assert.equal((await request('/oauth/token', postForm(tokenRequest))).status, 400);
});

test('rejects oversized MCP and OAuth request bodies', async () => {
  for (const path of ['/mcp', '/authorize', '/oauth/register', '/oauth/token']) {
    const response = await request(path, { method: 'POST', body: 'x'.repeat(16385) });
    assert.equal(response.status, 413, path);
  }
});

test('advertises discovery with a malformed owner code while blocking consent', async () => {
  const fixture = new Miniflare({
    ...workerOptions,
    bindings: { ...workerOptions.bindings, PROBE_OWNER_CODE: 'invalid' },
  });
  try {
    const auth = await fixture.dispatchFetch(origin + '/.well-known/oauth-authorization-server');
    assert.equal(auth.status, 200);
    const protectedResource = await fixture.dispatchFetch(origin + '/.well-known/oauth-protected-resource/mcp');
    assert.equal(protectedResource.status, 200);
    const challenge = await fixture.dispatchFetch(origin + '/mcp');
    assert.equal(challenge.status, 401);
    assert.match(challenge.headers.get('www-authenticate'), /resource_metadata/);
    const consent = await fixture.dispatchFetch(origin + '/authorize');
    assert.equal(consent.status, 503);
    assert.match(await consent.text(), /owner code/i);
  } finally {
    await fixture.dispose();
  }
});
