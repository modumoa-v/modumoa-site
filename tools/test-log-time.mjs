// 방문 기록의 시각 시험 — 모았다가 보낸 기록이 실제 순서와 간격대로 저장되는지. 로컬 가상 서버(Miniflare)에서만 돌고, 실제 사이트로는 아무것도 보내지 않는다.
// miniflare 가 필요하다: NODE_PATH=<miniflare 가 든 node_modules> node tools/test-log-time.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { computeStats } from './logs.mjs';
const { Miniflare, convertV4MiniflareOptions = (o) => o } = createRequire(import.meta.url)('miniflare');
const KEY = 'local-test-key-000000000000';
const mf = new Miniflare(convertV4MiniflareOptions({ workers: [{ name: 'local', modules: true, scriptPath: 'worker/index.js', compatibilityDate: '2025-12-01', bindings: { ADMIN_PASSWORD: KEY },
  durableObjects: { LOG_STORE: { className: 'LogStore', useSQLite: true } }, serviceBindings: { ASSETS: () => new Response('missing', { status: 404 }) } }] }));
const base = 'https://modumoai.com';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const send = (b) => mf.dispatchFetch(`${base}/api/log`, { method: 'POST', headers: { Origin: base, 'User-Agent': UA, 'Content-Type': 'text/plain' }, body: JSON.stringify({ b }) });
const row = (s, n, a, d = {}) => ({ n, p: '/', r: '', s, d: { lang: 'ko', ...d }, ...(a === undefined ? {} : { a }) });
try {
  await send([row('visit001', 'page_view', 3000), row('visit001', 'deal_click', 1000, { item_id: 5 }), row('visit001', 'page_leave', 0, { stay: '10초 미만' })]);
  await send([row('visit002', 'page_view'), row('visit002', 'page_leave', undefined, { stay: '10초 미만' })]); // 예전 화면이 보낸 기록
  await send([row('visit003', 'page_view', 9e12), row('visit003', 'page_view', -5000), row('visit003', 'page_view', 'x')]); // 이상한 값
  const r = await mf.dispatchFetch(`${base}/api/pull?after=0&limit=100`, { headers: { Authorization: `Bearer ${KEY}` } });
  const { rows } = await r.json();
  const of = (s) => rows.filter((x) => x.s === s);
  const [v, c, l] = of('visit001');
  assert.equal(l.ts - v.ts, 3000); assert.equal(l.ts - c.ts, 1000); console.log('1 3초 머문 방문 → 3초로 저장 (전에는 0초)');
  assert.ok(rows.every((x) => !('a' in x) && !('a' in x.d))); console.log('2 기다린 시간 자체는 저장하지 않음');
  assert.equal(of('visit002')[0].ts, of('visit002')[1].ts); console.log('3 예전 화면이 보낸 기록도 전처럼 받음');
  const [far, neg, bad] = of('visit003');
  assert.equal(neg.ts - far.ts, 600000); assert.equal(neg.ts, bad.ts); console.log('4 터무니없는 값은 10분까지만, 음수·글자는 무시');
  const pick = (ids) => computeStats(rows.filter((x) => ids.includes(x.s)), { days: 7 }).summary;
  assert.equal(pick(['visit001']).seconds, 3); assert.equal(pick(['visit001']).guessed, 0);
  assert.equal(pick(['visit002']).seconds, 5); assert.equal(pick(['visit002']).guessed, 1); console.log('5 관리자: 새 기록은 실제 초, 옛 0초 기록은 「10초 미만」으로 어림');
} finally { await mf.dispose(); }
console.log('ALL OK');
