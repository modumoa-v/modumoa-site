#!/usr/bin/env node
/**
 * 방문 로그를 이 PC 로 내려받아, 이 PC 안에서만 본다.
 *
 *   npm run logs            내려받기 + 조회 화면 열기
 *   npm run logs:pull       내려받기만                     (node tools/logs.mjs pull)
 *   npm run logs:view       조회 화면만                    (node tools/logs.mjs view)
 *   npm run logs:serve      조회 화면 + 주기적으로 자동 내려받기 (node tools/logs.mjs serve)
 *
 *   node tools/logs.mjs check-done    서버의 완료 번호 목록이 몇 건인지 확인 (읽기만)
 *   node tools/logs.mjs push-done     표준 입력의 {"ids":[1,2,3]} 을 서버 완료 목록에 더한다 (저장된 키가 있어야 한다)
 *   내려받을 때마다 서버의 완료 번호 목록(completed_ids)을 .logs/completed.json 에 적어 둔다 — 형식은 DATA.md 의 「기록 연동」
 *
 * 구조
 *   - 사이트(Cloudflare)에는 로그가 쌓이기만 한다. 웹에는 관리자 화면이 없다.
 *   - pull 은 /api/pull 에서 "마지막으로 받은 번호 다음부터"만 받아 .logs/events.ndjson 에 덧붙인다.
 *   - view·serve 는 그 파일을 읽어 http://127.0.0.1:4390 에서만 화면을 띄운다 (다른 기기에서는 열리지 않는다).
 *   - serve 는 창 없이 띄워 두는 용도다. 절대 입력을 기다리지 않고, 저장된 키가 있을 때만 자동으로 내려받는다.
 *   - .logs/ 는 저장소에 올라가지 않는다 (.gitignore).
 *
 * 옵션
 *   --site <주소>     내려받을 사이트 (기본: 환경변수 MODUMOA_SITE → astro.config.mjs 의 기본 주소)
 *   --remember        입력한 키를 .logs/key 에 저장해 다음부터 묻지 않는다 (내려받기에 성공했을 때만 저장)
 *   --keep-days <n>   이 PC 에 보관할 기간 (기본 90일, 지난 줄은 지운다)
 *   --reset           받아 둔 로그를 지우고 처음부터 다시 받는다 (pull 에서만)
 *   --port <n>        조회 화면 포트 (기본 4390)
 *   --no-open         브라우저를 자동으로 열지 않는다
 *   --interval <분>   serve 가 자동으로 내려받는 간격 (기본 10분)
 *
 * 키 (Cloudflare 에 Secret 으로 넣은 ADMIN_PASSWORD 와 같은 값)
 *   환경변수 MODUMOA_KEY → .logs/key 파일 → 터미널에서 직접 입력(글자는 보이지 않는다, pull 에서만) 순으로 찾는다.
 *   키는 화면에 찍지 않는다. 한 번 틀리면 그 IP 는 1시간 동안 잠기므로, 틀렸다는 응답을 받으면 자동 내려받기를 멈춘다.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { execFile, execFileSync, spawn } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIR = resolve(root, '.logs');
const EVENTS = resolve(DIR, 'events.ndjson');
const STATE = resolve(DIR, 'state.json');
const COMPLETIONS = resolve(DIR, 'completed.json');
const KEYFILE = resolve(DIR, 'key');
const SETTINGS = resolve(DIR, 'settings.json');
const VIEWER = resolve(root, 'tools/log-viewer.html');

const DEFAULT_KEEP_DAYS = 90;
const DEFAULT_PORT = 4390;
const DEFAULT_INTERVAL_MIN = 10;
const PAGE_LIMIT = 5000;
/** 서버가 틀린 키를 낸 IP 를 잠그는 시간보다 조금 길게 — 이 동안은 같은 키로 다시 시도하지 않는다 */
const RETRY_AFTER_DENIED_MS = 61 * 60 * 1000;

// ── 인자 ───────────────────────────────────────────────────────────────────
const argv = process.argv.slice(2);
const command = argv.find((a) => !a.startsWith('-')) || 'help';
const flag = (name) => argv.includes(`--${name}`);
const option = (name) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : undefined;
};

const readJson = (file, fallback) => {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
};
const writeJson = (file, value) => {
  mkdirSync(DIR, { recursive: true });
  writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
};

function defaultSite() {
  try {
    const m = readFileSync(resolve(root, 'astro.config.mjs'), 'utf8').match(/const DEFAULT_SITE = '([^']+)'/);
    if (m) return m[1];
  } catch {}
  return '';
}
function siteUrl() {
  const raw = option('site') || process.env.MODUMOA_SITE || process.env.SITE_URL || defaultSite();
  if (!raw) throw new Error('사이트 주소를 알 수 없습니다. --site https://… 로 알려 주세요.');
  const u = new URL(raw);
  const local = u.hostname === '127.0.0.1' || u.hostname === 'localhost';
  if (u.protocol !== 'https:' && !local) throw new Error('키를 보내는 주소는 https 여야 합니다.');
  return u.origin;
}

// ── 키 ─────────────────────────────────────────────────────────────────────
/** 입력을 기다리지 않고 얻을 수 있는 키 (환경변수 → .logs/key). 없으면 null */
function storedKey() {
  if (process.env.MODUMOA_KEY) return { key: process.env.MODUMOA_KEY, from: 'env', sig: `env:${process.env.MODUMOA_KEY.length}` };
  try {
    const saved = readFileSync(KEYFILE, 'utf8').trim();
    if (saved) return { key: saved, from: 'file', sig: `file:${statSync(KEYFILE).mtimeMs}` };
  } catch {}
  return null;
}
/** 터미널에서 글자를 보이지 않게 입력받는다 */
function askHidden(question) {
  return new Promise((done, fail) => {
    const input = process.stdin;
    if (!input.isTTY) return fail(new Error('키를 입력받을 수 없는 환경입니다. 터미널 창에서 직접 실행하거나, 환경변수 MODUMOA_KEY 또는 .logs/key 파일을 쓰세요.'));
    process.stdout.write(question);
    let value = '';
    input.setRawMode(true);
    input.resume();
    input.setEncoding('utf8');
    const onData = (chunk) => {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n') {
          input.setRawMode(false);
          input.pause();
          input.removeListener('data', onData);
          process.stdout.write('\n');
          return done(value);
        }
        if (ch === '\u0003') {
          input.setRawMode(false);
          process.stdout.write('\n');
          process.exit(130);
        }
        if (ch === '\u0008' || ch === '\u007f') value = value.slice(0, -1);
        else if (ch >= ' ') value += ch;
      }
      return undefined;
    };
    input.on('data', onData);
    return undefined;
  });
}

// ── 내려받기 ───────────────────────────────────────────────────────────────
const DENIED_HELP = [
  '내려받지 못했습니다 (없는 주소로 응답).',
  '  다음 중 하나입니다.',
  '  · 키가 틀렸습니다.',
  '  · 직전에 키를 틀려서 이 IP 가 1시간 동안 잠긴 상태입니다. (잠긴 동안에는 맞는 키도 통하지 않습니다)',
  '  · Cloudflare 에 ADMIN_PASSWORD 가 Secret 으로 설정되지 않았거나 12자 미만입니다.',
  '  · 새 서버 코드가 아직 배포되지 않았습니다.',
].join('\n');

function validIds(ids) {
  return Array.isArray(ids) && ids.every(id => Number.isSafeInteger(id) && id > 0);
}

function saveCompletions(ids) {
  if (validIds(ids)) writeJson(COMPLETIONS, { v: 1, saved: [], done: ids });
}

