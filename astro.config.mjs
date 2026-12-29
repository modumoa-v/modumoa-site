// @ts-check
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { defineConfig } from 'astro/config';
import { satteri } from '@astrojs/markdown-satteri';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';
import { hasSubstance } from './src/lib/participation.mjs';

// 사이트 기준 주소 (canonical·sitemap·OG·RSS 의 기준). 도메인을 바꾸면 여기와 wrangler.jsonc 의 routes 를 함께 바꾼다.
// 빌드 환경변수 SITE_URL 이 있으면 그 값이 우선한다. 예) SITE_URL=https://modumoa.example npm run build
const DEFAULT_SITE = 'https://modumoai.com';
const SITE_URL = (process.env.SITE_URL || DEFAULT_SITE).replace(/\/$/, '');

/* ---------- sitemap 용 메타 (색인 제외 대상 · lastmod) ---------- */
/** @param {string} p */
const readJson = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const kstDate = (d = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
/** @param {string} iso @param {number} n */
const addDays = (iso, n) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};

const events = readJson('./src/data/events.json');
// 원본보다 앞서는 바로잡은 값 (src/lib/events.ts 와 같다)
const eventFixes = readJson('./src/data/event-fixes.json');
events.items = events.items.map((/** @type {{id: number}} */ it) => ({ ...it, ...eventFixes[it.id] }));
const parking = readJson('./src/data/parking.json');
const cards = readJson('./src/data/cards.json');
const benefits = readJson('./src/data/benefits.json');
const today = kstDate();
// 마감한 이벤트와 내용이 짧은 이벤트는 사이트맵에서 뺀다. src/lib/events.ts 의 isForGoogle(CLOSED_INDEX_DAYS 0)과 맞춘다.
const indexableFrom = today;
const noindexDeals = new Set(events.items.filter((/** @type {import('./src/lib/participation.mjs').Item & {deadline: string}} */ it) => it.deadline < indexableFrom || !hasSubstance(it)).map((/** @type {{id: number}} */ it) => `/deal/${it.id}/`));

/** 마크다운 frontmatter 에서 필요한 값만 가볍게 읽는다 (sitemap lastmod · 샘플 제외용) */
/** @param {string} dir */
function frontmatter(dir) {
  const out = new Map();
  const abs = new URL(dir, import.meta.url);
  if (!existsSync(abs)) return out;
  for (const f of readdirSync(abs)) {
    if (!f.endsWith('.md')) continue;
    const src = readFileSync(new URL(f, abs), 'utf8');
    const fm = (src.match(/^---\r?\n([\s\S]*?)\r?\n---/) || [])[1] || '';
    const get = (/** @type {string} */ k) => (fm.match(new RegExp(`^${k}:\\s*["']?([^"'\\r\\n]+)`, 'm')) || [])[1]?.trim();
    out.set(f.replace(/\.md$/, ''), { date: get('updated') || get('date') || get('published'), sample: get('sample') === 'true', draft: get('draft') === 'true' });
  }
  return out;
}
const daily = frontmatter('./src/content/daily/');
const guides = frontmatter('./src/content/guides/');
/* 정리 글은 최근 3일치만 사이트맵에 둔다 (2026-12-29 사용자 결정). 지난 글의 화면과 주소는 그대로. 가장 새 글의 날짜에서 센다 */
const dayOf = (/** @type {string} */ slug) => slug.slice(0, 10);
const newestDaily = [...daily.keys()].map(dayOf).filter((d) => /^\d{4}-\d\d-\d\d$/.test(d)).sort().at(-1);
const dailyFrom = newestDaily ? new Date(Date.parse(newestDaily) - 2 * 864e5).toISOString().slice(0, 10) : '';

/** @param {string} pathname */
function isExcluded(pathname) {
  if (/^\/(partials|data|og|my|404)\//.test(pathname)) return true;
  if (noindexDeals.has(pathname)) return true;
  // 전체 목록의 둘째 쪽부터는 같은 목록이 이어질 뿐이라 구글에 내지 않는다 (pages/events/all 의 noGoogle 과 함께)
  if (/^\/events\/all\/\d+\/$/.test(pathname)) return true;
  if (parking.is_sample && pathname.startsWith('/parking/')) return true;
  if (cards.is_sample && pathname.startsWith('/cards/')) return true;
  if (benefits.is_sample && pathname.startsWith('/calc/childbirth/')) return true;
  const d = pathname.match(/^\/daily\/([^/]+)\/$/);
  if (d && dayOf(d[1]) < dailyFrom) return true;
  const g = pathname.match(/^\/guides\/([^/]+)\/$/);
  if (g && guides.get(g[1])?.sample) return true;
  // 실제 가이드가 한 편도 없으면 목록 페이지도 뺀다
  if (pathname === '/guides/' && ![...guides.values()].some((v) => !v.sample && !v.draft)) return true;
  return false;
}

/** @param {string} pathname */
function lastmodFor(pathname) {
  const d = pathname.match(/^\/daily\/([^/]+)\/$/);
  if (d) return daily.get(d[1])?.date;
  const g = pathname.match(/^\/guides\/([^/]+)\/$/);
  if (g) return guides.get(g[1])?.date;
  if (pathname.startsWith('/parking/')) return parking.updated_at;
  if (pathname.startsWith('/cards/')) return cards.updated_at;
  // 목록성 페이지는 이벤트 데이터 갱신 시각을 따른다. 개별 /deal/ 은 항목별 수정 시각이 없어 생략.
  if (pathname === '/' || pathname.startsWith('/events/') || pathname === '/daily/' || pathname.startsWith('/quiz/')) return events.updated_at;
  return undefined;
}

export default defineConfig({
  site: SITE_URL,
  output: 'static',
  trailingSlash: 'always',
  integrations: [
    sitemap({
      filter: (page) => !isExcluded(new URL(page).pathname),
      serialize(item) {
        const lm = lastmodFor(new URL(item.url).pathname);
        if (lm) {
          const dt = new Date(lm);
          if (!Number.isNaN(dt.getTime())) item.lastmod = dt.toISOString();
        }
        return item;
      },
    }),
  ],
  markdown: {
    // 따옴표·줄임표·대시를 자동으로 바꾸지 않는다 — 한글 바로 앞의 여는 따옴표가 닫는 모양(’방문체험권’)으로 바뀌는 문제가 있다.
    // 글에 쓴 문장부호가 그대로 나온다.
    processor: satteri({ features: { smartPunctuation: false } }),
  },
  vite: {
    plugins: [tailwindcss()],
  },
});
