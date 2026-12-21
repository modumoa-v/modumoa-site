#!/usr/bin/env node
/**
 * 빌드 결과(dist/)의 사이트맵에서 새로 바뀐 주소를 뽑아 IndexNow(네이버·Bing)에 알린다.
 * 배포가 끝난 뒤에 실행한다. 같은 키로 빌드되어 /indexnow-key.txt 가 배포돼 있어야 한다.
 *
 *   INDEXNOW_KEY=<키> node scripts/indexnow.mjs            # 최근 2일 안에 바뀐 주소 + 새 이벤트 50건
 *   INDEXNOW_KEY=<키> node scripts/indexnow.mjs --all      # 사이트맵 전체
 *   node scripts/indexnow.mjs --dry                        # 보낼 주소만 출력 (전송 안 함)
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = resolve(root, 'dist');
const args = process.argv.slice(2);
const dry = args.includes('--dry');
const all = args.includes('--all');
// 키: 환경변수 → 없으면 방금 빌드한 dist/indexnow-key.txt (배포된 것과 같은 값)
const keyFile = resolve(dist, 'indexnow-key.txt');
const fromDist = existsSync(keyFile) ? readFileSync(keyFile, 'utf8').trim() : '';
const key = process.env.INDEXNOW_KEY || (/^[A-Za-z0-9-]{8,128}$/.test(fromDist) && fromDist !== 'not-configured' ? fromDist : '');

if (!existsSync(dist)) {
  console.error('[indexnow] dist/ 가 없습니다. 먼저 npm run build 를 실행하세요.');
  process.exit(1);
}
const entries = [];
for (const f of readdirSync(dist).filter((n) => /^sitemap-\d+\.xml$/.test(n))) {
  const xml = readFileSync(resolve(dist, f), 'utf8');
  for (const m of xml.matchAll(/<url><loc>([^<]+)<\/loc>(?:<lastmod>([^<]+)<\/lastmod>)?/g)) entries.push({ loc: m[1], lastmod: m[2] || '' });
}
if (!entries.length) {
  console.error('[indexnow] 사이트맵에서 주소를 찾지 못했습니다.');
  process.exit(1);
}

const cutoff = new Date(Date.now() - 2 * 86400_000).toISOString();
const dealId = (loc) => Number(/\/deal\/(\d+)\/$/.exec(loc)?.[1] || 0);
const newestDeals = entries.filter((e) => dealId(e.loc)).sort((a, b) => dealId(b.loc) - dealId(a.loc)).slice(0, 50);
const picked = all ? entries : [...entries.filter((e) => e.lastmod && e.lastmod >= cutoff), ...newestDeals];
const urls = [...new Set(picked.map((e) => e.loc))].slice(0, 10000);
const host = new URL(entries[0].loc).host;

console.log(`[indexnow] ${host} — ${urls.length}건${all ? ' (전체)' : ''}`);
if (dry) {
  for (const u of urls) console.log(u);
  process.exit(0);
}
if (!key) {
  console.error('[indexnow] INDEXNOW_KEY 가 없습니다. (--dry 로 보낼 주소만 확인할 수 있습니다)');
  process.exit(1);
}
const res = await fetch('https://api.indexnow.org/indexnow', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json; charset=utf-8' },
  body: JSON.stringify({ host, key, keyLocation: `https://${host}/indexnow-key.txt`, urlList: urls }),
});
console.log(`[indexnow] 응답 ${res.status} ${res.statusText}`);
if (!res.ok) process.exit(1);
