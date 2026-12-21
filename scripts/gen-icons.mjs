#!/usr/bin/env node
/**
 * public/favicon.svg 의 도형으로 앱 아이콘 PNG 를 만든다 (로고를 바꿨을 때만 다시 실행).
 *   node scripts/gen-icons.mjs
 */
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const pub = resolve(dirname(fileURLToPath(import.meta.url)), '../public');
const GLYPH = 'M18 40.5V25.8c0-1.2 1.4-1.9 2.4-1.2L32 32.4l11.6-7.8c1-.7 2.4 0 2.4 1.2v14.7c0 1.1-.9 2-2 2h-7.2v-8.2L32 37.6l-4.8-3.3v8.2H20c-1.1 0-2-.9-2-2z';

/** radius: 모서리 둥글기(64 기준), scale: 글리프 크기 (maskable 은 안전 영역 때문에 작게) */
const svg = (radius, scale = 1) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#10b981"/><stop offset="1" stop-color="#2563eb"/></linearGradient></defs>
  <rect width="64" height="64" rx="${radius}" fill="url(#g)"/>
  <g transform="translate(32 32) scale(${scale}) translate(-32 -32)"><path d="${GLYPH}" fill="#fff"/></g>
</svg>`;

const jobs = [
  ['icon-192.png', 192, svg(16)],
  ['icon-512.png', 512, svg(16)],
  ['icon-maskable-512.png', 512, svg(0, 0.72)],
  ['apple-touch-icon.png', 180, svg(0)],
];
for (const [name, size, src] of jobs) {
  await sharp(Buffer.from(src), { density: 384 }).resize(size, size).png().toFile(resolve(pub, name));
  console.log(`[gen-icons] ${name} (${size}px)`);
}
