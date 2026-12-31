/**
 * 모두모아 Worker — 정적 사이트(dist) 앞에 붙는 작은 서버.
 *
 *   POST /api/log    방문 로그 수신 (src/scripts/track.ts 가 보낸다)
 *   GET  /api/pull   쌓인 로그 내려받기 (운영자 전용 — tools/logs.mjs 가 쓴다)
 *   POST /api/completions  운영자의 완료 행사 번호 합치기
 *   POST /api/done   완료 맞추기: 내 PC·폰·데이터 DB 가 바뀐 완료 번호를 보내고 합친 목록을 받는다 (OWNER_MARK 필요)
 *   GET  /api/popular  많이 본 이벤트(ids)와 많이 참여한 이벤트(joined)의 번호만 순서대로 (사람 수·접속 정보는 내보내지 않는다 — 사이트를 만들 때 src/lib/nine.ts 가 joined 를 읽는다)
 *   GET  /api/quiz   그날 올라온 앱 퀴즈 정답 (KV) — 퀴즈 화면이 빌드 없이 새 정답을 합치는 데 쓴다
 *   POST /api/quiz   퀴즈 정답 올리기 (QUIZ_PUSH_TOKEN 필요. 보낸 목록으로 통째로 바뀐다)
 *   그 외            정적 파일 그대로 (없는 주소는 404 페이지)
 *
 * 웹에는 관리자 화면이 없다. 로그는 여기(Cloudflare)에 쌓기만 하고,
 * 운영자가 자기 PC 에서 `npm run logs` 로 내려받아 그 PC 안(127.0.0.1)에서만 본다.
 *
 * 무엇을 저장하나
 *   - 본 화면의 주소, 들어온 곳, 누른 버튼·링크 같은 동작 기록
 *   - 접속 IP 주소 (어디서 얼마나 들어오는지, 봇·운영자 본인 접속을 가려내기 위해)
 *   - 탭 방문 번호: 브라우저가 탭마다 만드는 무작위 값. 탭을 닫으면 사라지고 쿠키·기기 간 추적에는 쓰지 않는다.
 *   - User-Agent 는 기기 구분(모바일·태블릿·PC)·브라우저·운영체제 종류와, 자동 접속을 가려내기 위한 원문(160자까지)을 남긴다.
 *   - 지역(국가·시도·도시·시간대)과 통신사 이름·망 번호(ASN)는 Cloudflare 가 알려 주는 값을 그대로 남긴다.
 *   - 화면이 뜨는 데 걸린 시간(perf) — 실제 방문자 기준 속도를 보기 위한 숫자만.
 *   - 로그는 LOG_KEEP_DAYS 일이 지나면 지운다.
 *
 * 내려받기 키
 *   - Cloudflare 대시보드 → Workers & Pages → modumoa-site → Settings → Variables and Secrets 에
 *     Secret 으로 ADMIN_PASSWORD 를 넣는다 (12자 이상). 저장소·빌드 변수에는 넣지 않는다.
 *   - 값이 없거나 12자 미만이면 내려받기 통로는 없는 주소와 똑같이 동작한다.
 *   - 키가 없거나 틀린 요청은 전부 사이트의 404 페이지로 응답한다 (통로가 있다는 것을 드러내지 않는다).
 *   - 한 번 틀리면 그 IP 는 AUTH_IP_LOCK_MS 동안 잠긴다. 이때 IP 는 알아볼 수 없게 바꾼 값(해시)으로만 남긴다.
 */
import { DurableObject } from 'cloudflare:workers';

// ── 기준값 ─────────────────────────────────────────────────────────────────
const LOG_KEEP_DAYS = 35; // 로그 보관 기간
const DAILY_CAP = 60000; // 하루에 저장하는 최대 건수 (Cloudflare 의 하루 = 한국 오전 9시부터). 한 번에 받은 묶음을 한 행으로 쓰므로 쓰기는 많아도 6만 행이다
const DELETE_MAX = 30000; // 보관 기간이 지난 로그를 하루에 지우는 최대 행 수. 지우는 것도 쓰기로 센다 — 저장 6만 + 정리 3만이라 쓰기 한도(하루 10만 행)를 넘지 않는다
const IP_DAILY_CAP = 4000; // 한 접속 IP 가 하루에 남길 수 있는 최대 건수 — 한 곳에서 하루 한도를 다 써 버리지 못하게 (휴대폰은 여러 사람이 IP 를 같이 쓰므로 넉넉히 둔다)
const MAX_BODY = 16 * 1024; // 한 번에 받는 본문 크기
const MAX_BATCH = 40; // 한 번에 받는 로그 건수
const PULL_MAX = 5000; // 한 번에 내려 주는 최대 행 수
const AUTH_IP_LOCK_MS = 60 * 60 * 1000; // 키를 한 번 틀린 IP 를 잠그는 시간
const AUTH_MAX_FAILS = 10; // 전체에서 이만큼 틀리면
const AUTH_WINDOW_MS = 10 * 60 * 1000; // 이 시간 동안 모두 잠근다
const MIN_PASSWORD = 12;
const POPULAR_DAYS = 7; // 많이 본 이벤트를 고르는 기간
const POPULAR_MIN = 3; // 서로 다른 접속이 이만큼은 있어야 「많이 본 것」으로 친다
const POPULAR_LIMIT = 60;
const JOINED_LIMIT = 1500;
const POPULAR_FORM = 3; // seen 표에 적는 모양. 바뀌면 며칠 치를 한 번만 다시 센다
const POPULAR_CACHE_S = 60 * 60; // 같은 답을 돌려주는 시간 — 누가 자주 불러도 기록을 다시 세지 않게
const POPULAR_COUNT_MS = 60 * 60 * 1000; // 새로 쌓인 기록을 세는 간격. 한 번 센 기록은 다시 읽지 않는다 (seen 표)
const POPULAR_KEY = 'POPULAR_IDS'; // 많이 본 이벤트를 담는 KV 이름 (QUIZ_KV 를 같이 쓴다)
const QUIZ_KEY = 'QUIZ_TODAY'; // 퀴즈 정답을 담는 KV 이름
const QUIZ_MAX_ITEMS = 80;
const QUIZ_MAX_BODY = 64 * 1024;
const QUIZ_CACHE_S = 60;
const QUIZ_LIMITS = { name: 120, question: 400, answer: 200, note: 120 }; // 항목별 최대 글자 수
const MIN_QUIZ_TOKEN = 24;
const MAX_FIELDS = 24; // 로그 한 건에 받는 항목 수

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
  'page_return',
  'search_empty',
  'dead_click',
  'copy',
  'perf',
]);
/** 완료 맞추기 문구(환경 변수 OWNER_MARK)의 최소 길이 — 이보다 짧으면 받지 않는다 */
const MIN_OWNER_MARK = 24;
const DONE_MAX_BODY = 64 * 1024;
const DONE_ADD_MAX = 2000; // 한 번에 더하는 최대 번호 수
const DONE_REMOVE_MAX = 50; // 한 번에 푸는 최대 번호 수 — 잘못 보낸 요청 하나로 목록이 비지 않게
const DONE_LIST_MAX = 20000;
const DONE_LOCK_MS = 30 * 1000; // 문구를 한 번 틀린 IP 를 잠그는 시간
const DONE_KEEP_DAYS = 14; // 하루 첫 변경 앞의 목록을 남겨 두는 기간
/** 목록에서 실제로 화면에 보인 이벤트 번호(page_leave 의 seen)도 길게 받는다 */
const SEEN_IDS_MAX = 480;
/** 받아도 저장하지 않는 항목 (다른 값과 겹치거나 길기만 한 것) */
const DROP_KEYS = new Set(['page_location', 'page_title']);

