// 완료 맞추기(내 PC·폰·데이터 DB 의 완료 번호 합치기, /api/done) 시험. 로컬 가상 서버(Miniflare)에서만 돌고, 실제 사이트로는 아무것도 보내지 않는다.
// miniflare 가 필요하다: NODE_PATH=<miniflare 가 든 node_modules> node tools/test-sync.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { Miniflare, convertV4MiniflareOptions = (o) => o } = createRequire(import.meta.url)('miniflare');
const KEY = 'local-test-key-000000000000', MARK = 'owner-mark-for-local-test-0001';
const make = (bindings) => new Miniflare(convertV4MiniflareOptions({ workers: [{ name: 'local', modules: true, scriptPath: 'worker/index.js', compatibilityDate: '2025-12-01', bindings,
  durableObjects: { LOG_STORE: { className: 'LogStore', useSQLite: true } }, serviceBindings: { ASSETS: () => new Response('missing', { status: 404 }) } }] }));
const base = 'https://modumoai.com';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const api = (mf) => ({
  raw: (body, { mark = MARK, ip = '1.1.1.1', method = 'POST' } = {}) => mf.dispatchFetch(base + '/api/done', { method, headers: { ...(mark && { Authorization: 'Bearer ' + mark }), 'CF-Connecting-IP': ip }, ...(method === 'POST' && { body: typeof body === 'string' ? body : JSON.stringify(body) }) }),
  async done(add, remove) { const r = await this.raw({ add, remove }); assert.equal(r.status, 200); return (await r.json()).done; },
  log: (rows, extra = {}) => mf.dispatchFetch(base + '/api/log', { method: 'POST', headers: { Origin: base, 'User-Agent': UA, 'Content-Type': 'text/plain', ...extra }, body: JSON.stringify({ b: rows }) }),
  pull: async () => { const r = await mf.dispatchFetch(base + '/api/pull?after=0&limit=100', { headers: { Authorization: 'Bearer ' + KEY } }); assert.equal(r.status, 200); return r.json(); },
  push: (ids) => mf.dispatchFetch(base + '/api/completions', { method: 'POST', headers: { Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ ids }) }),
});
const mf = make({ ADMIN_PASSWORD: KEY, OWNER_MARK: MARK });
try {
  const a = api(mf);
  assert.deepEqual(await a.done(), []);
  assert.deepEqual(await a.done([7, 5, 5]), [5, 7]);
  assert.deepEqual(await a.done([9]), [5, 7, 9]); console.log('1 PC 것과 폰 것이 서로 지우지 않고 합쳐짐');
  assert.deepEqual(await a.done([], [5]), [7, 9]); assert.deepEqual(await a.done([], [5]), [7, 9]); console.log('2 완료를 풀면 빠짐, 같은 요청이 두 번 와도 같음');
  for (const bad of ['', '[]x', 'null', '5', { add: 'x' }, { add: [-1] }, { add: [1.5] }, { add: ['1'] }, { add: Array(2001).fill(1) }, { remove: Array(51).fill(1) }, { restore: "x' OR 1" }]) assert.equal((await a.raw(bad)).status, 400);
  assert.equal((await a.raw('{"add":[' + '1,'.repeat(40000) + '1]}')).status, 400);
  assert.deepEqual(await a.done(), [7, 9]); console.log('3 이상한 요청 → 400, 목록 그대로');
  assert.equal((await a.raw({}, { method: 'GET' })).status, 404); assert.equal((await a.raw({}, { mark: '' })).status, 404); console.log('4 문구 없이·GET → 404');
  assert.equal((await a.raw({ add: [1] }, { mark: 'x'.repeat(30), ip: '2.2.2.2' })).status, 404);
  assert.equal((await a.raw({ add: [1] }, { ip: '2.2.2.2' })).status, 404); assert.deepEqual(await a.done(), [7, 9]); console.log('5 틀린 IP 는 30초 동안 맞는 문구도 안 받음, 다른 IP 는 그대로');
  assert.equal((await a.raw({}, { mark: KEY, ip: '3.3.3.3' })).status, 404);
  assert.equal((await mf.dispatchFetch(base + '/api/pull', { headers: { Authorization: 'Bearer ' + MARK, 'CF-Connecting-IP': '4.4.4.4' } })).status, 404); console.log('6 문구로는 방문 기록을 못 봄, 관리자 키로는 완료를 못 바꿈');
  assert.equal((await a.push([3])).status, 200);
  assert.deepEqual((await a.pull()).completed_ids, [3, 7, 9]); assert.deepEqual((await a.pull()).rows, []); console.log('7 관리자 화면의 완료 목록에도 들어가고, 방문 기록에는 안 남음');
  const day = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
  assert.equal((await a.raw({ restore: '2020-01-01' })).status, 400);
  assert.deepEqual((await (await a.raw({ restore: day })).json()).done, []); console.log('8 그날 바뀌기 전 목록으로 되돌림');
  await a.log([{ n: 'my_sync', p: '/my/', r: '', d: { owner: MARK, sync: Date.now(), kind: 'done', part: 1, parts: 1, ids: '44' } }]);
  assert.deepEqual(await a.done(), []); console.log('9 옛 방식으로는 안 들어감');
  await a.log([{ n: 'page_view', p: '/', r: '', d: {} }], { 'Sec-GPC': '1' }); assert.equal((await a.pull()).rows.length, 0);
  await a.log([{ n: 'page_view', p: '/', r: '', d: {} }, { n: 'done_toggle', p: '/', r: '', d: { item_id: 77, state: 'on' } }]);
  assert.equal((await a.pull()).rows.length, 2); assert.deepEqual(await a.done(), []); console.log('10 보통 방문 기록은 전처럼, 추적 거부는 저장 안 함, 다른 방문자의 완료는 안 섞임');
} finally { await mf.dispose(); }
for (const [name, OWNER_MARK] of [['없음', undefined], ['24자 미만', 'short-mark-0001']]) {
  const m = make({ ADMIN_PASSWORD: KEY, ...(OWNER_MARK && { OWNER_MARK }) });
  try { assert.equal((await api(m).raw({ add: [5] }, { mark: OWNER_MARK || MARK })).status, 404); console.log(`11 서버 문구 ${name} → 닫힘`); } finally { await m.dispose(); }
}
console.log('ALL OK');
