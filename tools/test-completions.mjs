// Run against a disposable local Cloudflare runtime, never the live site.
// miniflare 가 필요하다. 프로젝트에 설치돼 있지 않으면 위치를 알려 준다: NODE_PATH=<miniflare 가 든 node_modules> node tools/test-completions.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
const { Miniflare, convertV4MiniflareOptions = opts => opts } = createRequire(import.meta.url)('miniflare');
const key = randomUUID();
const mf = new Miniflare(convertV4MiniflareOptions({ workers: [{
  name: 'local',
  modules: true, scriptPath: 'worker/index.js', compatibilityDate: '2025-12-01',
  bindings: { ADMIN_PASSWORD: key },
  durableObjects: { LOG_STORE: { className: 'LogStore', useSQLite: true } },
  serviceBindings: { ASSETS: () => new Response('missing', { status: 404 }) },
}] }));
try {
  const base = 'https://modumoai.com/api/';
  const headers = { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' };
  const send = data => mf.dispatchFetch(base + 'completions', { method: 'POST', headers, body: JSON.stringify(data) });
  const get = async () => {
    const res = await mf.dispatchFetch(base + 'pull?after=9007199254740991&limit=1', { headers });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    return res.json();
  };
  assert.deepEqual((await get()).completed_ids, []);
  assert.equal((await send({ ids: [3, 2, 2] })).status, 200);
  assert.equal((await send({ ids: [2, 3] })).status, 200);
  assert.equal((await send({ ids: [7], other: true })).status, 400);
  assert.equal((await send({ ids: [6, 0] })).status, 400);
  const result = await get();
  assert.deepEqual(result.rows, []);
  assert.deepEqual(result.completed_ids, [2, 3]);
  assert.equal(result.more, false);
  console.log('OK: empty traffic page, idempotent merge, validation, sorted IDs');
} finally {
  await mf.dispose();
}
