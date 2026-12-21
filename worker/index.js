/**
 * 모두모아 Worker — 정적 사이트(dist) 앞에 붙는 작은 서버.
 *
 *   POST /api/log          방문 로그 수신 (src/scripts/track.ts 가 보낸다)
 *   GET  /admin/           관리자 화면 (비밀번호 필요)
 *   GET  /admin/api/stats  관리자 화면이 읽는 집계 (비밀번호 필요)
 *   그 외                  정적 파일 그대로
 *
 * 개인정보
 *   - IP 주소, 쿠키, 방문자 번호를 읽거나 저장하지 않는다.
 *   - User-Agent 는 「모바일·태블릿·PC」 구분만 남기고 버린다.
 *   - 로그는 LOG_KEEP_DAYS 일이 지나면 지운다.
 *
 * 관리자 비밀번호
 *   - Cloudflare 대시보드 → Workers & Pages → modumoa-site → Settings → Variables and Secrets 에
 *     Secret 으로 ADMIN_PASSWORD 를 넣는다 (12자 이상). 저장소·빌드 변수에는 넣지 않는다.
 *   - 값이 없거나 12자 미만이면 관리자 화면은 열리지 않는다.
 */
import { DurableObject } from 'cloudflare:workers';
import { adminPage } from './admin-page.js';

// ── 기준값 ─────────────────────────────────────────────────────────────────
const LOG_KEEP_DAYS = 35; // 로그 보관 기간
const DAILY_CAP = 40000; // 하루에 저장하는 최대 건수 (무료 요금제 쓰기 한도 보호)
const MAX_BODY = 16 * 1024; // 한 번에 받는 본문 크기
const MAX_BATCH = 40; // 한 번에 받는 로그 건수
const AUTH_MAX_FAILS = 10; // 이만큼 틀리면
const AUTH_WINDOW_MS = 10 * 60 * 1000; // 이 시간 동안 잠근다
const MIN_PASSWORD = 12;

const EVENT_NAMES = new Set([
  'page_view',
  'deal_click',
  'outbound_click',
  'affiliate_click',
  'nav_click',
  'button_click',
  'done_toggle',
  'save_toggle',
  'search',
  'input_use',
  'faq_open',
  'ad_view',
  'page_leave',
  'pwa_install',
  'js_error',
]);
/** 받아도 저장하지 않는 항목 (다른 값과 겹치거나 길기만 한 것) */
const DROP_KEYS = new Set(['page_location', 'page_title']);

// ── 공통 ───────────────────────────────────────────────────────────────────
const kstDay = (ms) => new Date(ms + 9 * 3600_000).toISOString().slice(0, 10);
const addDays = (day, n) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};
const store = (env) => env.LOG_STORE.get(env.LOG_STORE.idFromName('main'));

const SECURE_HEADERS = {
  'Cache-Control': 'no-store',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
};

function deviceOf(ua) {
  if (!ua) return 'unknown';
  if (/bot|crawl|spider|slurp|preview|headless|lighthouse|monitor|curl|wget|python|scrapy|yeti|daum/i.test(ua)) return 'bot';
  if (/ipad|tablet|sm-t|sm-x/i.test(ua)) return 'tablet';
  if (/mobi|iphone|android/i.test(ua)) return 'mobile';
  return 'desktop';
}

/** 받은 로그 한 건을 저장할 모양으로 다듬는다. 형식이 맞지 않으면 null */
function cleanEvent(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const n = typeof raw.n === 'string' ? raw.n : '';
  if (!EVENT_NAMES.has(n)) return null;
  const p = typeof raw.p === 'string' && raw.p.startsWith('/') ? raw.p.slice(0, 120) : '/';
  const r = typeof raw.r === 'string' && /^[a-z0-9.:-]{1,80}$/i.test(raw.r) ? raw.r.toLowerCase() : '';
  const d = {};
  if (raw.d && typeof raw.d === 'object') {
    let kept = 0;
    for (const [k, v] of Object.entries(raw.d)) {
      if (kept >= 14) break;
      if (!/^[a-z_]{1,24}$/.test(k) || DROP_KEYS.has(k)) continue;
      if (typeof v === 'string') d[k] = v.slice(0, 100);
      else if (typeof v === 'number' && Number.isFinite(v)) d[k] = v;
      else if (typeof v === 'boolean') d[k] = v;
      else continue;
      kept += 1;
    }
  }
  return { n, p, r, d };
}