// Never pass an operator key through command line arguments or the browser.
async function pushDone(readOnly = false) {
  const site = 'https://modumoai.com';
  const auth = storedKey();
  if (!auth || auth.key.length < 12) throw new Error('관리자 인증 설정이 필요합니다.');
  const ids = readOnly ? [] : JSON.parse(readFileSync(0, 'utf8')).ids;
  if (!validIds(ids) || (!readOnly && !ids.length)) throw new Error('행사 번호를 확인하세요.');
  const headers = { Authorization: `Bearer ${auth.key}`, Accept: 'application/json' };
  const request = async (path, init = {}) => {
    const res = await fetch(site + path, { ...init, redirect: 'error', signal: AbortSignal.timeout(20000),
      headers: { ...headers, ...init.headers } });
    if ([401,403,404].includes(res.status)) {
      process.exitCode = 3;
      throw new Error('관리자 연결 또는 배포 확인이 필요합니다. 자동 전송을 중단합니다.');
    }
    if (!res.ok) throw new Error('완료 번호 동기화 실패 ' + res.status);
    return res.json();
  };
  const pull = async () => {
    // Ask only for the completion list. Do not ingest or move the traffic cursor.
    const body = await request('/api/pull?after=9007199254740991&limit=1');
    if (!validIds(body.completed_ids)) throw new Error('완료 목록을 지원하는 Worker 배포가 필요합니다.');
    return new Set(body.completed_ids);
  };
  let remote = await pull();
  if (readOnly) {
    console.log(JSON.stringify({ total: remote.size }));
    return;
  }
  const missing = [...new Set(ids)].filter(id => !remote.has(id));
  for (let i = 0; i < missing.length; i += 500) {
    await request('/api/completions', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: missing.slice(i, i + 500) }) });
  }
  if (missing.length) remote = await pull();
  if (!ids.every(id => remote.has(id))) throw new Error('서버 완료 목록 재검증 실패');
  saveCompletions([...remote]);
  console.log(JSON.stringify({ confirmed: ids.length, added: missing.length, total: remote.size }));
}

let pulling = false;
/**
 * 마지막으로 받은 번호 다음부터 끝까지 받는다. 입력을 기다리지 않는다.
 * @returns {{ status: 'ok' | 'denied' | 'error' | 'busy', total: number, lastId: number, message?: string }}
 */
/**
 * 저장소(Durable Object)가 멈췄는지. 멈추면 맞는 키에도 404 가 오므로 키가 틀린 것과 구분한다.
 * 많이 본 이벤트 주소는 저장소에 닿지 못했을 때만 no-store 로 답한다 (worker/index.js 의 handlePopular).
 */
async function storeDown(site) {
  try {
    const res = await fetch(`${site}/api/popular`);
    return res.ok && /no-store/.test(res.headers.get('cache-control') || '');
  } catch {
    return false;
  }
}
const DOWN_TEXT = 'Cloudflare 무료 하루 한도를 넘겨 기록 저장소가 멈춰 있습니다. 오전 9시에 풀리면 자동으로 다시 받습니다. 사이트는 정상입니다.';

async function pullOnce(site, key, keepDays = DEFAULT_KEEP_DAYS) {
  if (pulling) return { status: 'busy', total: 0, lastId: 0 };
  pulling = true;
  try {
    mkdirSync(DIR, { recursive: true });
    const state = readJson(STATE, {});
    if (state.site && state.site !== site) {
      return { status: 'error', total: 0, lastId: 0, message: `받아 둔 로그는 ${state.site} 의 것입니다. 다른 사이트(${site})에서 받으려면 pull --reset 을 실행하세요.` };
    }
    let after = Number(state.lastId) || 0;
    let total = 0;
    for (let round = 0; round < 400; round += 1) {
      const res = await fetch(`${site}/api/pull?after=${after}&limit=${PAGE_LIMIT}`, {
        headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' },
        redirect: 'manual',
      });
      if (res.status === 404) return { status: (await storeDown(site)) ? 'down' : 'denied', total, lastId: after };
      if (!res.ok || !(res.headers.get('content-type') || '').includes('application/json')) {
        return { status: 'error', total, lastId: after, message: `내려받지 못했습니다 (응답 ${res.status}).` };
      }
      const body = await res.json();
      saveCompletions(body.completed_ids);
      const rows = Array.isArray(body.rows) ? body.rows : [];
      if (rows.length) {
        appendFileSync(EVENTS, `${rows.map((r) => JSON.stringify(r)).join('\n')}\n`, 'utf8');
        total += rows.length;
        after = Number(body.next) || rows[rows.length - 1].id;
        writeJson(STATE, { ...readJson(STATE, {}), site, lastId: after, pulledAt: Date.now(), serverKeepDays: body.keepDays });
      }
      if (!body.more) break;
    }
    writeJson(STATE, { ...readJson(STATE, {}), site, lastId: after, pulledAt: Date.now() });
    const pruned = prune(keepDays);
    return { status: 'ok', total, lastId: after, pruned };
  } catch (err) {
    return { status: 'error', total: 0, lastId: 0, message: `사이트에 연결하지 못했습니다 (${err && err.message ? err.message : err}).` };
  } finally {
    pulling = false;
  }
}

/** 보관 기간이 지난 줄을 지운다. 지운 줄 수를 돌려준다 */
function prune(keepDays) {
  if (!existsSync(EVENTS)) return 0;
  const cutoff = Date.now() - keepDays * 86400_000;
  const lines = readFileSync(EVENTS, 'utf8').split('\n').filter(Boolean);
  const kept = lines.filter((line) => {
    const m = line.match(/"ts":(\d+)/);
    return !m || Number(m[1]) >= cutoff;
  });
  if (kept.length === lines.length) return 0;
  writeFileSync(EVENTS, kept.length ? `${kept.join('\n')}\n` : '', 'utf8');
  return lines.length - kept.length;
}

/** 명령줄의 pull — 저장된 키가 없으면 터미널에서 묻는다 */
async function pullCommand() {
  const site = siteUrl();
  if (flag('reset')) {
    rmSync(EVENTS, { force: true });
    rmSync(STATE, { force: true });
    console.log('[logs] 받아 둔 로그를 지웠습니다. 처음부터 다시 받습니다.');
  }
  let found = storedKey();
  if (!found) {
    const typed = (await askHidden('내려받기 키 (Cloudflare 의 ADMIN_PASSWORD, 입력한 글자는 보이지 않습니다): ')).trim();
    if (!typed) throw new Error('키가 비어 있습니다.');
    found = { key: typed, from: 'prompt' };
  }
  const out = await pullOnce(site, found.key, Number(option('keep-days')) || DEFAULT_KEEP_DAYS);
  if (out.status === 'denied') {
    console.error(`[logs] ${DENIED_HELP}`);
    process.exit(1);
  }
  if (out.status !== 'ok') throw new Error(out.message || '내려받지 못했습니다.');
  if (flag('remember') && found.from === 'prompt') {
    mkdirSync(DIR, { recursive: true });
    writeFileSync(KEYFILE, `${found.key}\n`, { encoding: 'utf8', mode: 0o600 });
    console.log('[logs] 키를 .logs/key 에 저장했습니다. 이 PC 계정을 쓰는 사람은 이 파일을 읽을 수 있습니다.');
  }
  console.log(`[logs] 새로 받은 로그 ${out.total.toLocaleString('ko-KR')}건 (마지막 번호 ${out.lastId})${out.pruned ? ` · 보관 기간이 지난 ${out.pruned.toLocaleString('ko-KR')}건 정리` : ''}`);
}

// ── 집계 ───────────────────────────────────────────────────────────────────
const kstDay = (ms) => new Date(ms + 9 * 3600_000).toISOString().slice(0, 10);
const addDays = (day, n) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};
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

const GUESS_HOME = '즐겨찾기·주소 입력 (추정)';
const GUESS_LINK = '공유·저장한 링크 (추정)';
const INNER = '사이트 안에서 새 탭';
const APP = '홈 화면에 추가한 앱';
export const CHANNELS = ['검색', 'SNS·메신저', '다른 사이트', '캠페인 링크', APP, GUESS_HOME, GUESS_LINK, INNER];
const CLICK_SOCIAL = new Set(['facebook', 'instagram', 'tiktok', 'x']);
/** 우리 사이트 주소 — 들어온 곳이 여기면 사이트 안에서 새 탭으로 연 것이다 */
const OWN_HOST = /^(www\.)?modumoai\.com$/;
const SOCIAL =
  /(^|\.)(instagram\.com|facebook\.com|fb\.com|fb\.me|t\.co|x\.com|twitter\.com|kakao\.com|kakaocorp\.com|youtube\.com|youtu\.be|band\.us|threads\.net|threads\.com|tiktok\.com|t\.me|telegram\.org|line\.me|linkedin\.com|pinterest\.[a-z.]+|blog\.naver\.com|cafe\.naver\.com)$/;
