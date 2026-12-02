import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('authenticated MCP probe rejects unauthorized writes and verifies reversible synthetic state', async () => {
  const { createProbe } = await import('./server.mjs');
  const dir = mkdtempSync(join(tmpdir(), 'controlfreak-test-'));
  const stateFile = join(dir, 'state.json');
  const token = 'disposable-test-token-12345678901234567890';
  const server = createProbe({ token, stateFile });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}/mcp`;
  async function rpc(method, params = {}, auth = token) {
    return fetch(url, { method: 'POST', headers: {
      'content-type': 'application/json', authorization: `Bearer ${auth}`,
    }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
  }
  const args = { name: 'synthetic_write', arguments: { run_id: 'cf-m0-test-01', present: true } };
  try {
    assert.equal((await rpc('tools/call', args, 'wrong')).status, 401);
    assert.equal(existsSync(stateFile), false);
    assert.equal((await (await rpc('initialize', { protocolVersion: '2025-03-26' })).json()).result.protocolVersion, '2025-03-26');
    const list = await (await rpc('tools/list')).json();
    assert.deepEqual(list.result.tools.map(t => t.name), ['synthetic_write']);
    assert.equal(list.result.tools[0].annotations.readOnlyHint, false);
    const invalid = await (await rpc('tools/call', { ...args, arguments: { ...args.arguments, title: 'personal data' } })).json();
    assert.equal(invalid.error.code, -32602);
    assert.equal(existsSync(stateFile), false);
    for (const run_id of [['cf-m0-test-01'], { toString: null, valueOf: null }]) {
      const malformed = await (await rpc('tools/call', { ...args, arguments: { run_id, present: true } })).json();
      assert.equal(malformed.error?.code, -32602);
      assert.equal(existsSync(stateFile), false);
    }
    const write = (await (await rpc('tools/call', args)).json()).result.structuredContent;
    assert.equal(write.present, true);
    assert.equal(write.scope, 'probe:write');
    const state = JSON.parse(readFileSync(stateFile, 'utf8'));
    assert.equal(state.marker.run_id, args.arguments.run_id);
    assert.equal(state.marker.receipt_id, write.receipt_id);
    assert.equal(JSON.stringify(state).includes(token), false);
    const retry = (await (await rpc('tools/call', args)).json()).result.structuredContent;
    assert.deepEqual(retry, write);
    const conflict = await (await rpc('tools/call', { ...args, arguments: { run_id: 'cf-m0-other', present: true } })).json();
    assert.equal(conflict.result.isError, true);
    const cleanup = (await (await rpc('tools/call', { ...args, arguments: { ...args.arguments, present: false } })).json()).result.structuredContent;
    assert.equal(cleanup.present, false);
    assert.equal(JSON.parse(readFileSync(stateFile, 'utf8')).marker, null);
    assert.equal((await fetch(url)).status, 401);
    assert.equal((await fetch(url, { headers: { authorization: `Bearer ${token}` } })).status, 405);
  } finally {
    await new Promise(resolve => server.close(resolve));
    rmSync(dir, { recursive: true, force: true });
  }
});

test('expired probe denies authenticated calls without writing', async () => {
  const { createProbe } = await import('./server.mjs');
  const dir = mkdtempSync(join(tmpdir(), 'controlfreak-expiry-'));
  const stateFile = join(dir, 'state.json');
  const token = 'disposable-test-token-12345678901234567890';
  const server = createProbe({ token, stateFile, ttlMs: -1 });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const result = await fetch(`http://127.0.0.1:${server.address().port}/mcp`, {
      method: 'POST', headers: { authorization: `Bearer ${token}` }, body: '{}',
    });
    assert.equal(result.status, 403);
    assert.equal(existsSync(stateFile), false);
  } finally {
    await new Promise(resolve => server.close(resolve));
    rmSync(dir, { recursive: true, force: true });
  }
});
