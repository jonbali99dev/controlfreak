// Disposable Milestone 0 fixture. No app data, OAuth, inference, or production routes.
import { createServer } from 'node:http';
import { timingSafeEqual, randomUUID } from 'node:crypto';
import { writeFileSync, renameSync, existsSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { pathToFileURL } from 'node:url';

const tool = {
  name: 'synthetic_write',
  description: 'Set or remove one disposable Controlfreak compatibility marker. Contains no real task data.',
  inputSchema: { type: 'object', additionalProperties: false, required: ['run_id', 'present'], properties: {
    run_id: { type: 'string', pattern: '^cf-m0-[a-zA-Z0-9-]{1,64}$' },
    present: { type: 'boolean', description: 'true writes the marker; false removes it.' },
  } },
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
};

export function createProbe({ token, stateFile, ttlMs = 30 * 60 * 1000 }) {
  if (typeof token !== 'string' || token.length < 32) throw new Error('Set a fresh token of at least 32 characters');
  if (!isAbsolute(stateFile) || existsSync(stateFile)) throw new Error('Use a new absolute state file outside the repository');
  const expiresAt = Date.now() + ttlMs;
  let marker = null;
  let lastRemoval = null;
  const expected = Buffer.from(`Bearer ${token}`);
  return createServer(async (req, res) => {
    function send(status, body) {
      res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      res.end(body === undefined ? undefined : JSON.stringify(body));
    }
    const supplied = Buffer.from(req.headers.authorization || '');
    if (supplied.length !== expected.length || !timingSafeEqual(expected, supplied)) {
      res.setHeader('WWW-Authenticate', 'Bearer realm="controlfreak-disposable-probe"');
      return send(401, { error: 'unauthorized' });
    }
    if (Date.now() >= expiresAt) return send(403, { error: 'probe_expired' });
    if (req.url !== '/mcp') return send(404, { error: 'not_found' });
    if (req.method !== 'POST') return send(405, { error: 'method_not_allowed' });
    let rpc;
    try {
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 16384) return send(413, { error: 'body_too_large' });
        chunks.push(chunk);
      }
      rpc = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch { return send(400, { error: 'invalid_json' }); }
    if (!rpc || rpc.jsonrpc !== '2.0' || typeof rpc.method !== 'string') return send(400, { error: 'invalid_request' });
    const reply = result => send(200, { jsonrpc: '2.0', id: rpc.id, result });
    const error = (code, message) => send(200, { jsonrpc: '2.0', id: rpc.id ?? null, error: { code, message } });
    if (!Object.hasOwn(rpc, 'id')) return send(202);
    if (rpc.method === 'initialize') {
      const supported = ['2024-11-05', '2025-03-26', '2025-06-18', '2025-11-25'];
      const requested = rpc.params?.protocolVersion;
      return reply({ protocolVersion: supported.includes(requested) ? requested : '2025-03-26',
        capabilities: { tools: {} }, serverInfo: { name: 'controlfreak-disposable-probe', version: '0.0.1' } });
    }
    if (rpc.method === 'ping') return reply({});
    if (rpc.method === 'tools/list') return reply({ tools: [tool] });
    if (rpc.method !== 'tools/call') return error(-32601, 'Method not found');
    const args = rpc.params?.arguments;
    if (rpc.params?.name !== tool.name || !args || typeof args !== 'object' || Array.isArray(args)
      || Object.keys(args).length !== 2 || typeof args.run_id !== 'string' || !/^cf-m0-[a-zA-Z0-9-]{1,64}$/.test(args.run_id)
      || typeof args.present !== 'boolean') return error(-32602, 'Expected only run_id (cf-m0-...) and present (boolean)');
    if (marker && marker.run_id !== args.run_id) return reply({ isError: true,
      content: [{ type: 'text', text: 'Different run already present; remove it with its original run_id.' }] });
    let receipt;
    if (args.present && marker) receipt = marker;
    else if (!args.present && !marker && lastRemoval?.run_id === args.run_id) receipt = lastRemoval;
    else {
      receipt = { receipt_id: randomUUID(), run_id: args.run_id, present: args.present,
        scope: 'probe:write', observed_at: new Date().toISOString() };
      const nextMarker = args.present ? receipt : null;
      try {
        writeFileSync(`${stateFile}.tmp`, JSON.stringify({ marker: nextMarker, last_receipt: receipt }, null, 2) + '\n', { mode: 0o600 });
        renameSync(`${stateFile}.tmp`, stateFile);
      } catch { return error(-32603, 'State persistence failed'); }
      marker = nextMarker;
      lastRemoval = args.present ? null : receipt;
    }
    return reply({ content: [{ type: 'text', text: JSON.stringify(receipt) }], structuredContent: receipt });
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PROBE_PORT || 3100);
  const server = createProbe({ token: process.env.PROBE_TOKEN, stateFile: process.env.PROBE_STATE_FILE });
  server.listen(port, '127.0.0.1', () => {
    console.log(`Disposable MCP probe listening on 127.0.0.1:${port}/mcp; authorization expires in 30 minutes.`);
    console.log(`State file for independent inspection: ${JSON.stringify(process.env.PROBE_STATE_FILE)}`);
  });
}