const SEARCH = /(^|\.)(naver|google|daum|bing|zum|nate|yahoo|duckduckgo)\.[a-z.]+$/;
/**
 * 방문의 첫 화면 기록으로 유입 채널을 정한다.
 * 브라우저가 들어온 곳을 알려 주지 않은 방문은 첫 화면과 남은 단서로 나누고 「추정」이라고 밝힌다.
 * @param d   기록의 항목
 * @param row 기록 한 줄 (첫 화면 주소 p · 들어온 곳 r)
 */
export function channelOf(d = {}, row = {}) {
  if (d.utm_source || d.utm_medium || d.utm_campaign) return '캠페인 링크';
  const host = String(d.referrer_host || '').toLowerCase();
  if (host) {
    // 네이버 블로그·카페는 검색이 아니라 공유로 본다
    if (SOCIAL.test(host)) return 'SNS·메신저';
    if (SEARCH.test(host)) return '검색';
    return '다른 사이트';
  }
  // 들어온 곳은 없지만 앱 안에서 열렸으면 그 앱에서 공유된 링크로 본다
  if (/앱$/.test(String(d._br || ''))) return 'SNS·메신저';
  if (d.click_src) return CLICK_SOCIAL.has(d.click_src) ? 'SNS·메신저' : '캠페인 링크';
  if (d.inner === 'y' || OWN_HOST.test(String(row.r || ''))) return INNER;
  if (d.display_mode === 'standalone') return APP;
  return !row.p || row.p === '/' ? GUESS_HOME : GUESS_LINK;
}

/** 기기 — 아이패드는 자신을 맥으로 소개하므로 터치 여부로 바로잡는다 */
export const deviceKind = (dv, d = {}) => (dv === 'desktop' && d._os === 'macOS' && d.touch === 'y' ? 'tablet' : dv);

/** 지역 표시 — 시·도와 도시 이름이 같으면(서울 등) 한 번만 적는다 */
const placeOf = (d) => {
  const area = String(d._area || '');
  const city = String(d._city || '');
  return city && !area.endsWith(city) ? `${area} ${city}`.trim() : area;
};

const stateLabel = (v) => (v === 'on' || v === 'true' || v === true ? '켬' : v === 'off' || v === 'false' || v === false ? '끔' : '');
/** 방문 목록의 동작 한 줄 */
function stepText(row) {
  const d = row.d || {};
  switch (row.n) {
    case 'page_view':
      return '';
    case 'deal_click':
      return d.link_path || '';
    case 'outbound_click':
      return d.link_host || d.link_kind || '';
    case 'affiliate_click':
      return d.offer_id ? `${d.offer_id}${d.network ? ` (${d.network})` : ''}` : d.link_host || '';
    case 'nav_click':
      return [d.label, d.link_path].filter(Boolean).join(' → ');
    case 'button_click':
      return `${d.label || d.button_key || ''}${d.state ? ` · ${stateLabel(d.state)}` : ''}`;
    case 'search':
      return d.search_term ? `"${d.search_term}"` : '';
    case 'faq_open':
      return d.label || '';
    case 'done_toggle':
    case 'save_toggle':
      return stateLabel(d.state);
    case 'page_leave':
      return [d.sec !== undefined ? `${d.sec}초` : d.stay, d.max_scroll !== undefined ? `${d.max_scroll}%까지 봄` : '', d.seen_n ? `이벤트 ${d.seen_n}개 봄` : '', d.clicks ? `${d.clicks}번 누름` : ''].filter(Boolean).join(' · ');
    case 'page_return':
      return `${d.after || ''} · ${d.away || ''}`;
    case 'dead_click':
      return `${d.label || ''} — ${d.section || ''}`;
    case 'copy':
      return d.section || '';
    case 'search_empty':
      return `"${d.search_term || ''}"`;
    case 'js_error':
      return `${d.message || ''} — ${d.file || ''}:${d.line || ''}`;
    case 'input_use':
      return [d.field, d.value].filter(Boolean).join(' = ');
    default:
      return Object.entries(d)
        .filter(([k]) => k !== 'page_type')
        .map(([k, v]) => `${k}=${v}`)
        .join('  ');
  }
}

// ── 자동 접속(봇) 판정 ─────────────────────────────────────────────────────
/**
 * 데이터센터·클라우드 망 이름 — 사람이 집·회사·휴대폰에서 쓰는 망이 아닌 곳.
 * Cloudflare 가 알려 주는 망 이름(_org)에 이 낱말이 있으면 자동 접속으로 의심한다. 필요하면 여기에 더한다.
 */
