// 묶어서 저장하기 시험 — 한 건씩 쌓인 옛 기록 뒤에 묶음이 이어져도 번호·순서·건수가 그대로인지, 쓰는 행 수가 줄었는지.
// 로컬 가상 서버(Miniflare)에서만 돌고, 실제 사이트로는 아무것도 보내지 않는다.
// miniflare 가 필요하다: NODE_PATH=<miniflare 가 든 node_modules> node tools/test-lots.mjs [바꾸기 전 worker 파일]
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const { Miniflare, convertV4MiniflareOptions = (o) => o } = createRequire(import.meta.url)('miniflare');
const KEY = 'local-test-key-000000000000', base = 'https://modumoai.com';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const dir = mkdtempSync(join(tmpdir(), 'mm-lots-'));
const open = (file, now) => new Miniflare(convertV4MiniflareOptions({ resourcePersistencePath: dir, workers: [{ name: 'local', modules: true, script: readFileSync(file, 'utf8').replace(/POPULAR_COUNT_MS = [^;]+/, (s) => (now ? 'POPULAR_COUNT_MS = 0' : s)), compatibilityDate: '2025-12-01', bindings: { ADMIN_PASSWORD: KEY },
  durableObjects: { LOG_STORE: { className: 'LogStore', useSQLite: true } }, serviceBindings: { ASSETS: () => new Response('missing', { status: 404 }) } }] }));
const api = (mf) => ({
  send: (b, ip = '203.0.113.5') => mf.dispatchFetch(`${base}/api/log`, { method: 'POST', headers: { Origin: base, 'User-Agent': UA, 'Content-Type': 'text/plain', 'CF-Connecting-IP': ip }, body: JSON.stringify({ b }), cf: { country: 'KR', region: 'Seoul' } }),
  pull: async (after = 0, limit = 5000) => { const r = await mf.dispatchFetch(`${base}/api/pull?after=${after}&limit=${limit}`, { headers: { Authorization: `Bearer ${KEY}` } }); assert.equal(r.status, 200); return r.json(); },
  popular: async () => (await (await mf.dispatchFetch(`${base}/api/popular`)).json()).ids,
});
const e = (s, n = 'page_view', p = '/', d = {}) => ({ n, p, r: '', s, d: { lang: 'ko-KR', ...d } });
let had = 0;
const before = process.argv[2];
if (before) {
  const mf = open(before);
  try {
    const a = api(mf);
    for (let i = 0; i < 5; i += 1) await a.send([e('old00' + i, 'page_view', '/deal/7/'), e('old00' + i, 'page_leave')], `203.0.113.${i + 1}`);
    had = (await a.pull()).rows.length;
    assert.equal(had, 10);
  } finally { await mf.dispose(); }
}
let mf = open('worker/index.js');
try {
  let a = api(mf);
  assert.equal((await a.pull()).rows.length, had); console.log(`1 옛 기록 ${had}건 그대로`);
  for (let i = 0; i < 6; i += 1) await a.send([e('new00' + i, 'page_view', '/deal/9/'), e('new00' + i, 'page_leave', '/deal/9/', { seen: '1,2,3' }), e('new00' + i, 'page_return')], `203.0.113.${i + 1}`);
  let { rows, next, more } = await a.pull();
  assert.equal(rows.length, had + 18); assert.equal(more, false);
  assert.deepEqual(rows.map((r) => r.id), rows.map((_, i) => i + 1)); assert.equal(next, rows.length); console.log('2 번호가 빠짐없이 이어짐');
  assert.ok(rows.every((r) => r.ts && r.ip && r.dv === 'desktop' && r.s && r.p.startsWith('/')));
  assert.equal(rows[had].d._area, 'KR Seoul'); assert.equal(rows[had + 1].d.seen, '1,2,3'); console.log('3 항목이 옛 모양 그대로 내려옴');
  const got = []; let at = 0;
  for (let i = 0; i < 100; i += 1) { const o = await a.pull(at, 4); got.push(...o.rows.map((r) => r.id)); at = o.next; if (!o.more) break; }
  assert.deepEqual(got, rows.map((r) => r.id)); console.log('4 조금씩 나눠 받아도 겹치거나 빠지지 않음');
  assert.deepEqual(await a.popular(), before ? [7, 9] : [9]); console.log('5 많이 본 이벤트: 옛 기록과 묶음을 합쳐 셈');
  await mf.dispose(); mf = open('worker/index.js'); a = api(mf); // 잠들었다 깬 것처럼
  await a.send([e('wake000')]);
  const last = await a.pull(at); assert.deepEqual(last.rows.map((r) => r.id), [at + 1]); console.log('6 다시 깨도 번호가 이어짐');
  await Promise.all(Array.from({ length: 30 }, (_, i) => a.send([e('many' + (10 + i)), e('many' + (10 + i), 'page_leave')], '203.0.113.99')));
  const all = (await a.pull()).rows.map((r) => r.id); assert.equal(new Set(all).size, all.length); assert.equal(all.length, had + 18 + 1 + 60); console.log('7 한꺼번에 와도 다 남음');
  // 12번: 넷이 보고 넷 다 원문까지 감 · 9번: 여섯이 보고 아무도 안 감 · 13번: 보지 않고 누르기만 함
  for (let i = 0; i < 4; i += 1) await a.send([e('went00' + i, 'page_view', '/deal/12/'), e('went00' + i, 'outbound_click', '/deal/12/', { item_id: 12 }), e('went00' + i, 'outbound_click', '/deal/13/', { item_id: '13' })], `203.0.113.${i + 1}`);
  await mf.dispose(); mf = open('worker/index.js', true); a = api(mf);
  assert.deepEqual(await a.popular(), before ? [12, 7, 9] : [12, 9]); console.log('8 원문까지 간 비율이 높은 것이 앞에 옴');
} finally { await mf.dispose(); }
console.log('ALL OK');