// ── 공통 ───────────────────────────────────────────────────────────────────
const kstDay = (ms) => new Date(ms + 9 * 3600_000).toISOString().slice(0, 10);
const addDays = (day, n) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};
const store = (env) => env.LOG_STORE.get(env.LOG_STORE.idFromName('main'));
/** 글자 수를 맞춰 자르되, 이모지가 반으로 잘려 깨진 글자가 남지 않게 끝을 정리한다 */
const clip = (s, n) => s.slice(0, n).replace(/[\uD800-\uDBFF]$/, '');

/** 브라우저 종류 (앱 안에서 연 경우 포함) — 어디서 공유돼 들어오는지 짐작하는 데 쓴다 */
function browserOf(ua) {
  if (/KAKAOTALK/i.test(ua)) return '카카오톡 앱';
  if (/NAVER\(inapp|NAVER\//i.test(ua)) return '네이버 앱';
  if (/Instagram/i.test(ua)) return '인스타그램 앱';
  if (/FBAN|FBAV|FB_IAB/i.test(ua)) return '페이스북 앱';
  if (/DaumApps/i.test(ua)) return '다음 앱';
  if (/Line\//i.test(ua)) return '라인 앱';
  if (/everytimeApp|BAND\//i.test(ua)) return '기타 앱';
  if (/SamsungBrowser/i.test(ua)) return '삼성 인터넷';
  if (/Whale/i.test(ua)) return '웨일';
  if (/Edg(e|A|iOS)?\//i.test(ua)) return '엣지';
  if (/Firefox|FxiOS/i.test(ua)) return '파이어폭스';
  if (/CriOS|Chrome/i.test(ua)) return '크롬';
  if (/Safari/i.test(ua)) return '사파리';
  return '기타';
}
function osOf(ua) {
  if (/Android/i.test(ua)) return 'Android';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'iOS';
  if (/Windows/i.test(ua)) return 'Windows';
  if (/Macintosh|Mac OS X/i.test(ua)) return 'macOS';
  if (/Linux|CrOS/i.test(ua)) return 'Linux';
  return '기타';
}
/** 접속 지역 — Cloudflare 가 알려 주는 국가(한국이면 시·도까지) */
function areaOf(request) {
  const cf = request.cf || {};
  const cc = typeof cf.country === 'string' ? cf.country.slice(0, 2) : '';
  if (!cc) return '';
  return cc === 'KR' && typeof cf.region === 'string' && cf.region ? `KR ${cf.region.slice(0, 30)}` : cc;
}
/** 접속 IP — Cloudflare 가 붙여 주는 값만 믿는다 */
function ipOf(request) {
  const ip = request.headers.get('CF-Connecting-IP') || '';
  return /^[0-9a-fA-F.:]{3,45}$/.test(ip) ? ip.toLowerCase() : '';
}

function deviceOf(ua) {
  if (!ua) return 'unknown';
  if (/bot|crawl|spider|slurp|preview|headless|lighthouse|monitor|curl|wget|python|scrapy|yeti|daumoa|-user\//i.test(ua)) return 'bot';
  if (/ipad|tablet|sm-t|sm-x/i.test(ua)) return 'tablet';
  if (/mobi|iphone|android/i.test(ua)) return 'mobile';
  return 'desktop';
}

/** 기록이 브라우저에서 기다릴 수 있는 가장 긴 시간 — 보통 4초, 숨은 탭에서도 1분 안팎이다. 이보다 크게 적어 보내도 여기까지만 인정한다 */
const MAX_WAIT_MS = 10 * 60 * 1000;

/** 받은 로그 한 건을 저장할 모양으로 다듬는다. 형식이 맞지 않으면 null */
function cleanEvent(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const n = typeof raw.n === 'string' ? raw.n : '';
  if (!EVENT_NAMES.has(n)) return null;
  const p = typeof raw.p === 'string' && raw.p.startsWith('/') ? raw.p.slice(0, 120) : '/';
  const r = typeof raw.r === 'string' && /^[a-z0-9.:-]{1,80}$/i.test(raw.r) ? raw.r.toLowerCase() : '';
  // 탭 방문 번호: 형식이 맞을 때만 받는다
  const s = typeof raw.s === 'string' && /^[a-z0-9]{6,16}$/.test(raw.s) ? raw.s : '';
  const d = {};
  if (raw.d && typeof raw.d === 'object') {
    let kept = 0;
    for (const [k, v] of Object.entries(raw.d)) {
      if (kept >= MAX_FIELDS) break;
      // 브라우저가 보낸 항목 이름은 글자로 시작해야 한다 (_ 로 시작하는 이름은 서버가 붙이는 값)
      if (!/^[a-z][a-z_]{0,23}$/.test(k) || DROP_KEYS.has(k)) continue;
      if (n === 'page_leave' && k === 'seen') {
        if (typeof v !== 'string' || v.length > SEEN_IDS_MAX || !/^[0-9,]*$/.test(v)) continue;
        d[k] = v;
      } else if (typeof v === 'string') d[k] = clip(v, 100);
      else if (typeof v === 'number' && Number.isFinite(v)) d[k] = v;
      else if (typeof v === 'boolean') d[k] = v;
      else continue;
      kept += 1;
    }
  }
  // 보내기 전에 브라우저에서 기다린 시간(ms). 받은 시각을 바로잡는 데만 쓰고 저장하지 않는다
  const a = Number.isFinite(raw.a) && raw.a > 0 ? Math.min(Math.round(raw.a), MAX_WAIT_MS) : 0;
  return { n, p, r, s, d, a };
}

// ── 로그 수신 ──────────────────────────────────────────────────────────────
async function handleLog(request, env, url) {
  const done = new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
  try {
    // 이 사이트의 화면에서 보낸 것만 받는다
    const from = request.headers.get('Origin') || request.headers.get('Referer') || '';
    if (!from || new URL(from).host !== url.host) return done;
    // 추적 거부 신호가 켜져 있으면 저장하지 않는다
    if (request.headers.get('Sec-GPC') === '1') return done;
    const ua = request.headers.get('User-Agent') || '';
    const device = deviceOf(ua);
    if (device === 'bot') return done;

    if (Number(request.headers.get('content-length')) > MAX_BODY) return done;
    const text = await request.text();
    if (!text || text.length > MAX_BODY) return done;
    const body = JSON.parse(text);
    const list = Array.isArray(body?.b) ? body.b.slice(0, MAX_BATCH) : [body];
    const events = list.map(cleanEvent).filter(Boolean);
    // 화면 조회에만 브라우저·운영체제·지역·통신사를 붙인다 (서버가 붙이는 값은 _ 로 시작)
    const cf = request.cf || {};
    const meta = { _br: browserOf(ua), _os: osOf(ua), _area: areaOf(request) };
    if (typeof cf.asOrganization === 'string' && cf.asOrganization) meta._org = clip(cf.asOrganization, 60);
    if (typeof cf.city === 'string' && cf.city) meta._city = clip(cf.city, 40);
    // 자동 접속을 가려내는 데 쓰는 값: User-Agent 원문, 망 번호, 시간대, HTTP 버전
    if (ua) meta._ua = clip(ua, 160);
    if (Number.isInteger(cf.asn) && cf.asn > 0) meta._asn = cf.asn;
    if (typeof cf.timezone === 'string' && cf.timezone) meta._tz = clip(cf.timezone, 40);
    if (typeof cf.httpProtocol === 'string' && cf.httpProtocol) meta._proto = clip(cf.httpProtocol, 12);
    for (const e of events) if (e.n === 'page_view') Object.assign(e.d, meta);
    if (events.length) await store(env).ingest(events, device, ipOf(request));
  } catch {
    // 로그는 실패해도 방문자 화면에 영향을 주지 않는다
  }
  return done;
}

// ── 내려받기 (운영자 전용) ─────────────────────────────────────────────────
const enc = new TextEncoder();
const sha256 = async (text) => new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(text)));
const hex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');

/** 길이를 드러내지 않고 두 값을 견준다 */
/**
 * 완료 맞추기: 바뀐 번호만 받아 목록에 합치고, 합친 목록 전체를 돌려준다.
 * 내 PC·폰(src/scripts/sync.ts)과 데이터 DB 가 같은 주소를 쓴다. 문구가 틀리면 null (없는 주소와 똑같이 응답).
 */
async function handleDone(request, env) {
  if (request.method !== 'POST') return null;
  const mark = typeof env.OWNER_MARK === 'string' ? env.OWNER_MARK : '';
  if (mark.length < MIN_OWNER_MARK) return null;
  const header = request.headers.get('Authorization') || '';
  if (!header.startsWith('Bearer ')) return null;
  const ok = await sameSecret(header.slice(7).trim(), mark);
  const lockKey = hex(await sha256(`done|${ipOf(request) || 'unknown'}|${mark}`)).slice(0, 40);
  if (!ok) {
    await store(env).doneFail(lockKey);
    return null;
  }
  let input = null;
  if (!(Number(request.headers.get('content-length')) > DONE_MAX_BODY)) {
    const text = await request.text();
    if (text.length <= DONE_MAX_BODY) {
      try {
        input = JSON.parse(text);
      } catch {}
    }
  }
  const ids = (v, max) => v === undefined || (Array.isArray(v) && v.length <= max && v.every((id) => Number.isSafeInteger(id) && id > 0));
  if (!input || typeof input !== 'object' || !ids(input.add, DONE_ADD_MAX) || !ids(input.remove, DONE_REMOVE_MAX) ||
      (input.restore !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(input.restore))) return adminJson({ error: 'invalid_request' }, 400);
  const done = await store(env).doneSync(lockKey, input.add ?? [], input.remove ?? [], input.restore ?? '');
  if (!done) return null;
  return adminJson(done, done.error ? 400 : 200);
}

async function sameSecret(a, b) {
  const [x, y] = await Promise.all([sha256(a), sha256(b)]);
  let diff = 0;
  for (let i = 0; i < x.length; i += 1) diff |= x[i] ^ y[i];
  return diff === 0;
}

/**
 * 키가 맞으면 로그를 내려 주고, 그 밖의 모든 경우(키 없음·틀림·잠김·설정 안 됨·다른 메서드)는
 * null 을 돌려 호출한 쪽이 사이트의 404 페이지를 그대로 내보내게 한다.
 */
async function handleAdmin(request, env, url) {
  const writing = url.pathname === '/api/completions';
  if (request.method !== (writing ? 'POST' : 'GET')) return null;
  const secret = typeof env.ADMIN_PASSWORD === 'string' ? env.ADMIN_PASSWORD : '';
  if (secret.length < MIN_PASSWORD) return null;
  const header = request.headers.get('Authorization') || '';
  if (!header.startsWith('Bearer ')) return null;

  const log = store(env);
  // 잠금 확인용 값: IP 를 알아볼 수 없게 바꿔서 쓴다
  const lockKey = hex(await sha256(`${ipOf(request) || 'unknown'}|${secret}`)).slice(0, 40);
  if (await log.authLocked(lockKey)) return null;
  const given = header.slice(7).trim();
  if (!given || !(await sameSecret(given, secret))) {
    await log.authFail(lockKey);
    return null;
  }

  if (writing) {
    if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json' ||
        Number(request.headers.get('content-length')) > MAX_BODY) return adminJson({ error: 'invalid_request' }, 400);
    const text = await request.text();
    const input = text.length <= MAX_BODY ? JSON.parse(text) : null;
    if (!input || Object.keys(input).length !== 1 || !Array.isArray(input.ids) ||
        !input.ids.length || input.ids.length > 500 ||
        !input.ids.every(id => Number.isSafeInteger(id) && id > 0)) {
      return adminJson({ error: 'invalid_ids' }, 400);
    }
    return adminJson(await log.complete([...new Set(input.ids)]));
  }
  const after = Math.max(0, Math.floor(Number(url.searchParams.get('after')) || 0));
  const limit = Math.min(PULL_MAX, Math.max(1, Math.floor(Number(url.searchParams.get('limit')) || PULL_MAX)));
  const out = await log.pull(after, limit);
  return adminJson(out);
}

function adminJson(out, status = 200) {
  return new Response(JSON.stringify(out), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex, nofollow, noarchive',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/log') {
      if (request.method !== 'POST') return new Response('허용하지 않는 요청입니다.', { status: 405, headers: { Allow: 'POST', 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
      return handleLog(request, env, url);
    }
    if (url.pathname === '/api/popular' && request.method === 'GET') return handlePopular(env);
    if (url.pathname === '/api/quiz') {
      const res = await handleQuiz(request, env);
      if (res) return res;
    }
    if (url.pathname === '/api/done') {
      const res = await handleDone(request, env).catch(() => null);
      // 본문을 이미 읽었을 수 있어 주소만으로 다시 묻는다
      return res ?? env.ASSETS.fetch(new Request(request.url));
    }
    if (url.pathname === '/api/pull' || url.pathname === '/api/completions') {
      const res = await handleAdmin(request, env, url).catch(() => null);
      if (res) return res;
      // 아래로 떨어져 없는 주소와 똑같이 응답한다
    }
    // 나머지는 정적 파일 (없는 주소는 404 페이지)
    return env.ASSETS.fetch(request);
  },
};

// ── 퀴즈 정답 (KV) ─────────────────────────────────────────────────────────
const quizJson = (out, status = 200, cache = 'no-store') =>
  new Response(typeof out === 'string' ? out : JSON.stringify(out), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': cache, 'X-Robots-Tag': 'noindex', 'X-Content-Type-Options': 'nosniff' },
  });

/** 받은 목록을 저장할 모양으로 다듬는다. 형식이 맞지 않으면 무엇이 틀렸는지 글자로 돌려준다 */
function cleanQuiz(input) {
  if (!input || typeof input !== 'object' || !Array.isArray(input.items)) return 'items 배열이 필요합니다';
  if (input.items.length > QUIZ_MAX_ITEMS) return `items 는 ${QUIZ_MAX_ITEMS}개까지입니다`;
  let at = Date.now();
  if (input.updated_at !== undefined) {
    // 시간대가 없는 시각은 9시간 어긋나게 읽히므로 받지 않는다
    if (typeof input.updated_at !== 'string' || !/T.*(?:Z|[+-]\d\d:?\d\d)$/.test(input.updated_at)) return 'updated_at 은 시간대가 붙은 시각이어야 합니다 (예: 2026-12-23T14:05:00+09:00)';
    at = Date.parse(input.updated_at);
    if (!Number.isFinite(at) || at > Date.now() + 10 * 60_000) return 'updated_at 이 잘못됐거나 미래의 시각입니다';
  }
  const items = [];
  const names = new Set();
  for (const [i, raw] of input.items.entries()) {
    const q = {};
    for (const [k, max] of Object.entries(QUIZ_LIMITS)) {
      const v = raw?.[k];
      if (v === undefined || v === null) continue;
      if (typeof v !== 'string' || v.trim().length > max) return `items[${i}].${k} 는 ${max}자까지의 글자여야 합니다`;
      if (v.trim()) q[k] = v.trim();
    }
    if (!q.name || !q.answer) return `items[${i}] 에 name 과 answer 가 필요합니다`;
    if (names.has(q.name)) return `items[${i}].name 이 겹칩니다`;
    names.add(q.name);
    items.push(q);
  }
  return { updated_at: new Date(at).toISOString(), items };
}

/** null 을 돌려주면 없는 주소와 똑같이 응답한다 (토큰이 설정되지 않았거나 다른 메서드) */
async function handleQuiz(request, env) {
  if (request.method === 'GET') {
    const saved = await env.QUIZ_KV?.get(QUIZ_KEY, { cacheTtl: QUIZ_CACHE_S }).catch(() => null);
    return quizJson(saved || { updated_at: null, items: [] }, 200, `public, max-age=${QUIZ_CACHE_S}`);
  }
  const token = typeof env.QUIZ_PUSH_TOKEN === 'string' ? env.QUIZ_PUSH_TOKEN : '';
  if (request.method !== 'POST' || token.length < MIN_QUIZ_TOKEN || !env.QUIZ_KV) return null;
  const header = request.headers.get('Authorization') || '';
  if (!header.startsWith('Bearer ') || !(await sameSecret(header.slice(7).trim(), token))) return quizJson({ error: 'unauthorized' }, 401);
  if (Number(request.headers.get('content-length')) > QUIZ_MAX_BODY) return quizJson({ error: 'too_large' }, 413);
  const text = await request.text();
  if (text.length > QUIZ_MAX_BODY) return quizJson({ error: 'too_large' }, 413);
  let input = null;
  try {
    input = JSON.parse(text);
  } catch {}
  const out = cleanQuiz(input);
  if (typeof out === 'string') return quizJson({ error: 'invalid', message: out }, 400);
  await env.QUIZ_KV.put(QUIZ_KEY, JSON.stringify(out));
  return quizJson({ ok: true, updated_at: out.updated_at, count: out.items.length });
}

// ── 많이 본 이벤트 ───────────────────────────────────────────────────────
/**
 * 1시간 안에 센 답이 KV 에 있으면 저장소(Durable Object)를 깨우지 않고 그대로 준다.
 * 저장소에 닿지 못하면(읽기 한도 초과 등) 오래된 답이라도 준다.
 */
async function handlePopular(env) {
  const kept = await env.QUIZ_KV?.get(POPULAR_KEY, { type: 'json', cacheTtl: 60 }).catch(() => null);
  const saved = Array.isArray(kept?.ids) && Array.isArray(kept.joined) ? kept : null;
  const reply = ({ ids, joined }, cache) =>
    new Response(JSON.stringify({ ids, joined }), {
      headers: { 'Content-Type': 'application/json', 'Cache-Control': cache, 'X-Robots-Tag': 'noindex' },
    });
  const fresh = `public, max-age=${POPULAR_CACHE_S}`;
  if (saved && Date.parse(saved.updated_at) > Date.now() - POPULAR_CACHE_S * 1000) return reply(saved, fresh);
  try {
    const { at, ids, joined } = await store(env).popular();
    await env.QUIZ_KV?.put(POPULAR_KEY, JSON.stringify({ updated_at: new Date(at).toISOString(), ids, joined })).catch(() => {});
    return reply({ ids, joined }, fresh);
  } catch (e) {
    const res = reply(saved ?? { ids: [], joined: [] }, 'no-store');
    res.headers.set('X-Store', storeTrouble(e));
    return res;
  }
}

/** 저장소가 멈춘 까닭의 종류만 짧게 알린다 (기록이 쌓이지 않을 때 무엇 때문인지 밖에서 가려내려고. 원래 오류 글은 내보내지 않는다) */
function storeTrouble(e) {
  const m = String(e?.message ?? e).toLowerCase();
  if (/free tier|exceed|limit|quota/.test(m)) return /read/.test(m) ? 'limit-read' : /writ/.test(m) ? 'limit-write' : /duration/.test(m) ? 'limit-duration' : /request/.test(m) ? 'limit-request' : /cpu/.test(m) ? 'limit-cpu' : /memory/.test(m) ? 'limit-memory' : /size|storage/.test(m) ? 'limit-storage' : 'limit-other';
  if (/overload/.test(m)) return 'overloaded';
  if (/sqlite|sql/.test(m)) return 'sql';
  if (/reset|code was updated|broken|network|internal/.test(m)) return 'restarting';
  return 'error';
}

// ── 저장소 (Durable Object + SQLite) ───────────────────────────────────────
/** IP 를 짧은 표시로 바꾼다 — 서로 다른 접속인지만 가리면 된다 */
function shortMark(ip) {
  let h = 0x811c9dc5;
  for (let i = 0; i < ip.length; i += 1) h = Math.imul(h ^ ip.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}

export class LogStore extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    // lot: 한 번에 받은 로그 묶음 (쓰기 1회). id 는 그 묶음 첫 로그의 번호, c 는 건수, b 는 [시각, 이름, 화면, 들어온 곳, 방문 번호, 항목] 의 목록.
    // 한 건씩 쓰면 무료 요금제의 하루 쓰기·읽기 한도를 금방 써서, 한도를 넘긴 뒤 오전 9시(한국)까지 저장소가 통째로 멈춘다
    this.sql.exec('CREATE TABLE IF NOT EXISTS lot (id INTEGER PRIMARY KEY, c INTEGER NOT NULL, dv TEXT NOT NULL, ip TEXT NOT NULL, b TEXT NOT NULL)');
    // ev: 묶어서 쓰기 전의 로그 (한 줄에 한 건). 새로 쓰지 않고 보관 기간이 지나면 비워진다. day: 그날 첫 로그의 번호 — 보관 기간 정리의 기준
    this.sql.exec('CREATE TABLE IF NOT EXISTS ev (id INTEGER PRIMARY KEY, ts INTEGER NOT NULL, n TEXT NOT NULL, p TEXT NOT NULL, r TEXT NOT NULL, dv TEXT NOT NULL, d TEXT NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS day (d TEXT PRIMARY KEY, first_id INTEGER NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS auth_fail (ts INTEGER NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS auth_lock (k TEXT PRIMARY KEY, until INTEGER NOT NULL)');
    // 운영자 완료 이력은 공개 방문 로그 및 35일 정리 대상과 분리한다.
    this.sql.exec('CREATE TABLE IF NOT EXISTS completed (id INTEGER PRIMARY KEY)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v INTEGER NOT NULL)');
    // 많이 본 이벤트를 시간대로 쪼개 세어 둔 것. id = 센 로그의 첫 번호, v = { 이벤트 번호: [본 횟수, [접속 표시…]] }. 한 번 적으면 고치지 않는다
    this.sql.exec('CREATE TABLE IF NOT EXISTS seen (id INTEGER PRIMARY KEY, d TEXT NOT NULL, v TEXT NOT NULL)');
    // 나중에 늘어난 칸: 탭 방문 번호(s), 접속 IP(ip). 이미 있으면 그대로 둔다
    let cols = new Set();
    try {
      cols = new Set(this.sql.exec('PRAGMA table_info(ev)').toArray().map((c) => c.name));
    } catch {
      // 칸 목록을 읽지 못하면 아래에서 그냥 추가를 시도한다 (이미 있으면 오류가 나고 지나간다)
    }
    for (const [name, ddl] of [
      ['s', "ALTER TABLE ev ADD COLUMN s TEXT NOT NULL DEFAULT ''"],
      ['ip', "ALTER TABLE ev ADD COLUMN ip TEXT NOT NULL DEFAULT ''"],
    ]) {
      if (cols.has(name)) continue;
      try {
        this.sql.exec(ddl);
      } catch {
        // 다른 요청이 먼저 만들었으면 지나간다
      }
    }
    // 전에 쓰던 색인. 지울 때도 쓰기로 세므로 없앤다. 못 지워도 로그 수신은 계속돼야 한다
    try {
      this.sql.exec('DROP INDEX IF EXISTS idx_ev_n_id');
    } catch {}
    this.nextId = 0; // 다음 로그 번호 (0 이면 아직 읽지 않음)
    this.today = '';
    this.quotaDay = '';
    this.quotaCount = 0;
    this.ipCount = new Map(); // 오늘 IP 별로 저장한 건수 (메모리에만 둔다)
  }

  /** kv 표의 값 하나 (없으면 undefined) */
  kvGet(k) {
    return this.sql.exec('SELECT v FROM kv WHERE k = ?', k).toArray()[0]?.v;
  }

  kvSet(k, v) {
    this.sql.exec('INSERT INTO kv (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v', k, v);
  }

  /** 다음 로그 번호. 저장소가 깰 때 한 번만 읽는다 (마지막 한 행씩) */
  next() {
    if (this.nextId) return this.nextId;
    const lot = this.sql.exec('SELECT id, c FROM lot ORDER BY id DESC LIMIT 1').toArray()[0];
    const ev = this.sql.exec('SELECT id FROM ev ORDER BY id DESC LIMIT 1').toArray()[0];
    const day = this.sql.exec('SELECT first_id FROM day ORDER BY d DESC LIMIT 1').toArray()[0];
    this.nextId = Math.max(1, lot ? lot.id + lot.c : 0, ev ? ev.id + 1 : 0, day ? day.first_id : 0);
    return this.nextId;
  }

  /**
   * 오늘 저장한 건수. Cloudflare 한도와 같은 때(한국 오전 9시)에 0 으로 돌아간다.
   * 번호는 빠짐없이 이어지므로 번호 차이로 안다 (기록을 세지 않는다).
   */
  rollQuota(now) {
    const day = new Date(now).toISOString().slice(0, 10);
    if (this.quotaDay === day) return;
    let kept = null;
    try {
      kept = JSON.parse(this.kvGet('quota') ?? 'null');
    } catch {}
    if (kept?.d === day) this.quotaCount = Math.max(0, this.next() - kept.id);
    else {
      this.kvSet('quota', JSON.stringify({ d: day, id: this.next() }));
      this.quotaCount = 0;
    }
    this.quotaDay = day;
    this.ipCount.clear();
  }

  /** 날짜가 바뀌면 그날의 시작 번호를 적고, 보관 기간이 지난 로그를 지운다 */
  rollDay(day) {
    if (this.today === day) return;
    const known = this.sql.exec('SELECT first_id FROM day WHERE d = ?', day).toArray()[0];
    if (!known) {
      this.sql.exec('INSERT INTO day (d, first_id) VALUES (?, ?)', day, this.next());
      const cutoff = addDays(day, -LOG_KEEP_DAYS);
      const keep = this.sql.exec('SELECT MIN(first_id) AS id FROM day WHERE d >= ?', cutoff).one().id;
      if (keep) {
        // 다 지우지 못한 것은 다음 날 이어서 지운다
        const gone = this.sql.exec('DELETE FROM ev WHERE id IN (SELECT id FROM ev WHERE id < ? ORDER BY id LIMIT ?)', keep, DELETE_MAX).rowsWritten;
        if (gone < DELETE_MAX) this.sql.exec('DELETE FROM lot WHERE id IN (SELECT id FROM lot WHERE id < ? ORDER BY id LIMIT ?)', keep, DELETE_MAX - gone);
      }
      this.sql.exec('DELETE FROM day WHERE d < ?', cutoff);
    }
    this.today = day;
  }

  ingest(events, device, ip) {
    const now = Date.now();
    this.rollDay(kstDay(now));
    this.rollQuota(now);
    const mine = this.ipCount.get(ip) ?? 0;
    const room = Math.min(events.length, DAILY_CAP - this.quotaCount, IP_DAILY_CAP - mine);
    if (room <= 0) return 0;
    const rows = events.slice(0, room).map((e) => [now - (e.a || 0), e.n, e.p, e.r, e.s || '', e.d]);
    const id = this.next();
    this.sql.exec('INSERT INTO lot (id, c, dv, ip, b) VALUES (?, ?, ?, ?, ?)', id, rows.length, device, ip || '', JSON.stringify(rows));
    this.nextId = id + rows.length;
    this.quotaCount += rows.length;
    this.ipCount.set(ip, mine + rows.length);
    return rows.length;
  }

  /** 완료 맞추기: 문구가 틀린 IP 를 잠깐 잠근다 */
  doneFail(key) {
    const now = Date.now();
    if (this.doneLocked(key, now)) return;
    this.sql.exec('DELETE FROM auth_lock WHERE until <= ?', now);
    this.sql.exec('INSERT INTO auth_lock (k, until) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET until = excluded.until', key, now + DONE_LOCK_MS);
  }

  doneLocked(key, now) {
    return (this.sql.exec('SELECT until FROM auth_lock WHERE k = ?', key).toArray()[0]?.until ?? 0) > now;
  }

  /** 완료 목록은 kv 한 줄에 둔다 (맞출 때마다 읽기 한 줄) */
  doneList() {
    try {
      const list = JSON.parse(this.kvGet('done_list') ?? '[]');
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  }

  /** 바뀐 번호를 합치고 합친 목록을 돌려준다. 그날 처음 바뀔 때는 바꾸기 전 목록을 남긴다. 잠긴 동안에는 null */
  doneSync(key, add, remove, restore) {
    const now = Date.now();
    if (this.doneLocked(key, now)) return null;
    const old = this.doneList();
    let set = new Set(old);
    if (restore) {
      const kept = this.kvGet(`done_bak:${restore}`);
      if (!kept) return { error: 'no_backup' };
      set = new Set(JSON.parse(kept));
    }
    for (const id of remove) set.delete(id);
    for (const id of add) set.add(id);
    if (set.size > DONE_LIST_MAX) return { error: 'too_many' };
    const done = [...set].sort((a, b) => a - b);
    if (JSON.stringify(done) !== JSON.stringify(old)) {
      const day = kstDay(now);
      this.sql.exec('INSERT OR IGNORE INTO kv (k, v) VALUES (?, ?)', `done_bak:${day}`, JSON.stringify(old));
      this.sql.exec("DELETE FROM kv WHERE k >= 'done_bak:' AND k < ?", `done_bak:${addDays(day, -DONE_KEEP_DAYS)}`);
      this.kvSet('done_list', JSON.stringify(done));
    }
    return { done };
  }

  complete(ids) {
    const result = this.sql.exec(
      'INSERT OR IGNORE INTO completed(id) SELECT value FROM json_each(?)',
      JSON.stringify(ids));
    return { added: result.rowsWritten, ids };
  }

  /**
   * 최근 며칠 동안 여러 사람이 본 이벤트 번호. 열어 본 사람 가운데 원문까지 간 사람의 비율이 높은 순이다.
   * 적게 본 것이 우연히 앞서지 않게 「여섯 명 가운데 두 명이 갔다」를 모두에게 더해 셈한다.
   * 조회 수가 아니라 서로 다른 접속 수로 세어, 한 사람이 여러 번 열어도 한 번이다.
   * 자동 접속은 대부분 해외·영어 설정이라 한국에서 한국어로 연 것만 센다.
   * joined 는 원문으로 갔거나 완료를 누른 사람이 많은 순서다. 둘 다 한 사람은 한 번으로 친다.
   */
  popular() {
    const now = Date.now();
    try {
      const kept = JSON.parse(this.kvGet('popular') ?? 'null');
      if (Array.isArray(kept?.ids) && Array.isArray(kept.joined) && kept.at > now - POPULAR_COUNT_MS) return kept;
    } catch {}
    const old = addDays(kstDay(now), -POPULAR_DAYS);
    if (this.kvGet('seen_form') !== POPULAR_FORM) {
      this.sql.exec('DELETE FROM seen');
      this.kvSet('seen_to', 0);
      this.kvSet('seen_form', POPULAR_FORM);
    }
    // 지난번에 센 다음 번호부터 지금까지만 읽는다. 지나간 기록은 바뀌지 않으므로 다시 셀 까닭이 없다
    const done = this.kvGet('seen_to') ?? 0;
    const end = this.next();
    const days = this.sql.exec('SELECT d, first_id FROM day WHERE d > ? ORDER BY d', old).toArray();
    days.forEach((day, i) => {
      const a = Math.max(done, day.first_id);
      const z = days[i + 1]?.first_id ?? end;
      if (a >= z) return;
      const v = this.countSeen(a, z);
      if (Object.keys(v).length) this.sql.exec('INSERT OR REPLACE INTO seen (id, d, v) VALUES (?, ?, ?)', a, day.d, JSON.stringify(v));
    });
    this.kvSet('seen_to', end);
    this.sql.exec('DELETE FROM seen WHERE d <= ?', old);
    // 쪼개 세어 둔 것을 더한다 — 여러 날 본 사람도 한 번으로 센다
    const total = new Map();
    for (const row of this.sql.exec('SELECT v FROM seen')) {
      for (const [id, [n, marks, went]] of Object.entries(JSON.parse(row.v))) {
        const t = total.get(id) ?? { n: 0, who: new Set(), went: new Set() };
        t.n += n;
        for (const m of marks) t.who.add(m);
        for (const m of went) t.went.add(m);
        total.set(id, t);
      }
    }
    const rate = (t) => ([...t.went].filter((m) => t.who.has(m)).length + 2) / (t.who.size + 6);
    const ids = [...total]
      .filter(([, t]) => t.who.size >= POPULAR_MIN)
      .sort(([a, x], [b, y]) => rate(y) - rate(x) || y.who.size - x.who.size || y.n - x.n || (a < b ? -1 : 1))
      .slice(0, POPULAR_LIMIT)
      .map(([id]) => Number(id));
    const joined = [...total]
      .filter(([, t]) => t.went.size)
      .sort(([a, x], [b, y]) => y.went.size - x.went.size || Number(a) - Number(b))
      .slice(0, JOINED_LIMIT)
      .map(([id]) => Number(id));
    const out = { at: now, ids, joined };
    this.kvSet('popular', JSON.stringify(out));
    return out;
  }

  /** a 번부터 z 번 앞까지의 로그에서 이벤트 상세를 본 접속과, 원문으로 갔거나 완료를 누른 접속을 모은다 */
  countSeen(a, z) {
    const found = new Map();
    const korean = new Set(); // 지역과 언어는 화면을 연 기록에만 있다. 누른 기록은 같은 접속이 연 화면을 보고 가린다
    const add = (n, p, ip, d) => {
      const go = n === 'outbound_click' || (n === 'done_toggle' && d?.state !== 'off');
      if (!ip || (!go && n !== 'page_view')) return;
      if (!go) {
        if (!/^KR/i.test(d?._area ?? '') || !/^ko/i.test(d?.lang ?? '')) return;
        korean.add(shortMark(ip));
      }
      const id = go ? String(d?.item_id ?? '') : /^\/deal\/([1-9]\d*)\/$/.exec(p)?.[1];
      if (!/^[1-9]\d*$/.test(id ?? '') || !Number.isSafeInteger(Number(id))) return;
      const t = found.get(id) ?? { n: 0, who: new Set(), went: new Set() };
      if (!go) t.n += 1;
      (go ? t.went : t.who).add(shortMark(ip));
      found.set(id, t);
    };
    for (const row of this.sql.exec('SELECT n, p, ip, d FROM ev WHERE id >= ? AND id < ?', a, z)) {
      try {
        add(row.n, row.p, row.ip, JSON.parse(row.d));
      } catch {}
    }
    for (const lot of this.sql.exec('SELECT ip, b FROM lot WHERE id >= ? AND id < ?', a, z)) {
      try {
        for (const [, n, p, , , d] of JSON.parse(lot.b)) add(n, p, lot.ip, d);
      } catch {}
    }
    return Object.fromEntries([...found].map(([id, t]) => [id, [t.n, [...t.who], [...t.went].filter((m) => korean.has(m))]]).filter(([, [n, , went]]) => n || went.length));
  }

  /** after 번 다음 로그부터 limit 건 (번호 오름차순) */
  pull(after, limit) {
    const rows = [];
    for (const row of this.sql.exec('SELECT id, ts, n, p, r, dv, s, ip, d FROM ev WHERE id > ? ORDER BY id ASC LIMIT ?', after, limit + 1)) {
      let d = {};
      try {
        d = JSON.parse(row.d);
      } catch {}
      rows.push({ id: row.id, ts: row.ts, n: row.n, p: row.p, r: row.r, dv: row.dv, s: row.s, ip: row.ip, d });
    }
    // 옛 기록을 다 준 뒤에 묶음을 푼다. 묶음은 쪼개지 않으므로 limit 을 조금 넘길 수 있다 (묶음 하나는 MAX_BATCH 건까지)
    let more = rows.length > limit;
    if (more) rows.length = limit;
    else {
      for (const lot of this.sql.exec('SELECT id, dv, ip, b FROM lot WHERE id > ? ORDER BY id ASC LIMIT ?', after, limit + 1)) {
        if (rows.length >= limit) {
          more = true;
          break;
        }
        let list = [];
        try {
          list = JSON.parse(lot.b);
        } catch {}
        list.forEach(([ts, n, p, r, s, d], i) => rows.push({ id: lot.id + i, ts, n, p, r, dv: lot.dv, s, ip: lot.ip, d }));
      }
    }
    // 운영자가 올린 번호(/api/completions)와 운영자 브라우저에서 완료한 번호(기록 연동)를 합쳐서 내려 준다
    const completed_ids = [...new Set([...this.sql.exec('SELECT id FROM completed').toArray().map((row) => row.id), ...this.doneList()])].sort((a, b) => a - b);
    return { rows, next: rows.length ? rows[rows.length - 1].id : after, more, keepDays: LOG_KEEP_DAYS, completed_ids };
  }

  /** 이 IP(변환값)가 잠겼거나, 전체 차단기가 내려갔는지 */
  authLocked(key) {
    const now = Date.now();
    if (this.sql.exec('SELECT COUNT(*) AS c FROM auth_fail WHERE ts >= ?', now - AUTH_WINDOW_MS).one().c >= AUTH_MAX_FAILS) return true;
    return this.sql.exec('SELECT COUNT(*) AS c FROM auth_lock WHERE k = ? AND until > ?', key, now).one().c > 0;
  }

  authFail(key) {
    const now = Date.now();
    this.sql.exec('DELETE FROM auth_fail WHERE ts < ?', now - AUTH_WINDOW_MS);
    this.sql.exec('DELETE FROM auth_lock WHERE until <= ?', now);
    this.sql.exec('INSERT INTO auth_fail (ts) VALUES (?)', now);
    this.sql.exec('INSERT INTO auth_lock (k, until) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET until = excluded.until', key, now + AUTH_IP_LOCK_MS);
  }
}