export const DATACENTER_ORGS = [
  // 위치는 한국인데 통신사가 해외로 잡히는 우회 접속. 2026-12-26 부터 늘었고 화면·브라우저가 거의 똑같으며 완료·찜을 누른 적이 없다
  'Sky UK', 'Code200', 'GTT Communications', 'Improvizus', 'Subnet Digital', 'Gameserverkings', 'Wired ISP',
  'google', 'amazon', 'aws', 'microsoft', 'azure', 'digitalocean', 'ovh', 'hetzner', 'alibaba', 'aliyun', 'tencent', 'oracle',
  'linode', 'akamai', 'vultr', 'choopa', 'contabo', 'leaseweb', 'scaleway', 'cloudflare', 'fastly', 'm247', 'datacamp', 'cdn77',
  'hostinger', 'ionos', 'rackspace', 'softlayer', 'huawei cloud', 'baidu', 'upcloud', 'kamatera', 'colocrossing', 'psychz',
  'quadranet', 'zenlayer', 'gcore', 'g-core', 'clouvider', 'datapacket', 'worldstream', 'netcup', 'hosting', 'datacenter', 'data center',
  'server', 'cloud', 'vps', 'colo', 'egihosting',
  // 인터넷 전체를 훑는 보안 점검 업체
  'palo alto networks', 'fortinet', 'censys', 'shodan',
];
const DATACENTER = new RegExp(`(^|[^a-z])(${DATACENTER_ORGS.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'i');
/** 자동화 도구가 남기는 User-Agent 낱말 (서버가 이미 거르는 것 밖의 것까지) */
const BOT_UA = /headless|bot\b|bot\/|crawl|spider|python|curl|wget|scrapy|phantom|selenium|puppeteer|playwright|lighthouse|pagespeed|gtmetrix|pingdom|uptime|http-?client|okhttp|go-http|java\/|axios|node-fetch|libwww|preview|-user\//i;
/** 한 화면만 열고 떠난 기록이 없는 방문을 의심하기까지 기다리는 시간 (아직 보고 있는 방문을 의심하지 않기 위해) */
const QUIET_MS = 30 * 60 * 1000;
/** 같은 곳에서 연 탭들을 한 방문으로 잇는 간격 */
const JOIN_GAP_MS = 30 * 60 * 1000;

/**
 * 방문 한 건이 자동 접속인지 판정한다.
 * 강한 근거 하나, 또는 약한 근거 둘 이상이면 자동 접속으로 본다. 근거는 화면에 그대로 보여 준다.
 * @returns {{ bot: boolean, why: string[] }}
 */
export function judgeVisit(v, now = Date.now()) {
  const strong = [];
  const weak = [];
  if (v.org && DATACENTER.test(v.org)) strong.push(`데이터센터 망 (${v.org})`);
  if (v.ua && BOT_UA.test(v.ua)) strong.push('자동화 도구 User-Agent');
  if (v.pages > 0 && !v.lang) weak.push('언어 설정 없음');
  if (v.pages <= 1 && !v.leaves && !v.actions && now - v.end > QUIET_MS) weak.push('한 화면만 열고 떠난 기록 없음');
  if (v.vp && /^(800x600|1000x800|1300x700)$/.test(v.vp) && v.dv === 'desktop' && v.os === 'Linux') weak.push('자동화 도구의 기본 화면 크기');
  if (v.os === 'Linux' && v.dv === 'desktop' && !/^ko/.test(v.lang || '')) weak.push('Linux PC · 한국어 아님');
  return { bot: strong.length > 0 || weak.length >= 2, why: [...strong, ...weak] };
}

const STAY_ORDER = ['10초 미만', '10~30초', '30~60초', '1~3분', '3~10분', '10분 이상'];
/** 머문 시간 구간의 대푯값(초) — 화면별 평균을 어림하는 데 쓴다 */
const STAY_SECONDS = { '10초 미만': 5, '10~30초': 20, '30~60초': 45, '1~3분': 110, '3~10분': 360, '10분 이상': 720 };
/** 작은 값부터 늘어놓은 배열에서 q 분위 (0~1) */
const quantile = (sorted, q) => {
  if (!sorted.length) return null;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return Math.round(sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo));
};
const PERF_KEYS = ['ttfb', 'fcp', 'lcp', 'load', 'cls'];
const perfBucket = () => Object.fromEntries(PERF_KEYS.map((k) => [k, []]));
const perfSummary = (key, b) => {
  const out = { key, n: Math.max(...PERF_KEYS.map((k) => b[k].length), 0) };
  for (const k of PERF_KEYS) {
    const sorted = b[k].slice().sort((x, y) => x - y);
    out[k] = { n: sorted.length, p50: quantile(sorted, 0.5), p75: quantile(sorted, 0.75) };
  }
  return out;
};

/** 이벤트 참여처로 나간 클릭 — 이벤트 번호가 붙은 원문 링크만. 파킹통장·카드·문의 같은 다른 외부 링크에는 번호가 없다 */
const isJoin = (row) => row.n === 'outbound_click' && Number(row.d?.item_id) > 0;

/**
 * 로그 줄 목록으로 집계를 만든다.
 * @param rows  { id, ts, n, p, r, dv, s, ip, d } 의 배열 (번호 오름차순)
 * @param opts  { days, myIps, exclude, noBots }
 */
export function computeStats(rows, opts = {}) {
  const days = Math.min(400, Math.max(1, Number(opts.days) || 7));
  const myIps = new Set(opts.myIps || []);
  const exclude = Boolean(opts.exclude);
  const noBots = Boolean(opts.noBots);
  const now = Date.now();
  const to = kstDay(now);
  const from = addDays(to, -(days - 1));
  const startMs = Date.parse(`${from}T00:00:00+09:00`);
  const dayList = [];
  for (let i = 0; i < days; i += 1) dayList.push(addDays(from, i));
  const daily = new Map(dayList.map((d) => [d, { day: d, people: 0, fresh: 0, again: 0, bots: 0, page_view: 0, visits: 0, deal_click: 0, outbound_click: 0, affiliate_click: 0 }]));
  const hours = Array.from({ length: 24 }, () => 0);
  const totals = { events: 0, page_view: 0, deal_click: 0, outbound_click: 0, join_click: 0, other_click: 0, affiliate_click: 0, ad_view: 0, search: 0, done_toggle: 0, save_toggle: 0 };
  const seenOnce = new Set();
  const names = ['setups', 'pages', 'articles', 'places', 'pageTypes', 'referrers', 'devices', 'refPaths', 'keywords', 'landings', 'campaigns', 'areas', 'cities', 'orgs', 'browsers', 'oses', 'screens', 'visitors', 'langs', 'depth', 'buttons', 'navs', 'outHosts', 'affiliates', 'searches', 'faqs', 'errors', 'viewports', 'dprs', 'darks', 'conns', 'touches', 'tzs', 'protos', 'exits', 'emptySearches', 'deadClicks', 'copies', 'returns', 'firstClicks'];
  const maps = Object.fromEntries(names.map((k) => [k, new Map()]));
  const channels = new Map(CHANNELS.map((k) => [k, 0]));
  const offers = new Map();
  const offer = (id) => {
    if (!id) return null;
    const k = String(id);
    if (!offers.has(k)) offers.set(k, { id: k, network: '', views: 0, clicks: 0 });
    return offers.get(k);
  };
  const adSlots = new Map();
  const deals = new Map();
  const deal = (id) => {
    if (!Number.isFinite(id)) return null;
    if (!deals.has(id)) deals.set(id, { id, seen: 0, views: 0, clicks: 0, outbound: 0, done: 0, saved: 0 });
    return deals.get(id);
  };
  const stays = new Map(STAY_ORDER.map((k) => [k, 0]));
  let leaveN = 0;
  let scrollSum = 0;
  const pageStay = new Map(); // 화면 → { n, sec, scroll }
  const perfAll = perfBucket();
  const perfByType = new Map();
  const perfByDevice = new Map();
  let perfN = 0;

  // ── 1차: 방문 단위로 모아 자동 접속을 먼저 가려낸다 (집계에서 뺄 수 있게) ──
  const visits = new Map(); // 탭 방문 번호 → 방문 한 건
  const ipOrg = new Map(); // IP → 망 이름 (방문 번호가 없는 옛 기록을 판정할 때)
  for (const row of rows) {
    if (!row || row.ts < startMs) continue;
    const d = row.d || {};
    const ip = row.ip || '';
    if (row.n === 'page_view' && ip && d._org) ipOrg.set(ip, d._org);
    if (!row.s) continue;
    let v = visits.get(row.s);
    if (!v) {
      v = { s: row.s, start: row.ts, end: row.ts, ip, mine: myIps.has(ip), dv: row.dv, area: '', org: '', br: '', os: '', visitor: '', channel: '', ref: '', kw: '', utm: '', landing: '', exit: '', pages: 0, actions: 0, leaves: 0, steps: [], more: 0, ua: '', asn: 0, tz: '', proto: '', vp: '', dpr: 0, dark: '', conn: '', touch: '', lang: '' };
      visits.set(row.s, v);
    }
    v.start = Math.min(v.start, row.ts);
    v.end = Math.max(v.end, row.ts);
    if (row.n === 'page_view') {
      v.pages += 1;
      v.exit = row.p;
      v.dv = deviceKind(row.dv, d);
      if (d._area) v.area = placeOf(d);
      if (d._org) v.org = d._org;
      if (d._br) v.br = d._br;
      if (d._os) v.os = d._os;
      if (d._ua) v.ua = String(d._ua);
      if (d._asn) v.asn = Number(d._asn) || 0;
      if (d._tz) v.tz = String(d._tz);
      if (d._proto) v.proto = String(d._proto);
      if (d.vp) v.vp = String(d.vp);
      if (d.dpr) v.dpr = Number(d.dpr) || 0;
      if (d.dark) v.dark = String(d.dark);
      if (d.conn) v.conn = String(d.conn);
      if (d.touch) v.touch = String(d.touch);
      if (d.lang) v.lang = String(d.lang);
    } else if (row.n === 'page_leave') {
      v.leaves += 1;
      if ((STAY_SECONDS[d.stay] || 0) > (v.staySec || 0)) {
        v.staySec = STAY_SECONDS[d.stay];
        v.stay = d.stay;
      }
    }
    else if (row.n !== 'ad_view' && row.n !== 'perf') v.actions += 1;
  }
  let botVisits = 0;
  for (const v of visits.values()) {
    const j = judgeVisit(v, now);
    v.bot = j.bot;
    v.why = j.why;
    if (j.bot) {
      botVisits += 1;
      const slot = daily.get(kstDay(v.start));
      if (slot && v.pages) slot.bots += 1;
    }
  }
  const botIps = new Set();
  for (const v of visits.values()) if (v.bot && v.ip) botIps.add(v.ip);
  const isBotRow = (row) => (row.s ? Boolean(visits.get(row.s)?.bot) : Boolean(row.ip && (botIps.has(row.ip) || DATACENTER.test(ipOrg.get(row.ip) || ''))));

  // ── 2차: 집계 ──
  let looseVisits = 0; // 방문 번호가 없는 옛 기록의 첫 화면 수
  const ips = new Map(); // IP → 그 IP 의 접속 요약
  let withoutIp = 0;
  let excluded = 0;
  let excludedBots = 0;
  let botEvents = 0;
  const shown = new Set(); // 집계에 들어간 방문

  for (const row of rows) {
    if (!row || row.ts < startMs) continue;
    const d = row.d || {};
    const ip = row.ip || '';
    const botRow = isBotRow(row);
    if (botRow) botEvents += 1;
    // IP 표는 내 접속·자동 접속을 빼기 전의 전체로 만든다 (어느 것이 누구 접속인지 가려 보려는 표이므로)
    if (ip) {
      if (!ips.has(ip)) ips.set(ip, { ip, events: 0, sids: new Set(), pages: 0, area: '', org: '', last: 0, bot: false });
      const x = ips.get(ip);
      x.events += 1;
      if (row.s) x.sids.add(row.s);
      if (botRow) x.bot = true;
      if (row.n === 'page_view') {
        x.pages += 1;
        if (d._area) x.area = placeOf(d);
        if (d._org) x.org = d._org;
      }
      x.last = Math.max(x.last, row.ts);
    } else withoutIp += 1;
    if (exclude && ip && myIps.has(ip)) {
      excluded += 1;
      continue;
    }
    if (noBots && botRow) {
      excludedBots += 1;
      continue;
    }

    const slot = daily.get(kstDay(row.ts));
    totals.events += 1;
    if (row.n in totals) totals[row.n] += 1;
    if (row.n === 'outbound_click') totals[isJoin(row) ? 'join_click' : 'other_click'] += 1;
    if (slot && row.n !== 'visits' && row.n in slot) slot[row.n] += 1;

    // 방문 단위로 묶기
    const visit = row.s ? visits.get(row.s) : null;
    if (visit) {
      if (!shown.has(visit.s)) {
        shown.add(visit.s);
        visit.seen = 0;
      }
      if (row.n !== 'ad_view' && row.n !== 'perf') {
        const item = Number(d.item_id);
        if (visit.steps.length < 60) visit.steps.push({ ts: row.ts, n: row.n, p: row.p, t: stepText(row), item: d.item_id !== undefined && Number.isFinite(item) ? item : undefined });
        else visit.more += 1;
      }
    }

    if (visit) {
      if (row.n === 'page_view' && row.p.startsWith('/deal/')) visit.sawDeal = true;
      else if (isJoin(row)) visit.joinedEvent = true;
      else if (row.n === 'outbound_click' || row.n === 'affiliate_click') visit.wentElsewhere = true;
      else if ((row.n === 'done_toggle' || row.n === 'save_toggle') && d.state !== 'off' && d.state !== 'false') visit.marked = true;
    }
    switch (row.n) {
      case 'page_view': {
        bump(maps.pages, row.p);
        // 글(가이드·오늘의 정리)과 그 밖의 화면은 한 방문이 여러 번 열어도 한 번으로 센다
        if (!row.p.startsWith('/deal/') && row.p !== '/' && !seenOnce.has(`${row.s}|${row.p}`)) {
          seenOnce.add(`${row.s}|${row.p}`);
          bump(/^\/(guides|daily)\/[^/]+\//.test(row.p) ? maps.articles : maps.places, row.p);
        }
        bump(maps.pageTypes, d.page_type);
        bump(maps.devices, deviceKind(row.dv, d));
        bump(maps.setups, [{ mobile: '모바일', tablet: '태블릿', desktop: 'PC' }[deviceKind(row.dv, d)] || row.dv, d._os, d._br].filter(Boolean).join(' · '));
        hours[new Date(row.ts + 9 * 3600_000).getUTCHours()] += 1;
        bump(maps.refPaths, d.ref_path);
        bump(maps.keywords, d.search_kw);
        bump(maps.browsers, d._br);
        bump(maps.oses, d._os);
        bump(maps.areas, d._area);
        bump(maps.cities, d._city ? placeOf(d) || d._city : '');
        bump(maps.orgs, d._org);
        bump(maps.screens, d.screen);
        bump(maps.langs, d.lang);
        bump(maps.viewports, d.vp);
        bump(maps.dprs, d.dpr ? `${d.dpr}배` : '');
        bump(maps.darks, d.dark === 'y' ? '다크 모드' : d.dark === 'n' ? '라이트 모드' : '');
        bump(maps.conns, d.conn);
        bump(maps.touches, d.touch === 'y' ? '터치 화면' : d.touch === 'n' ? '터치 없음' : '');
        bump(maps.tzs, d._tz);
        bump(maps.protos, d._proto);
        const utm = [d.utm_source, d.utm_medium, d.utm_campaign].filter(Boolean).join(' / ');
        if (utm) bump(maps.campaigns, utm);
        const isEntry = visit ? visit.seen === 0 : d.entry === 'y';
        // 들어온 경로: 방문의 첫 화면은 들어온 곳이 없으면 앱 이름이나 가려낸 종류로, 그 뒤 화면은 밖에서 돌아온 경우만 센다
        bump(maps.referrers, d.referrer_host || (isEntry ? (/앱$/.test(String(d._br || '')) ? `${d._br} 안에서 엶` : channelOf(d, row)) : ''));
        if (isEntry) {
          const ch = channelOf(d, row);
          if (!visit) looseVisits += 1;
          else {
            visit.channel = ch;
            visit.ref = d.ref_path || d.referrer_host || '';
            visit.kw = d.search_kw || '';
            visit.utm = utm;
            visit.landing = row.p;
            visit.visitor = d.visitor || '';
          }
        }
        if (visit) visit.seen += 1;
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
      case 'affiliate_click': {
        bump(maps.affiliates, d.offer_id ? `${d.offer_id} (${d.network || 'direct'})` : d.link_host);
        // 캠페인 카드가 아닌 제휴 링크(비교표의 공식 페이지 버튼)는 사이트 이름으로 묶는다
        const o = offer(d.offer_id || (d.link_host ? `링크: ${d.link_host}` : ''));
        if (o) {
          o.clicks += 1;
          if (d.network) o.network = String(d.network);
        }
        break;
      }
      case 'ad_view': {
        if (d.kind === 'affiliate') {
          const o = offer(d.placement);
          if (o) o.views += 1;
        } else bump(adSlots, d.placement);
        break;
      }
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
      case 'search_empty':
        bump(maps.emptySearches, d.search_term);
        break;
      case 'dead_click':
        bump(maps.deadClicks, `${d.label || '?'} — ${d.section || ''} (${d.page_type || ''})`);
        break;
      case 'copy':
        bump(maps.copies, `${d.section || '?'} (${d.page_type || ''})`);
        break;
      case 'page_return':
        bump(maps.returns, `${d.after || '다른 앱·탭'} → ${d.away || ''} 만에 돌아옴`);
        break;
      case 'page_leave':
        for (const id of new Set(String(d.seen || '').split(',').map(Number))) {
          const x = id ? deal(id) : null;
          if (x) x.seen += 1;
        }
        if (d.sec !== undefined) {
          const f = Number(d.first_click) || 0;
          bump(maps.firstClicks, !f ? '아무것도 안 누름' : f < 5 ? '5초 안' : f < 15 ? '5~15초' : f < 60 ? '15~60초' : '1분 뒤');
        }
        if (stays.has(d.stay)) {
          stays.set(d.stay, stays.get(d.stay) + 1);
          leaveN += 1;
          scrollSum += Number(d.max_scroll) || 0;
          if (!pageStay.has(row.p)) pageStay.set(row.p, { n: 0, sec: 0, scroll: 0 });
          const ps = pageStay.get(row.p);
          ps.n += 1;
          ps.sec += Number(d.sec) || STAY_SECONDS[d.stay] || 0;
          ps.scroll += Number(d.max_scroll) || 0;
        }
        break;
      case 'perf': {
        perfN += 1;
        const type = String(d.page_type || '기타');
        if (!perfByType.has(type)) perfByType.set(type, perfBucket());
        if (!perfByDevice.has(row.dv)) perfByDevice.set(row.dv, perfBucket());
        for (const k of PERF_KEYS) {
          const v = Number(d[k]);
          // cls 는 0 도 의미가 있는 값이다. 시간은 0 이면 재지 못한 것이다
          if (!Number.isFinite(v) || v < 0 || (k !== 'cls' && v === 0)) continue;
          perfAll[k].push(v);
          perfByType.get(type)[k].push(v);
          perfByDevice.get(row.dv)[k].push(v);
        }
        break;
      }
      case 'js_error':
        bump(maps.errors, `${d.message || '?'} — ${d.file || '?'}:${d.line || '?'}`);
        break;
      default:
    }
  }

  // 화면을 하나라도 본 탭 (방문 번호가 있는 것만)
  const list = [...visits.values()].filter((v) => shown.has(v.s));
  const withPages = list.filter((v) => v.seen > 0);
  /**
   * 탭 여러 개로 나눠 본 것을 한 방문으로 잇는다 — PC 에서 이벤트를 새 탭으로 하나씩 열면 탭마다 다른 방문으로 남아
   * 「한 화면만 보고 나감」이 부풀기 때문이다. 같은 IP·기기·브라우저가 30분 안에 이어서 연 것을 한 방문으로 본다.
   * (한 회사·학교처럼 IP 를 함께 쓰는 곳에서는 다른 사람이 합쳐질 수 있다)
   * 화면에 「방문」으로 적는 수는 모두 이 묶은 방문이다. 탭 기준 수치는 summary.tabs 에 따로 둔다.
   */
  const joined = [];
  const open = new Map();
  for (const v of [...withPages].sort((a, b) => a.start - b.start)) {
    const key = v.ip ? [v.ip, v.dv, v.os, v.br].join('|') : '';
    const last = key ? open.get(key) : undefined;
    if (last && v.start - last.end <= JOIN_GAP_MS) {
      if (v.end >= last.end) last.exit = v.exit;
      last.end = Math.max(last.end, v.end);
      last.seen += v.seen;
      last.tabs += 1;
      last.staySec = Math.max(last.staySec || 0, v.staySec || 0);
      last.visitor = last.visitor || v.visitor;
      for (const k of ['sawDeal', 'joinedEvent', 'wentElsewhere', 'marked']) last[k] = last[k] || v[k];
    } else {
      const one = { ...v, tabs: 1 };
      joined.push(one);
      if (key) open.set(key, one);
    }
  }
  const known = new Set();
  // 유입·첫 화면·재방문·날짜별 방문도 묶은 방문으로 센다 (들어온 경로는 처음 연 탭의 것)
  for (const v of joined) {
    channels.set(v.channel, (channels.get(v.channel) || 0) + 1);
    bump(maps.landings, v.landing);
    bump(maps.visitors, v.visitor);
    bump(maps.exits, v.exit);
    bump(maps.depth, v.seen >= 5 ? '5개 이상' : `${v.seen}개`);
    const slot = daily.get(kstDay(v.start));
    if (!slot) continue;
    slot.visits += 1;
    if (v.visitor === '재방문' || v.visitor === 'returning') slot.again += 1;
    else if (v.visitor) slot.fresh += 1;
    // 방문자 수: 그날 서로 다른 접속(IP·기기·브라우저). IP 가 없는 옛 기록은 방문마다 한 명으로 센다
    const who = `${slot.day}|${v.ip ? [v.ip, v.dv, v.os, v.br].join('|') : v.s}`;
    if (!known.has(who)) slot.people += 1;
    known.add(who);
  }
  /** 방문 묶음의 요약 — 맨 위 숫자와 아래 표가 같은 식을 쓴다 */
  const measure = (a) => {
    const pct = (f) => (a.length ? Math.round((a.filter(f).length / a.length) * 100) : null);
    // 2026-12-22 까지의 기록은 4초씩 모아 보낸 것이 한 시각으로 남아, 짧은 방문이 0초로 나온다. 떠날 때 남긴 구간(「10초 미만」 등)이 있으면
    // 그 대푯값으로 센다 — 빼 버리면 짧은 방문만 사라져 중앙값이 부풀려진다. 떠난 기록도 없으면 잴 수 없는 방문이다
    const guessed = a.filter((v) => v.end - v.start < 1000 && v.staySec > 0).length;
    const secs = a.map((v) => (v.end - v.start < 1000 ? v.staySec || 0 : Math.round((v.end - v.start) / 1000))).filter((n) => n > 0).sort((x, y) => x - y);
    return {
      n: a.length,
      pages: a.length ? Math.round((a.reduce((x, v) => x + v.seen, 0) / a.length) * 10) / 10 : null,
      seconds: quantile(secs, 0.5),
      timed: secs.length,
      guessed,
      bounce: pct((v) => v.seen === 1),
      deal: pct((v) => v.sawDeal),
      join: pct((v) => v.joinedEvent),
      joinN: a.filter((v) => v.joinedEvent).length,
      other: pct((v) => v.wentElsewhere),
      mark: pct((v) => v.marked),
    };
  };
  /** 하루씩의 핵심 숫자 (조회 화면 맨 위). 방문이 없는 날은 n 이 0 */
  const core = [...daily.keys()].map((day) => {
    const a = joined.filter((v) => kstDay(v.start) === day);
    const back = a.filter((v) => v.visitor === '재방문' || v.visitor === 'returning').length;
    const known = a.filter((v) => v.visitor).length;
    return { day, ...measure(a), back: known ? Math.round((back / known) * 100) : null };
  });
  /** 방문을 한 기준으로 묶어 얼마나 제대로 봤는지 견준다 */
  const compare = (keyOf) => {
    const groups = new Map();
    for (const v of joined) {
      const key = keyOf(v);
      if (!key) continue;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(v);
    }
    return [...groups.entries()]
      .map(([key, a]) => ({ key, share: Math.round((a.length / joined.length) * 100), ...measure(a) }))
      .sort((x, y) => y.n - x.n);
  };
  const quality = { byDevice: compare((v) => v.dv), byChannel: compare((v) => v.channel) };
  const visitorTotal = [...maps.visitors.values()].reduce((a, n) => a + n, 0);
  const summary = {
    ...measure(joined),
    returningRate: visitorTotal ? Math.round(((maps.visitors.get('returning') || maps.visitors.get('재방문') || 0) / visitorTotal) * 100) : null,
    tabs: measure(withPages),
    loose: looseVisits, // 방문 번호가 붙기 전의 옛 기록 — 묶을 수 없어 방문 수에 넣지 않는다
    botVisits,
    botEvents,
  };

  const out = {
    range: { days, from, to },
    generatedAt: now,
    exclude,
    noBots,
    excludedEvents: excluded,
    excludedBotEvents: excludedBots,
    withoutIp,
    totals,
    summary,
    quality,
    core,
    visits: joined.length,
    channels: CHANNELS.map((key) => ({ key, n: channels.get(key) || 0 })),
    visitList: list
      .sort((a, b) => b.start - a.start)
      .slice(0, 150)
      .map(({ seen, leaves, staySec, ...v }) => ({ ...v, pages: seen || 0, seconds: Math.round((v.end - v.start) / 1000) })),
    ips: [...ips.values()]
      .map((x) => ({ ip: x.ip, visits: x.sids.size, pages: x.pages, events: x.events, area: x.area, org: x.org, last: x.last, mine: myIps.has(x.ip), bot: x.bot }))
      .sort((a, b) => b.visits - a.visits || b.events - a.events)
      .slice(0, 40),
    stay: { samples: leaveN, avgScroll: leaveN ? Math.round(scrollSum / leaveN) : 0, buckets: STAY_ORDER.map((key) => ({ key, n: stays.get(key) })) },
    pageStay: [...pageStay.entries()]
      .map(([key, x]) => ({ key, n: x.n, avgSeconds: Math.round(x.sec / x.n), avgScroll: Math.round(x.scroll / x.n) }))
      .sort((a, b) => b.n - a.n)
      .slice(0, 25),
    speed: {
      samples: perfN,
      total: perfSummary('전체', perfAll),
      byType: [...perfByType.entries()].map(([k, b]) => perfSummary(k, b)).sort((a, b) => b.n - a.n),
      byDevice: [...perfByDevice.entries()].map(([k, b]) => perfSummary(k, b)).sort((a, b) => b.n - a.n),
    },
    daily: [...daily.values()],
    hours,
    revenue: {
      offers: [...offers.values()].sort((a, b) => b.clicks - a.clicks || b.views - a.views).slice(0, 40),
      adSlots: top(adSlots, 10),
    },
    deals: [...deals.values()].sort((a, b) => b.views + b.clicks + b.outbound - (a.views + a.clicks + a.outbound)).slice(0, 40),
  };
  const limits = { setups: 25, pages: 30, articles: 10, places: 10, pageTypes: 14, referrers: 20, devices: 5, refPaths: 30, keywords: 30, landings: 30, campaigns: 20, areas: 25, cities: 25, orgs: 25, browsers: 12, oses: 6, screens: 6, visitors: 2, langs: 8, depth: 5, buttons: 30, navs: 20, outHosts: 20, affiliates: 20, searches: 30, faqs: 15, errors: 15, viewports: 15, dprs: 8, darks: 2, conns: 8, touches: 2, tzs: 12, protos: 5, exits: 20, emptySearches: 30, deadClicks: 30, copies: 15, returns: 20, firstClicks: 6 };
  for (const k of names) out[k] = top(maps[k], limits[k]);
  return out;
}

// ── 조회 화면 (이 PC 안에서만) ──────────────────────────────────────────────
let cache = { mtime: -1, size: -1, rows: [] };
function loadRows() {
  if (!existsSync(EVENTS)) return [];
  const st = statSync(EVENTS);
  if (st.mtimeMs === cache.mtime && st.size === cache.size) return cache.rows;
  const rows = [];
  for (const line of readFileSync(EVENTS, 'utf8').split('\n')) {
    if (!line) continue;
    try {
      rows.push(JSON.parse(line));
    } catch {
      // 깨진 줄은 건너뛴다
    }
  }
  cache = { mtime: st.mtimeMs, size: st.size, rows };
  return rows;
}
const isIp = (v) => typeof v === 'string' && /^[0-9a-f.:]{3,45}$/i.test(v);
/**
 * 번호·주소에 붙일 이름. 이 폴더의 자료는 옛것일 수 있어 저장소의 main 에서 읽고, 안 되면 이 폴더의 것을 쓴다.
 * 한 시간에 한 번 새로 받아 온다(받기만 하고 작업 폴더는 건드리지 않는다).
 */
const PLACES = { '/daily/': '오늘의 정리', '/quiz/': '퀴즈', '/quiz/toss/': '토스 퀴즈', '/quiz/cashwalk/': '캐시워크 퀴즈', '/parking/': '주차비 할인', '/cards/': '카드 혜택', '/my/': '찜·완료', '/calc/': '계산기', '/guides/': '금융·혜택', '/events/no-login/': '무로그인 이벤트', '/events/survey/': '설문 이벤트', '/events/quiz/': '퀴즈 이벤트', '/events/10sec/': '10초 이벤트' };
let titles = null;
let titlesAt = 0;
let fetchedAt = 0;
function loadTitles() {
  if (Date.now() - fetchedAt > 3600_000) {
    fetchedAt = Date.now();
    execFile('git', ['fetch', '-q', 'origin', 'main'], { cwd: root, windowsHide: true, timeout: 60_000, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } }, () => { titlesAt = 0; });
  }
  if (titles && Date.now() - titlesAt < 600_000) return titles;
  const git = (...args) => execFileSync('git', args, { cwd: root, windowsHide: true, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
  const out = { ...PLACES };
  try {
    let raw;
    try { raw = git('show', 'origin/main:src/data/events.json'); } catch { raw = readFileSync(resolve(root, 'src/data/events.json'), 'utf8'); }
    for (const it of JSON.parse(raw).items || []) out[it.id] = `${it.org ? `[${it.org}] ` : ''}${it.title}`;
  } catch {}
  try {
    // 짧은 제목(short)이 있으면 그것을 쓴다. title 이 먼저, short 가 뒤에 나온다
    let slug = '';
    for (const line of git('grep', '--heading', '-E', '^(title|short):', 'origin/main', '--', 'src/content/guides').split('\n')) {
      const file = line.match(/guides\/([^/]+)\.md$/), text = line.match(/^(?:title|short): *"?(.*?)"? *\r?$/);
      if (file) slug = file[1];
      else if (text && slug) out[`/guides/${slug}/`] = text[1];
    }
  } catch {}
  titlesAt = Date.now();
  return (titles = out);
}
const loadSettings = () => {
  const s = readJson(SETTINGS, {});
  return { myIps: Array.isArray(s.myIps) ? s.myIps.filter(isIp).slice(0, 50) : [] };
};

/**
 * 조회 서버. auto 가 true 면(serve) 저장된 키로 주기적으로 내려받는다.
 * 어떤 경우에도 입력을 기다리지 않는다.
 */
function startServer({ auto }) {
  const port = Number(option('port')) || DEFAULT_PORT;
  const intervalMin = Math.max(1, Number(option('interval')) || DEFAULT_INTERVAL_MIN);
  const keepDays = Number(option('keep-days')) || DEFAULT_KEEP_DAYS;
  const allowedHosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
  let site = '';
  let siteError = '';
  try {
    site = siteUrl();
  } catch (err) {
    siteError = err.message;
  }

  // 내려받기 상태 (화면 위쪽에 보여 준다)
  const sync = { auto, intervalMin, running: false, nextAt: 0, lastTry: 0, lastResult: '', message: '', deniedAt: 0, deniedSig: '' };
  /** @param manual 화면의 「지금 내려받기」로 부른 경우 */
  async function syncNow(manual) {
    if (siteError) {
      sync.message = siteError;
      return sync;
    }
    const found = storedKey();
    if (!found) {
      sync.lastResult = 'nokey';
      sync.message = '키가 저장되지 않아 새 로그를 내려받지 못했습니다 — 터미널에서 `node tools/logs.mjs pull --remember` 를 한 번 실행하세요.';
      return sync;
    }
    // 틀렸다는 응답을 받은 뒤에는 같은 키로 다시 두드리지 않는다 (잠금이 계속 연장되는 것을 막는다)
    const state = readJson(STATE, {});
    const recovered = (Number(state.pulledAt) || 0) > sync.deniedAt; // 터미널에서 따로 받아 성공한 경우
    if (sync.deniedAt && !recovered && found.sig === sync.deniedSig && Date.now() < sync.deniedAt + RETRY_AFTER_DENIED_MS) {
      const mins = Math.ceil((sync.deniedAt + RETRY_AFTER_DENIED_MS - Date.now()) / 60000);
      sync.message = `키가 맞지 않거나 잠긴 상태라 내려받기를 멈췄습니다. 약 ${mins}분 뒤에 다시 시도할 수 있습니다. 키를 고쳤다면 터미널에서 \`node tools/logs.mjs pull --remember\` 를 실행하세요.`;
      return sync;
    }
    if (sync.running) return sync;
    sync.running = true;
    sync.lastTry = Date.now();
    try {
      const out = await pullOnce(site, found.key, keepDays);
      sync.lastResult = out.status;
      if (out.status === 'ok') {
        sync.deniedAt = 0;
        sync.message = manual ? `새로 받은 로그 ${out.total.toLocaleString('ko-KR')}건` : '';
      } else if (out.status === 'denied') {
        sync.deniedAt = Date.now();
        sync.deniedSig = found.sig;
        sync.message = '내려받지 못했습니다 — 키가 틀렸거나, 직전에 틀려서 이 IP 가 1시간 잠겼거나, 사이트에 ADMIN_PASSWORD 가 설정되지 않았습니다. 자동 내려받기를 멈췄습니다.';
      } else if (out.status === 'down') {
        sync.message = DOWN_TEXT;
      } else if (out.status === 'error') {
        sync.message = out.message || '내려받지 못했습니다.';
      }
    } finally {
      sync.running = false;
    }
    return sync;
  }
  const syncView = () => {
    const state = readJson(STATE, {});
    return { auto: sync.auto, intervalMin: sync.intervalMin, running: sync.running, hasKey: Boolean(storedKey()), lastOk: Number(state.pulledAt) || 0, lastTry: sync.lastTry, lastResult: sync.lastResult, nextAt: sync.auto && !sync.deniedAt ? sync.nextAt : 0, stopped: Boolean(sync.deniedAt), message: sync.message, site: state.site || site };
  };

  const SECURE = {
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Cross-Origin-Resource-Policy': 'same-origin',
  };
  const send = (res, status, type, body) => {
    res.writeHead(status, { 'Content-Type': type, ...SECURE });
    res.end(body);
  };
  const json = (res, value, status = 200) => send(res, status, 'application/json; charset=utf-8', JSON.stringify(value));

  const server = createServer((req, res) => {
    try {
      // 이 PC 의 브라우저가 이 주소로 직접 연 요청만 받는다 (다른 사이트가 몰래 부르는 것을 막는다)
      if (!allowedHosts.has(String(req.headers.host || '').toLowerCase())) return send(res, 403, 'text/plain; charset=utf-8', '이 PC 에서만 볼 수 있습니다.');
      const origin = req.headers.origin;
      if (origin && !allowedHosts.has(origin.replace(/^https?:\/\//, '').toLowerCase())) return send(res, 403, 'text/plain; charset=utf-8', '허용하지 않는 요청입니다.');
      const url = new URL(req.url || '/', `http://127.0.0.1:${port}`);

      if (req.method === 'GET' && url.pathname === '/') {
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
          ...SECURE,
        });
        return res.end(readFileSync(VIEWER, 'utf8'));
      }
      if (req.method === 'GET' && url.pathname === '/stats') {
        const settings = loadSettings();
        const rows = loadRows();
        const pick = { myIps: settings.myIps, exclude: url.searchParams.get('exclude') === '1', noBots: url.searchParams.get('nobots') === '1' };
        const days = Number(url.searchParams.get('days')) || 7;
        const stats = computeStats(rows, { ...pick, days });
        // 맨 위의 핵심은 고른 기간과 상관없이 어제와 그 앞 이레를 견준다
        const core = days >= 9 ? stats.core : computeStats(rows, { ...pick, days: 9 }).core;
        return json(res, { ...stats, core: core.slice(-9), local: { rows: rows.length, oldest: rows.length ? rows[0].ts : 0, keepDays }, sync: syncView(), myIps: settings.myIps });
      }
      if (req.method === 'GET' && url.pathname === '/titles') {
        return json(res, loadTitles());
      }
      if (req.method === 'GET' && url.pathname === '/settings') return json(res, loadSettings());
      if (req.method === 'POST' && url.pathname === '/pull') {
        // 브라우저의 fetch 로만 부를 수 있게 한다 (다른 사이트의 폼 전송을 막는다)
        if (!String(req.headers['content-type'] || '').startsWith('application/json')) return send(res, 415, 'text/plain; charset=utf-8', 'JSON 만 받습니다.');
        req.resume();
        syncNow(true).then(
          () => json(res, syncView()),
          (err) => send(res, 500, 'text/plain; charset=utf-8', `오류: ${err && err.message ? err.message : err}`),
        );
        return undefined;
      }
      if (req.method === 'POST' && url.pathname === '/settings') {
        if (!String(req.headers['content-type'] || '').startsWith('application/json')) return send(res, 415, 'text/plain; charset=utf-8', 'JSON 만 받습니다.');
        let text = '';
        req.setEncoding('utf8');
        req.on('data', (c) => {
          text += c;
          if (text.length > 8192) req.destroy();
        });
        req.on('end', () => {
          try {
            const body = JSON.parse(text);
            const myIps = [...new Set((Array.isArray(body.myIps) ? body.myIps : []).filter(isIp).map((v) => v.toLowerCase()))].slice(0, 50);
            writeJson(SETTINGS, { myIps });
            json(res, { myIps });
          } catch {
            send(res, 400, 'text/plain; charset=utf-8', '형식이 맞지 않습니다.');
          }
        });
        return undefined;
      }
      return send(res, 404, 'text/plain; charset=utf-8', '없는 주소입니다.');
    } catch (err) {
      return send(res, 500, 'text/plain; charset=utf-8', `오류: ${err && err.message ? err.message : err}`);
    }
  });
  server.on('error', (err) => {
    console.error(err.code === 'EADDRINUSE' ? `[logs] ${port} 포트를 이미 쓰고 있습니다. 조회 화면이 이미 떠 있거나, --port 로 다른 번호를 주세요.` : `[logs] ${err.message}`);
    process.exit(1);
  });
  // 127.0.0.1 에만 연다 — 같은 공유기의 다른 기기에서는 접속할 수 없다
  server.listen(port, '127.0.0.1', () => {
    const address = `http://127.0.0.1:${port}/`;
    const rows = loadRows();
    console.log(`[logs] 조회 화면: ${address}  (이 PC 에서만 열립니다 · 로그 ${rows.length.toLocaleString('ko-KR')}건 · 끄려면 Ctrl+C)`);
    if (auto) {
      let lastLogged = '';
      const tick = () => {
        sync.nextAt = Date.now() + intervalMin * 60000;
        syncNow(false).then((s) => {
          // 같은 안내를 주기마다 되풀이해 찍지 않는다
          // (멈춘 뒤의 안내는 남은 시간만 바뀌므로 한 번만 찍는다)
          const sig = s.deniedAt ? 'denied' : s.message;
          if (s.message && sig !== lastLogged) console.log(`[logs] ${s.message}`);
          lastLogged = sig;
        });
      };
      tick();
      setInterval(tick, intervalMin * 60000);
      console.log(`[logs] ${intervalMin}분마다 자동으로 내려받습니다 (저장된 키가 있을 때만).`);
    } else if (!rows.length) {
      console.log('[logs] 받아 둔 로그가 없습니다. 먼저 npm run logs:pull 을 실행하세요.');
    }
    if (!flag('no-open')) openBrowser(address);
  });
}

function openBrowser(address) {
  try {
    const cmd = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', address]] : process.platform === 'darwin' ? ['open', [address]] : ['xdg-open', [address]];
    spawn(cmd[0], cmd[1], { stdio: 'ignore', detached: true }).unref();
  } catch {
    // 열지 못하면 주소만 보여 준 것으로 충분하다
  }
}

// ── 실행 ───────────────────────────────────────────────────────────────────
const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  try {
    if (command === 'check-done') await pushDone(true);
    else if (command === 'push-done') await pushDone();
    else if (command === 'pull') await pullCommand();
    else if (command === 'view') startServer({ auto: false });
    else if (command === 'serve') startServer({ auto: true });
    else {
      console.log(['사용법', '  npm run logs         내려받기 + 조회 화면', '  npm run logs:pull    내려받기만', '  npm run logs:view    조회 화면만', '  npm run logs:serve   조회 화면 + 자동 내려받기 (창 없이 띄워 두는 용도)', '', '자세한 옵션은 tools/logs.mjs 맨 위의 설명을 보세요.'].join('\n'));
    }
  } catch (err) {
    console.error(`[logs] ${err && err.message ? err.message : err}`);
    process.exitCode = process.exitCode || 1;
  }
}
