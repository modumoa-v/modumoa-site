// 기록 연동(운영자 브라우저의 완료 목록 → completed_ids) 시험. 로컬 가상 서버(Miniflare)에서만 돌고, 실제 사이트로는 아무것도 보내지 않는다.
// miniflare 가 필요하다: NODE_PATH=<miniflare 가 든 node_modules> node tools/test-sync.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { Miniflare, convertV4MiniflareOptions = (o) => o } = createRequire(import.meta.url)('miniflare');
const KEY = 'local-test-key-000000000000', MARK = 'owner-mark-0001';
const make = (bindings) => new Miniflare(convertV4MiniflareOptions({ workers: [{ name: 'local', modules: true, scriptPath: 'worker/index.js', compatibilityDate: '2025-12-01', bindings,
  durableObjects: { LOG_STORE: { className: 'LogStore', useSQLite: true } }, serviceBindings: { ASSETS: () => new Response('missing', { status: 404 }) } }] }));
const base = 'https://modumoai.com';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const api = (mf) => ({
  log: (rows, extra = {}) => mf.dispatchFetch(base + '/api/log', { method: 'POST', headers: { Origin: base, 'User-Agent': UA, 'Content-Type': 'text/plain', ...extra }, body: JSON.stringify({ b: rows }) }),
  pull: async () => { const r = await mf.dispatchFetch(base + '/api/pull?after=0&limit=100', { headers: { Authorization: 'Bearer ' + KEY } }); assert.equal(r.status, 200); return r.json(); },
  push: (ids) => mf.dispatchFetch(base + '/api/completions', { method: 'POST', headers: { Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ ids }) }),
});
const sync = (ids, t, o = {}) => ({ n: 'my_sync', p: '/my/', r: '', d: { owner: MARK, sync: t, kind: 'done', part: 1, parts: 1, total: ids.length, ids: ids.join(','), ...o } });
const T = Date.now();
const mf = make({ ADMIN_PASSWORD: KEY, OWNER_MARK: MARK });
try {
  const a = api(mf);
  assert.deepEqual((await a.pull()).completed_ids, []);
  assert.equal((await a.log([sync([5, 6, 7], T)])).status, 204);
  let out = await a.pull();
  assert.deepEqual(out.completed_ids, [5, 6, 7]); assert.deepEqual(out.rows, []);
  console.log('1 맞는 문구 → 반영, 방문 로그에는 안 남음');
  await a.log([sync([99], T + 1, { owner: 'wrong-mark-0001' })]); await a.log([sync([98], T + 2, { owner: MARK + 'x' })]);
  assert.deepEqual((await a.pull()).completed_ids, [5, 6, 7]); console.log('2 틀린 문구 → 무시');
  assert.equal((await a.push([3, 2, 2])).status, 200);
  assert.deepEqual((await a.pull()).completed_ids, [2, 3, 5, 6, 7]); console.log('3 올린 번호와 합쳐짐');
  await a.log([sync([6], T + 10)]);
  assert.deepEqual((await a.pull()).completed_ids, [2, 3, 6]); console.log('4 새 목록 → 완료 푼 번호 빠짐, 올린 번호는 유지');
  await a.log([sync([5, 6, 7], T + 5)]);
  assert.deepEqual((await a.pull()).completed_ids, [2, 3, 6]); console.log('5 오래된 묶음 → 무시');
  await a.log([sync([9], T + 20, { part: 2, parts: 2, total: 2 })]); await a.log([sync([8], T + 20, { part: 1, parts: 2, total: 2 })]);
  assert.deepEqual((await a.pull()).completed_ids, [2, 3, 8, 9]); console.log('6 여러 줄(순서 뒤바뀜) → 모두 반영');
  await a.log([sync([44], T + 30, { kind: 'saved' })]);
  assert.deepEqual((await a.pull()).completed_ids, [2, 3, 8, 9]); console.log('7 찜 목록 → 완료에 안 섞임');
  await a.log([sync([8, 9, 10], T + 40), { n: 'page_view', p: '/', r: '', d: {} }], { 'Sec-GPC': '1' });
  out = await a.pull();
  assert.deepEqual(out.completed_ids, [2, 3, 8, 9, 10]); assert.deepEqual(out.rows, []); console.log('8 추적 거부 신호 → 연동은 반영, 방문 로그는 저장 안 함');
  await a.log([sync([], T + 50)]);
  assert.deepEqual((await a.pull()).completed_ids, [2, 3]); console.log('9 빈 목록 → 사이트 완료분 모두 빠짐');
  await a.log([sync([1], T + 86400000 * 3)]); await a.log([sync([1], T + 60, { parts: 99 })]); await a.log([{ ...sync([1], T + 61), d: { ...sync([1], T + 61).d, ids: '1;DROP' } }]);
  assert.deepEqual((await a.pull()).completed_ids, [2, 3]); console.log('10 앞선 시각·잘못된 줄 수·이상한 ids → 무시');
  await a.log([{ n: 'page_view', p: '/', r: '', d: {} }, { n: 'done_toggle', p: '/', r: '', d: { item_id: 77, state: 'on' } }]);
  out = await a.pull();
  assert.equal(out.rows.length, 2); assert.deepEqual(out.completed_ids, [2, 3]); console.log('11 보통 방문 로그는 전처럼 저장, 다른 방문자의 완료는 목록에 안 들어감');
  assert.equal((await mf.dispatchFetch(base + '/api/pull', { headers: { Authorization: 'Bearer wrong-key-000000000' } })).status, 404);
  assert.equal((await mf.dispatchFetch(base + '/api/completions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"ids":[1]}' })).status, 404);
  console.log('12 키 없이·틀린 키로는 404');
} finally { await mf.dispose(); }
const mf2 = make({ ADMIN_PASSWORD: KEY });
try {
  const a = api(mf2);
  await a.log([sync([5], T)]);
  assert.deepEqual((await a.pull()).completed_ids, []); console.log('13 OWNER_MARK 미설정 → 반영 안 함');
} finally { await mf2.dispose(); }
const mf3 = make({ ADMIN_PASSWORD: KEY, OWNER_MARK: 'short' });
try {
  const a = api(mf3);
  await a.log([sync([5], T, { owner: 'short' })]);
  assert.deepEqual((await a.pull()).completed_ids, []); console.log('14 OWNER_MARK 가 12자 미만 → 반영 안 함');
} finally { await mf3.dispose(); }
console.log('ALL OK');
