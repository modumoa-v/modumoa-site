#!/usr/bin/env node
/**
 * 사이트 아이콘을 만든다: favicon.svg · favicon.ico · PNG (로고를 바꿨을 때만 다시 실행).
 *   node scripts/gen-icons.mjs
 * 모양: 가운데를 V로 찢은 티켓(M). 왼쪽은 흰색, 오른쪽 절반은 노랑.
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const pub = resolve(dirname(fileURLToPath(import.meta.url)), '../public');
const TICKET = 'M76 144 L164 144 L256 286 L348 144 L436 144 L436 368 L76 368 Z';

/** radius: 모서리 둥글기(512 기준), scale: 티켓 크기 (maskable 은 안전 영역 때문에 작게) */
const svg = (radius, scale = 1) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" role="img" aria-label="모두모아">
  <defs>
    <mask id="m" maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="512"><rect width="512" height="512" fill="#fff"/><circle cx="64" cy="256" r="32"/><circle cx="448" cy="256" r="32"/></mask>
    <clipPath id="r"><rect x="256" width="256" height="512"/></clipPath>
  </defs>
  <rect width="512" height="512" rx="${radius}" fill="#e74724"/>
  <g transform="translate(256 256) scale(${scale}) translate(-256 -256)"><g mask="url(#m)" stroke-width="24" stroke-linejoin="round">
    <path d="${TICKET}" fill="#fffefa" stroke="#fffefa"/>
    <path clip-path="url(#r)" d="${TICKET}" fill="#ffdb70" stroke="#ffdb70"/>
  </g></g>
</svg>
`;
const png = (src, size) => sharp(Buffer.from(src), { density: 300 }).resize(size, size).png().toBuffer();

const ROUND = svg(116);
writeFileSync(resolve(pub, 'favicon.svg'), ROUND);
const jobs = [
  ['favicon-48.png', 48, ROUND],
  ['icon-192.png', 192, ROUND],
  ['icon-512.png', 512, ROUND],
  ['icon-maskable-512.png', 512, svg(0, 0.84)],
  ['apple-touch-icon.png', 180, svg(0)],
];
for (const [name, size, src] of jobs) writeFileSync(resolve(pub, name), await png(src, size));

// favicon.ico: PNG 세 장(16·32·48)을 한 파일로
const sizes = [16, 32, 48];
const imgs = await Promise.all(sizes.map((s) => png(ROUND, s)));
const head = Buffer.alloc(6 + 16 * sizes.length);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(sizes.length, 4);
let at = head.length;
sizes.forEach((s, i) => {
  const o = 6 + 16 * i;
  head[o] = s;
  head[o + 1] = s;
  head.writeUInt16LE(1, o + 4);
  head.writeUInt16LE(32, o + 6);
  head.writeUInt32LE(imgs[i].length, o + 8);
  head.writeUInt32LE(at, o + 12);
  at += imgs[i].length;
});
writeFileSync(resolve(pub, 'favicon.ico'), Buffer.concat([head, ...imgs]));
// 홈 화면 아이콘 주소에도 새 번호를 붙인다 (탭 아이콘은 BaseLayout 이 빌드할 때 붙인다)
const v = createHash('md5').update(ROUND).digest('hex').slice(0, 6);
const manifest = resolve(pub, 'manifest.webmanifest');
writeFileSync(manifest, readFileSync(manifest, 'utf8').replace(/(\/icon-[a-z0-9-]+\.png)(\?v=\w+)?/g, `$1?v=${v}`));
console.log(`[gen-icons] ${jobs.length + 2}개 완료`);
