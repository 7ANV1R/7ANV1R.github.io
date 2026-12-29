// Usage: node test.mjs http://localhost:8787   or   node test.mjs https://tanvir.wiki
import assert from 'node:assert/strict';

const base = process.argv[2] ?? 'http://localhost:8787';
const json = { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' };
const post = (body, headers = {}) =>
  fetch(`${base}/mcp`, { method: 'POST', headers: { ...json, ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
const rpc = async (method, params = {}) => {
  const text = await (await post({ jsonrpc: '2.0', id: 1, method, params })).text();
  return JSON.parse(text.match(/^data: (.*)$/m)?.[1] ?? text);
};

const checks = {
  'initialize works': async () => {
    const r = await rpc('initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
    assert.equal(r.result.serverInfo.name, 'tanvir.wiki');
  },
  'only the two read-only tools exist': async () => {
    const { tools } = (await rpc('tools/list')).result;
    assert.deepEqual(tools.map((t) => t.name), ['get-profile', 'get-projects']);
    assert(tools.every((t) => t.annotations.readOnlyHint));
  },
  'tools return real data and ignore input': async () => {
    const profile = await rpc('tools/call', { name: 'get-profile', arguments: { path: 'https://example.com' } });
    assert.match(profile.result.content[0].text, /^# Tanvir Ibn Mizan/);
    const projects = await rpc('tools/call', { name: 'get-projects', arguments: {} });
    assert(JSON.parse(projects.result.content[0].text).length > 0);
  },
  'unknown tool is an error': async () => {
    const r = await rpc('tools/call', { name: 'nope', arguments: {} });
    assert(r.error || r.result.isError);
  },
  'other websites are blocked': async () => assert.equal((await post({}, { Origin: 'https://evil.example' })).status, 403),
  'large body is blocked': async () => assert.equal((await post('x'.repeat(20_000))).status, 413),
  'broken JSON is a 400': async () => assert.equal((await post('{')).status, 400),
  'only POST on /mcp': async () => {
    for (const method of ['GET', 'PUT', 'DELETE']) assert.equal((await fetch(`${base}/mcp`, { method })).status, 405, method);
  },
  'other paths are 404': async () => assert.equal((await fetch(`${base}/mcp/other`)).status, 404),
  'server card': async () => {
    const res = await fetch(`${base}/mcp/server-card`);
    assert.equal(res.headers.get('content-type'), 'application/mcp-server-card+json');
    assert.equal(res.headers.get('access-control-allow-origin'), '*');
    const card = await res.json();
    assert(card.description.length <= 100);
    assert.match(card.name, /^[a-zA-Z0-9.-]+\/[a-zA-Z0-9._-]+$/);
    assert.equal(card.remotes[0].url, 'https://tanvir.wiki/mcp');
  },
  'search finds the right line first': async () => {
    const res = await fetch(`${base}/.well-known/search?q=${encodeURIComponent('which projects use Swift?')}`);
    assert.equal(res.headers.get('content-type'), 'text/markdown; charset=utf-8');
    const body = await res.text();
    assert.match(body, /^# Search results\n\n- \*\*Projects:\*\* \[Flaran\]/);
  },
  'search handles no match without echoing the query': async () => {
    const body = await (await fetch(`${base}/.well-known/search?q=zzqx%3Cscript%3E`)).text();
    assert.match(body, /No matches/);
    assert(!body.includes('zzqx'));
  },
  'search rejects bad requests': async () => {
    const url = `${base}/.well-known/search`;
    assert.equal((await fetch(url)).status, 400);
    assert.equal((await fetch(`${url}?q=${'x'.repeat(201)}`)).status, 400);
    assert.equal((await fetch(`${url}?q=a`, { method: 'POST' })).status, 405);
    assert.equal((await fetch(`${url}ing?q=a`)).status, 404);
  },
  'safety headers': async () => {
    const res = await post({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('access-control-allow-origin'), null);
  },
};

let failed = 0;
await Promise.all(Object.entries(checks).map(async ([name, run]) => {
  try { await run(); console.log('PASS', name); }
  catch (e) { failed++; console.log('FAIL', name, '-', e.message.split('\n')[0]); }
}));
process.exit(failed ? 1 : 0);