// ── 로그 수신 ──────────────────────────────────────────────────────────────
async function handleLog(request, env, url) {
  const done = new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
  try {
    // 이 사이트의 화면에서 보낸 것만 받는다
    const from = request.headers.get('Origin') || request.headers.get('Referer') || '';
    if (!from || new URL(from).host !== url.host) return done;
    if (request.headers.get('Sec-GPC') === '1') return done;
    const device = deviceOf(request.headers.get('User-Agent') || '');
    if (device === 'bot') return done;

    const text = await request.text();
    if (!text || text.length > MAX_BODY) return done;
    const body = JSON.parse(text);
    const list = Array.isArray(body?.b) ? body.b.slice(0, MAX_BATCH) : [body];
    const events = list.map(cleanEvent).filter(Boolean);
    if (events.length) await store(env).ingest(events, device);
  } catch {
    // 로그는 실패해도 방문자 화면에 영향을 주지 않는다
  }
  return done;
}

// ── 관리자 인증 ────────────────────────────────────────────────────────────
async function sameSecret(a, b) {
  const enc = new TextEncoder();
  const [ha, hb] = await Promise.all([crypto.subtle.digest('SHA-256', enc.encode(a)), crypto.subtle.digest('SHA-256', enc.encode(b))]);
  const x = new Uint8Array(ha);
  const y = new Uint8Array(hb);
  let diff = 0;
  for (let i = 0; i < x.length; i += 1) diff |= x[i] ^ y[i];
  return diff === 0;
}

function plain(status, message, extra = {}) {
  return new Response(message, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', ...SECURE_HEADERS, ...extra } });
}

/** 통과하면 null, 아니면 돌려줄 응답 */
async function requireAdmin(request, env) {
  const secret = typeof env.ADMIN_PASSWORD === 'string' ? env.ADMIN_PASSWORD : '';
  if (secret.length < MIN_PASSWORD) {
    return plain(503, `관리자 비밀번호가 아직 설정되지 않았습니다.\nCloudflare 대시보드의 Variables and Secrets 에 ADMIN_PASSWORD 를 Secret 으로 넣어 주세요 (${MIN_PASSWORD}자 이상).`);
  }
  const ask = { 'WWW-Authenticate': 'Basic realm="modumoa admin", charset="UTF-8"' };
  const header = request.headers.get('Authorization') || '';
  if (!header.startsWith('Basic ')) return plain(401, '로그인이 필요합니다.', ask);

  const log = store(env);
  if (await log.authLocked()) return plain(429, '비밀번호를 여러 번 틀려 잠시 잠겼습니다. 10분 뒤에 다시 시도해 주세요.', { 'Retry-After': '600' });

  let given = '';
  try {
    const decoded = new TextDecoder().decode(Uint8Array.from(atob(header.slice(6).trim()), (c) => c.charCodeAt(0)));
    given = decoded.slice(decoded.indexOf(':') + 1);
  } catch {
    given = '';
  }
  if (given && (await sameSecret(given, secret))) return null;
  await log.authFail();
  return plain(401, '비밀번호가 맞지 않습니다.', ask);
}

async function handleAdmin(request, env, url) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return plain(405, '허용하지 않는 요청입니다.', { Allow: 'GET, HEAD' });
  if (url.pathname === '/admin') return Response.redirect(`${url.origin}/admin/`, 302);
  const denied = await requireAdmin(request, env);
  if (denied) return denied;

  if (url.pathname === '/admin/') {
    return new Response(adminPage(), {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
        ...SECURE_HEADERS,
      },
    });
  }
  if (url.pathname === '/admin/api/stats') {
    const days = Math.min(LOG_KEEP_DAYS, Math.max(1, Number(url.searchParams.get('days')) || 7));
    const stats = await store(env).stats(days);
    return new Response(JSON.stringify(stats), { headers: { 'Content-Type': 'application/json; charset=utf-8', ...SECURE_HEADERS } });
  }
  return plain(404, '없는 주소입니다.');
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/log') {
      if (request.method !== 'POST') return plain(405, '허용하지 않는 요청입니다.', { Allow: 'POST' });
      return handleLog(request, env, url);
    }
    if (url.pathname === '/admin' || url.pathname.startsWith('/admin/')) return handleAdmin(request, env, url);
    // 나머지는 정적 파일 (없는 주소는 404 페이지)
    return env.ASSETS.fetch(request);
  },
};

// ── 저장소 (Durable Object + SQLite) ───────────────────────────────────────
const top = (map, limit) =>
  [...map.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([key, n]) => ({ key, n }));
const bump = (map, key, by = 1) => {
  if (key === undefined || key === null || key === '') return;
  const k = String(key);
  map.set(k, (map.get(k) || 0) + by);
};

export class LogStore extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    // ev: 로그 한 줄에 한 건 (쓰기 1회). day: 그날 첫 로그의 번호 — 기간 조회의 시작점
    this.sql.exec('CREATE TABLE IF NOT EXISTS ev (id INTEGER PRIMARY KEY, ts INTEGER NOT NULL, n TEXT NOT NULL, p TEXT NOT NULL, r TEXT NOT NULL, dv TEXT NOT NULL, d TEXT NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS day (d TEXT PRIMARY KEY, first_id INTEGER NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS auth_fail (ts INTEGER NOT NULL)');
    this.today = '';
    this.todayCount = 0;
  }

  /** 날짜가 바뀌면 그날의 시작 번호를 적고, 보관 기간이 지난 로그를 지운다 */
  rollDay(day) {
    if (this.today === day) return;
    const known = this.sql.exec('SELECT first_id FROM day WHERE d = ?', day).toArray()[0];
    if (known) {
      this.todayCount = this.sql.exec('SELECT COUNT(*) AS c FROM ev WHERE id >= ?', known.first_id).one().c;
    } else {
      this.sql.exec('INSERT INTO day (d, first_id) VALUES (?, (SELECT COALESCE(MAX(id), 0) + 1 FROM ev))', day);
      this.todayCount = 0;
      const cutoff = addDays(day, -LOG_KEEP_DAYS);
      const keep = this.sql.exec('SELECT MIN(first_id) AS id FROM day WHERE d >= ?', cutoff).one().id;
      if (keep) this.sql.exec('DELETE FROM ev WHERE id < ?', keep);
      this.sql.exec('DELETE FROM day WHERE d < ?', cutoff);
    }
    this.today = day;
  }

  ingest(events, device) {
    const now = Date.now();
    this.rollDay(kstDay(now));
    let saved = 0;
    for (const e of events) {
      if (this.todayCount >= DAILY_CAP) break;
      this.sql.exec('INSERT INTO ev (ts, n, p, r, dv, d) VALUES (?, ?, ?, ?, ?, ?)', now, e.n, e.p, e.r, device, JSON.stringify(e.d));
      this.todayCount += 1;
      saved += 1;
    }
    return saved;
  }

  authLocked() {
    const since = Date.now() - AUTH_WINDOW_MS;
    return this.sql.exec('SELECT COUNT(*) AS c FROM auth_fail WHERE ts >= ?', since).one().c >= AUTH_MAX_FAILS;
  }

  authFail() {
    const now = Date.now();
    this.sql.exec('DELETE FROM auth_fail WHERE ts < ?', now - AUTH_WINDOW_MS);
    this.sql.exec('INSERT INTO auth_fail (ts) VALUES (?)', now);
  }

  /** 최근 days 일의 집계. 로그를 한 번만 훑어 전부 계산한다 */
  stats(days) {
    const now = Date.now();
    const to = kstDay(now);
    const from = addDays(to, -(days - 1));
    const dayList = [];
    for (let i = 0; i < days; i += 1) dayList.push(addDays(from, i));
    const daily = new Map(dayList.map((d) => [d, { day: d, page_view: 0, deal_click: 0, outbound_click: 0, affiliate_click: 0 }]));
    const hours = Array.from({ length: 24 }, () => 0);
    const totals = { events: 0, page_view: 0, deal_click: 0, outbound_click: 0, affiliate_click: 0, ad_view: 0, search: 0, done_toggle: 0, save_toggle: 0 };
    const maps = {
      pages: new Map(),
      pageTypes: new Map(),
      referrers: new Map(),
      devices: new Map(),
      buttons: new Map(),
      navs: new Map(),
      outHosts: new Map(),
      affiliates: new Map(),
      searches: new Map(),
      faqs: new Map(),
      errors: new Map(),
    };
    const deals = new Map(); // id → { views, clicks, outbound, done, saved }
    const deal = (id) => {
      if (!Number.isFinite(id)) return null;
      if (!deals.has(id)) deals.set(id, { id, views: 0, clicks: 0, outbound: 0, done: 0, saved: 0 });
      return deals.get(id);
    };
    const STAY_ORDER = ['10초 미만', '10~30초', '30~60초', '1~3분', '3~10분', '10분 이상'];
    const stays = new Map(STAY_ORDER.map((k) => [k, 0]));
    let leaveN = 0;
    let scrollSum = 0;
    const recent = [];

    const start = this.sql.exec('SELECT MIN(first_id) AS id FROM day WHERE d >= ?', from).one().id;
    if (start) {
      for (const row of this.sql.exec('SELECT id, ts, n, p, r, dv, d FROM ev WHERE id >= ? ORDER BY id DESC', start)) {
        let d = {};
        try {
          d = JSON.parse(row.d);
        } catch {}
        const day = kstDay(row.ts);
        const slot = daily.get(day);
        totals.events += 1;
        if (row.n in totals) totals[row.n] += 1;
        if (slot && row.n in slot) slot[row.n] += 1;
        if (recent.length < 200) recent.push({ ts: row.ts, n: row.n, p: row.p, dv: row.dv, d });

        switch (row.n) {
          case 'page_view': {
            bump(maps.pages, row.p);
            bump(maps.pageTypes, d.page_type);
            bump(maps.devices, row.dv);
            bump(maps.referrers, d.referrer_host || (row.r ? '' : '직접 방문·알 수 없음'));
            hours[new Date(row.ts + 9 * 3600_000).getUTCHours()] += 1;
            const x = deal(Number(d.item_id));
            if (x && row.p.startsWith('/deal/')) x.views += 1;
            break;
          }
          case 'deal_click': {
            const x = deal(Number(d.item_id));
            if (x) x.clicks += 1;
            break;
          }
          case 'outbound_click': {
            bump(maps.outHosts, d.link_host || d.link_kind);
            const x = deal(Number(d.item_id));
            if (x) x.outbound += 1;
            break;
          }
          case 'affiliate_click':
            bump(maps.affiliates, d.offer_id ? `${d.offer_id} (${d.network || 'direct'})` : d.link_host);
            break;
          case 'button_click':
            bump(maps.buttons, `${d.label || d.button_key || '?'}${d.state ? ` · ${d.state === 'on' ? '켬' : '끔'}` : ''}`);
            break;
          case 'nav_click':
            bump(maps.navs, d.link_path);
            break;
          case 'search':
            bump(maps.searches, d.search_term);
            break;
          case 'faq_open':
            bump(maps.faqs, d.label);
            break;
          case 'done_toggle':
          case 'save_toggle': {
            const x = deal(Number(d.item_id));
            if (x && d.state !== 'off' && d.state !== 'false') x[row.n === 'done_toggle' ? 'done' : 'saved'] += 1;
            break;
          }
          case 'page_leave':
            if (stays.has(d.stay)) {
              stays.set(d.stay, stays.get(d.stay) + 1);
              leaveN += 1;
              scrollSum += Number(d.max_scroll) || 0;
            }
            break;
          case 'js_error':
            bump(maps.errors, `${d.message || '?'} — ${d.file || '?'}:${d.line || '?'}`);
            break;
          default:
        }
      }
    }

    return {
      range: { days, from, to },
      generatedAt: now,
      keepDays: LOG_KEEP_DAYS,
      capHit: this.today === to && this.todayCount >= DAILY_CAP,
      totals,
      stay: { samples: leaveN, avgScroll: leaveN ? Math.round(scrollSum / leaveN) : 0, buckets: STAY_ORDER.map((key) => ({ key, n: stays.get(key) })) },
      daily: [...daily.values()],
      hours,
      deals: [...deals.values()].sort((a, b) => b.views + b.clicks + b.outbound - (a.views + a.clicks + a.outbound)).slice(0, 40),
      pages: top(maps.pages, 30),
      pageTypes: top(maps.pageTypes, 12),
      referrers: top(maps.referrers, 20),
      devices: top(maps.devices, 5),
      buttons: top(maps.buttons, 30),
      navs: top(maps.navs, 20),
      outHosts: top(maps.outHosts, 20),
      affiliates: top(maps.affiliates, 20),
      searches: top(maps.searches, 30),
      faqs: top(maps.faqs, 15),
      errors: top(maps.errors, 15),
      recent,
    };
  }
}
