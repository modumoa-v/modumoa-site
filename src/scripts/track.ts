/**
 * 방문·행동 로그.
 *
 * 무엇을 기록하나
 *   page_view · deal_click · outbound_click · affiliate_click · nav_click · button_click
 *   done_toggle · save_toggle · search · input_use · faq_open · scroll_depth
 *   page_return(나갔다 돌아옴) · dead_click(안 눌리는 곳을 누름) · copy(글자 복사) · search_empty(못 찾은 검색어)
 *   ad_view · page_leave · pwa_install · js_error · perf(화면이 뜨는 데 걸린 시간, 자체 로그 전용)
 *
 * 어디로 보내나 (<html> 의 data-* 로 주입, 값이 없으면 그 경로는 꺼진다)
 *   data-ga-id        → Google 애널리틱스 4
 *   data-cf-beacon    → Cloudflare 웹 분석 (쿠키 없음, 페이지뷰만)
 *   data-log-endpoint → 자체 수집 주소 (sendBeacon, 탭 방문 번호만 붙는다)
 *
 * 개인정보를 덜 남기기 위한 규칙
 *   - 쿠키나 기기에 오래 남는 방문자 ID 를 만들지 않는다. 한 번의 방문 안에서 동작을 잇기 위한
 *     「탭 방문 번호」만 쓴다 — 탭마다 새로 만드는 무작위 값이고, 탭을 닫으면 사라진다 (sessionStorage).
 *   - 접속 IP 는 브라우저가 아니라 서버(worker/index.js)가 받아 적는다.
 *   - 주소의 쿼리스트링은 utm_* · f · lv · pf · rw · cat · source 만 남기고 버린다 (검색어 ?q= 포함).
 *   - 직접 입력한 글자는 메일·긴 숫자를 지우고 40자로 자른다. 금액은 구간으로만 남긴다.
 *   - 붙여 넣는 칸(textarea)은 내용을 읽지 않고 길이만 남긴다.
 *   - 외부 링크는 호스트 이름만 남긴다. 들어온 곳은 사이트 이름과 경로까지 남기고 쿼리스트링은 버린다.
 *   - 방문 단위 정보(첫 화면 여부·몇 번째 화면·재방문 여부)는 탭에만 남는 숫자와 기존 저장 기록의 유무로만 판단한다.
 *   - 보이는 화면 크기·배율·다크 모드·연결 종류 같은 표시 환경과 속도 숫자는 자체 로그에만 붙이고 GA 로는 보내지 않는다.
 *     기기를 가려내는 지문(canvas·폰트 목록 등)은 만들지 않는다.
 *   - 들어온 곳을 알 수 없는 방문을 가려내려고 새로고침 여부와 우리 사이트에서 새 탭으로 열었는지만 남긴다.
 *     광고·공유 링크의 추적 번호(fbclid·gclid 등)는 어느 서비스인지 이름만 남기고 번호는 버린다.
 *   - 복사한 글자의 내용은 읽지 않고 어느 구역에서 복사했는지만 남긴다.
 *   - 추적 거부 신호(GPC·DNT)나 「방문 통계 끄기」가 켜져 있으면 아무것도 보내지 않는다.
 */

import './sync';

export const NO_TRACK_KEY = 'modumoa:noTrack:v1';
const DEBUG_KEY = 'modumoa:trackDebug';

type Params = Record<string, string | number | boolean | undefined>;
interface LogEntry {
  name: string;
  params: Params;
  sent: boolean;
}
declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    __mmLog?: LogEntry[];
  }
}

const root = document.documentElement;
const GA_ID = root.dataset.gaId || '';
const CF_TOKEN = root.dataset.cfBeacon || '';
const ENDPOINT = root.dataset.logEndpoint || '';
const PAGE_TYPE = root.dataset.pageType || 'other';

function lsGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** 방문자가 추적을 원하지 않는다고 밝힌 경우 */
export function isOptedOut(): boolean {
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
  return lsGet(NO_TRACK_KEY) === '1' || nav.globalPrivacyControl === true || navigator.doNotTrack === '1';
}

const debug = lsGet(DEBUG_KEY) === '1' || /[?&]track_debug\b/.test(location.search);
const enabled = !isOptedOut() && !navigator.webdriver;
const hasSink = Boolean(GA_ID || ENDPOINT);

// ── 값 정리 ────────────────────────────────────────────────────────────────

/** 직접 입력한 글자에서 메일·긴 숫자를 지우고 자른다 */
export function cleanText(s: string, max = 40): string {
  return s
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[메일]')
    .replace(/\d[\d\s-]{5,}\d/g, '[숫자]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
    // 이모지가 반으로 잘려 깨진 글자가 남지 않게
    .replace(/[\uD800-\uDBFF]$/, '');
}

/** 금액은 구간으로만 남긴다 */
export function amountBucket(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '0';
  const steps: [number, string][] = [
    [1_000_000, '100만 미만'],
    [5_000_000, '100만~500만'],
    [10_000_000, '500만~1000만'],
    [30_000_000, '1000만~3000만'],
    [50_000_000, '3000만~5000만'],
    [100_000_000, '5000만~1억'],
    [300_000_000, '1억~3억'],
  ];
  for (const [limit, label] of steps) if (n < limit) return label;
  return '3억 이상';
}

const KEEP_QUERY = /^(utm_[a-z]+|f|lv|pf|rw|cat|source)$/;
/** 쿼리스트링에서 허용한 항목만 남긴 주소 */
function cleanUrl(href: string): string {
  try {
    const u = new URL(href, location.href);
    const kept = new URLSearchParams();
    u.searchParams.forEach((v, k) => {
      if (KEEP_QUERY.test(k)) kept.set(k, v.slice(0, 60));
    });
    const q = kept.toString();
    return u.origin + u.pathname + (q ? `?${q}` : '');
  } catch {
    return location.origin + location.pathname;
  }
}
/**
 * 들어온 곳의 자세한 정보 (다른 사이트에서 왔을 때만).
 * - ref_path: 사이트 이름 + 경로 (쿼리스트링은 버린다)
 * - search_kw: 검색 사이트가 넘겨준 검색어 (대부분의 검색엔진은 넘겨주지 않는다)
 */
function refDetail(): { ref_path?: string; search_kw?: string } {
  try {
    if (!document.referrer) return {};
    const u = new URL(document.referrer);
    if (u.host === location.host) return {};
    const kw = u.searchParams.get('query') || u.searchParams.get('q') || u.searchParams.get('wd') || u.searchParams.get('p') || '';
    const isSearch = /(^|\.)(naver|google|daum|bing|yahoo|zum|duckduckgo|nate)\./.test(u.host);
    return {
      ref_path: u.pathname && u.pathname !== '/' ? (u.host + u.pathname).slice(0, 100) : undefined,
      search_kw: isSearch && kw ? cleanText(kw, 40) : undefined,
    };
  } catch {
    return {};
  }
}

/**
 * 탭 방문 번호 — 한 번의 방문에서 본 화면과 누른 것을 순서대로 잇기 위한 무작위 10자.
 * sessionStorage 에만 두므로 탭을 닫으면 사라지고, 다른 탭·다른 날의 방문과는 이어지지 않는다.
 * 통계가 꺼져 있으면 만들지 않는다. 자체 로그에만 붙이고 GA 로는 보내지 않는다.
 */
const SID_KEY = 'modumoa:sid';
let sidCache: string | undefined;
function sessionId(): string {
  if (!enabled) return '';
  if (sidCache !== undefined) return sidCache;
  let sid = '';
  try {
    sid = sessionStorage.getItem(SID_KEY) || '';
    if (!/^[a-z0-9]{10}$/.test(sid)) {
      const ABC = 'abcdefghijklmnopqrstuvwxyz0123456789';
      const bytes = crypto.getRandomValues(new Uint8Array(10));
      sid = Array.from(bytes, (b) => ABC[b % ABC.length]).join('');
      sessionStorage.setItem(SID_KEY, sid);
    }
  } catch {
    sid = '';
  }
  sidCache = sid;
  return sid;
}

/** 이 탭에서 몇 번째로 본 화면인지 (탭을 닫으면 사라지는 숫자) */
function pageNumber(): number {
  if (!enabled) return 0;
  try {
    const n = Number(sessionStorage.getItem('modumoa:pv') || '0') + 1;
    sessionStorage.setItem('modumoa:pv', String(n));
    return n;
  } catch {
    return 0;
  }
}

/**
 * 전에 와 본 브라우저인지. 「와 본 적 있음」 표시 하나(예/아니오)만 남긴다 — 번호나 날짜는 남기지 않는다.
 */
const VISITED_KEY = 'modumoa:visited:v1';
function isReturning(): boolean {
  let seen = false;
  try {
    // 첫 화면은 열리자마자 modumoa:visit:v1 같은 기록을 먼저 남기므로, 아무 기록이나 보면 처음 온 사람도 다시 온 사람이 된다
    seen = localStorage.getItem(VISITED_KEY) !== null;
    if (enabled) localStorage.setItem(VISITED_KEY, '1');
  } catch {}
  return seen;
}

const widthBucket = (w: number): string => (w < 480 ? '~479 (휴대폰)' : w < 768 ? '480~767' : w < 1024 ? '768~1023 (태블릿)' : w < 1440 ? '1024~1439' : w < 1800 ? '1440~1799' : '1800~');

function refHost(): string {
  try {
    return document.referrer ? new URL(document.referrer).host : '';
  } catch {
    return '';
  }
}

/** 주소에 붙어 온 추적 번호의 종류 → 서비스 이름. 번호 자체는 읽지도 보내지도 않는다 */
const CLICK_IDS: [string, string][] = [
  ['fbclid', 'facebook'],
  ['igsh', 'instagram'],
  ['igshid', 'instagram'],
  ['gclid', 'google_ads'],
  ['NaPm', 'naver_ads'],
  ['n_media', 'naver_ads'],
  ['ttclid', 'tiktok'],
  ['twclid', 'x'],
];
/** 들어온 곳(referrer)이 비어 있을 때 어떤 접속인지 가려낼 단서 (자체 로그 전용) */
function entryHints(first: boolean): Params {
  const out: Params = {};
  try {
    const nav = performance.getEntriesByType?.('navigation')[0] as PerformanceNavigationTiming | undefined;
    out.nav = nav?.type; // navigate · reload · back_forward
    // 우리 사이트의 링크를 새 탭으로 연 것 — 새 방문이 아니라 이어서 보는 것이다
    if (first && refHost() === location.host) out.inner = 'y';
    const q = new URLSearchParams(location.search);
    out.click_src = CLICK_IDS.find(([k]) => q.has(k))?.[1];
  } catch {}
  return out;
}

// ── 전송 ───────────────────────────────────────────────────────────────────

let count = 0;
const MAX_EVENTS = 150;
/** 화면에 보인 이벤트 번호 목록(page_leave 의 seen)의 최대 글자 수 — worker/index.js 의 SEEN_IDS_MAX 와 같다 */
const SEEN_MAX = 480;

function gtag(..._args: unknown[]): void {
  // gtag 는 배열이 아니라 arguments 객체를 받아야 한다
  // eslint-disable-next-line prefer-rest-params
  (window.dataLayer = window.dataLayer || []).push(arguments);
}

function loadScript(src: string, attrs: Record<string, string> = {}): void {
  const s = document.createElement('script');
  s.src = src;
  s.async = true;
  for (const [k, v] of Object.entries(attrs)) s.setAttribute(k, v);
  document.head.appendChild(s);
}

function initSinks(): void {
  if (!enabled) return;
  if (GA_ID) {
    window.gtag = gtag;
    gtag('js', new Date());
    gtag('config', GA_ID, {
      send_page_view: false,
      // 광고 맞춤·교차 기기 식별에 쓰지 않는다
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
      page_location: cleanUrl(location.href),
      page_referrer: document.referrer ? cleanUrl(document.referrer) : undefined,
    });
    loadScript(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(GA_ID)}`);
  }
  if (CF_TOKEN) {
    loadScript('https://static.cloudflareinsights.com/beacon.min.js', { defer: '', 'data-cf-beacon': JSON.stringify({ token: CF_TOKEN }) });
  }
}

/** 자체 로그 대기열 — 15초마다, 20건이 차면, 화면을 떠날 때 한 번에 보낸다 */
const queue: { n: string; p: string; r: string; s?: string; d: Params; at: number }[] = [];
let flushTimer: number | undefined;
function flush(): void {
  window.clearTimeout(flushTimer);
  flushTimer = undefined;
  if (!queue.length) return;
  // 모았다가 보내므로 받은 시각만으로는 여러 기록이 같은 때에 일어난 것처럼 된다. 각 기록이 몇 ms 전 일인지(a)를 함께 보낸다.
  // 서버는 받은 시각을 바로잡는 데만 쓰고 따로 저장하지 않는다. 방문자 기기의 시계는 보내지 않는다
  const now = Date.now();
  const body = JSON.stringify({ b: queue.splice(0, queue.length).map(({ at, ...e }) => ({ ...e, a: Math.max(0, now - at) })) });
  try {
    // text/plain 으로 보내 사전 요청(preflight) 없이 전송한다
    navigator.sendBeacon(ENDPOINT, new Blob([body], { type: 'text/plain' }));
  } catch (err) {
    if (debug) console.debug('[track] 전송 실패', err);
  }
}
if (ENDPOINT) window.addEventListener('pagehide', flush);

/** 자체 로그에만 보내는 추가 값 (GA 로는 가지 않는다) */
interface OwnOptions {
  /** 자체 로그에만 붙이는 항목 */
  own?: Params;
  /** 이 이벤트 자체를 자체 로그에만 보낸다 */
  ownOnly?: boolean;
}

/** 이벤트 한 건을 기록한다. 페이지 스크립트에서도 불러 쓸 수 있다. */
export function track(name: string, params: Params = {}, opts: OwnOptions = {}): void {
  const clean: Params = { page_type: PAGE_TYPE };
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === '') continue;
    clean[k] = typeof v === 'string' ? v.slice(0, k === 'seen' ? SEEN_MAX : 100) : v;
  }
  let own: Params = clean;
  if (opts.own) {
    own = { ...clean };
    for (const [k, v] of Object.entries(opts.own)) {
      if (v === undefined || v === '') continue;
      own[k] = typeof v === 'string' ? v.slice(0, k === 'seen' ? SEEN_MAX : 100) : v;
    }
  }
  const send = enabled && hasSink && count < MAX_EVENTS;
  if (debug) {
    (window.__mmLog = window.__mmLog || []).push({ name, params: own, sent: send });
    if (window.__mmLog.length > 300) window.__mmLog.shift();
    console.debug('[track]', name, own, send ? '' : '(전송 안 함)');
  }
  if (!send) return;
  count += 1;

  // 로그 전송이 실패해도 화면 동작과 다음 기록에는 영향을 주지 않는다
  try {
    if (GA_ID && !opts.ownOnly) gtag('event', name, clean);
    // 자체 로그는 몇 건씩 묶어 보낸다 (요청 수를 줄이기 위해). 스크롤 단계는 떠날 때의 최대 위치로 충분해 보내지 않는다
    if (ENDPOINT && typeof navigator.sendBeacon === 'function' && name !== 'scroll_depth') {
      queue.push({ n: name, p: location.pathname, r: refHost(), s: sessionId() || undefined, d: own, at: Date.now() });
      // 화면을 떠나는 기록은 기다리지 않고 바로 보낸다 (탭이 닫히면 타이머가 돌지 않는다)
      if (queue.length >= 20 || name === 'page_leave') flush();
      else if (flushTimer === undefined) flushTimer = window.setTimeout(flush, 15000);
    }
  } catch (err) {
    if (debug) console.debug('[track] 전송 실패', err);
  }
}

// ── 자동 기록 ──────────────────────────────────────────────────────────────

/** 클릭한 요소가 속한 구역 이름 */
function sectionOf(el: Element): string {
  const box = el.closest<HTMLElement>('[data-track-section],section[aria-labelledby],section[aria-label],nav[aria-label],aside[aria-label],header,footer');
  if (!box) return 'main';
  if (box.dataset.trackSection) return box.dataset.trackSection;
  const labelled = box.getAttribute('aria-labelledby');
  if (labelled) return labelled.replace(/-heading$/, '');
  return box.getAttribute('aria-label') || box.tagName.toLowerCase();
}

/** 화면에 적힌 문구(사이트가 쓴 글자)를 짧게 */
const labelOf = (el: HTMLElement): string => cleanText(el.dataset.track || el.dataset.label || el.getAttribute('aria-label') || el.textContent || '', 40);

function dealIdOf(el: Element, path = ''): number | undefined {
  const fromPath = /^\/deal\/(\d+)\//.exec(path);
  if (fromPath) return Number(fromPath[1]);
  const card = el.closest<HTMLElement>('.event-card[data-id]');
  if (card) return Number(card.dataset.id);
  const here = /^\/deal\/(\d+)\//.exec(location.pathname);
  return here ? Number(here[1]) : undefined;
}

function positionOf(el: Element): number | undefined {
  const item = el.closest('.event-card, li');
  if (!item || !item.parentElement) return undefined;
  const siblings = Array.from(item.parentElement.children).filter((c) => c.tagName === item.tagName && !(c as HTMLElement).hidden);
  const i = siblings.indexOf(item);
  // 쪽을 넘기는 목록은 앞쪽까지 합친 순번
  return i >= 0 ? i + 1 + (Number(item.parentElement.dataset.from) || 0) : undefined;
}

// 떠날 때 함께 남기는 것: 누른 횟수, 처음 누르기까지 걸린 시간, 마지막으로 누른 곳
let clicks = 0;
let firstClick = 0;
let lastGo = { to: '', at: 0 };
const go = (to: string): void => {
  lastGo = { to, at: Date.now() };
};
let deadClicks = 0;

/** 링크도 단추도 아닌 글자·그림을 누른 것 — 눌릴 것으로 보이는데 안 눌리는 곳을 찾는다 */
function onDeadClick(t: Element): void {
  const quiz = t.closest('[data-quiz-row] dd, [data-qp-copy], [data-qp-one]');
  if (quiz) return void track('copy', { section: 'quiz' }, { ownOnly: true });
  if (deadClicks >= 3 || t.closest('input,select,textarea,label,summary,.prose-mm') || getSelection()?.toString()) return;
  const hasText = Array.from(t.childNodes).some((n) => n.nodeType === 3 && n.nodeValue!.trim());
  if (!hasText && !(t instanceof SVGElement) && t.tagName !== 'IMG') return;
  deadClicks += 1;
  track('dead_click', { label: cleanText(t.textContent || t.tagName, 30), section: sectionOf(t) }, { ownOnly: true });
}

function onClick(e: MouseEvent): void {
  const t = e.target as Element | null;
  if (!t || !t.closest) return;
  clicks += 1;
  if (!firstClick) firstClick = performance.now();

  // 완료·찜 표시
  const doneBtn = t.closest<HTMLElement>('[data-done-toggle],[data-done-for]');
  const saveBtn = t.closest<HTMLElement>('[data-save-for]');
  if (doneBtn || saveBtn) {
    const btn = (doneBtn || saveBtn)!;
    const id = Number(btn.dataset.doneFor || btn.dataset.saveFor) || dealIdOf(btn);
    // 눌린 뒤의 상태는 다음 틱에 반영된다
    window.setTimeout(() => track(doneBtn ? 'done_toggle' : 'save_toggle', { item_id: id, state: btn.getAttribute('aria-pressed') === 'true' ? 'on' : 'off', section: sectionOf(btn) }), 0);
    return;
  }

  const link = t.closest<HTMLAnchorElement>('a[href]');
  if (link) {
    const raw = link.getAttribute('href') || '';
    if (raw.startsWith('#')) return void track('nav_click', { link_path: raw.slice(0, 40), section: sectionOf(link), label: labelOf(link) });
    if (raw.startsWith('mailto:')) return void track('outbound_click', { link_kind: 'mailto', section: sectionOf(link) });
    let url: URL;
    try {
      url = new URL(link.href);
    } catch {
      return;
    }
    const base = { section: sectionOf(link), label: labelOf(link), position: positionOf(link) };
    if (url.host !== location.host) {
      const affiliate = /\bsponsored\b/.test(link.rel);
      go(url.host);
      track(affiliate ? 'affiliate_click' : 'outbound_click', {
        ...base,
        link_host: url.host,
        item_id: dealIdOf(link),
        // 제휴 카드(affiliates.json)라면 어느 제휴·어느 네트워크인지 남긴다
        offer_id: link.dataset.offerId,
        network: link.dataset.offerNetwork,
      });
    } else if (/^\/deal\/\d+\//.test(url.pathname)) {
      go('이벤트 상세');
      track('deal_click', { ...base, item_id: dealIdOf(link, url.pathname), link_path: url.pathname });
    } else {
      go('사이트 안 다른 화면');
      track('nav_click', { ...base, link_path: url.pathname });
    }
    return;
  }

  const btn = t.closest<HTMLElement>('button,[role="button"],summary');
  if (btn && btn.tagName !== 'SUMMARY') {
    const facetKey = btn.dataset.facet ? `${btn.dataset.facet}:${btn.dataset.value || ''}` : '';
    const key = facetKey || btn.dataset.viewBtn || btn.dataset.mode || btn.dataset.amount || btn.id || '';
    window.setTimeout(() => {
      const pressed = btn.getAttribute('aria-pressed') ?? btn.dataset.active;
      track('button_click', {
        label: labelOf(btn),
        // 금액 버튼은 사이트가 정해 둔 값이라 그대로 남겨도 된다
        button_key: key.slice(0, 40),
        state: pressed == null ? undefined : pressed === 'true' ? 'on' : 'off',
        section: sectionOf(btn),
      });
    }, 0);
  } else if (!btn) onDeadClick(t);
}

// 입력 칸: 같은 칸·같은 값은 한 번만
const lastValue = new Map<string, string>();
const timers = new Map<string, number>();

function describeInput(el: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement): { name: string; params: Params } | null {
  const field = el.id || el.getAttribute('name') || el.tagName.toLowerCase();
  const section = sectionOf(el);
  if (el instanceof HTMLTextAreaElement) return { name: 'input_use', params: { field, value: `길이 ${el.value.length}`, section } };
  if (el instanceof HTMLSelectElement) return { name: 'input_use', params: { field, value: el.value.slice(0, 40), section } };
  const type = el.type;
  if (type === 'password' || type === 'email' || type === 'tel' || type === 'hidden' || type === 'file') return null;
  if (type === 'checkbox') return { name: 'input_use', params: { field, value: el.checked ? 'on' : 'off', section } };
  if (type === 'radio') return el.checked ? { name: 'input_use', params: { field, value: el.value.slice(0, 40), section } } : null;
  if (type === 'search' || /search|query|^q$/i.test(field)) {
    const term = cleanText(el.value, 40);
    return term.length >= 2 ? { name: 'search', params: { search_term: term, section } } : null;
  }
  const numeric = type === 'number' || el.inputMode === 'numeric' || el.inputMode === 'decimal';
  if (numeric) {
    const n = Number(el.value.replace(/[^\d.]/g, ''));
    if (!n) return null;
    // 금액은 구간으로만 남긴다 (개인정보처리방침). 금리·기간·나이처럼 금액이 아닌 칸만 그대로 적고, 새로 생긴 칸은 금액으로 본다
    const plain = /-(rate|period|age)$/.test(field);
    const won = field === 's-annual' && n < 1_000_000 ? n * 10_000 : n; // 연봉 칸은 만 원 단위
    return { name: 'input_use', params: { field, value: plain ? String(Math.min(n, 1000)) : amountBucket(won), section } };
  }
  return { name: 'input_use', params: { field, value: cleanText(el.value, 40), section } };
}

/** 검색 결과가 하나도 없으면 그 검색어를 남긴다 — 무엇을 찾다가 못 찾았는지 */
let lastEmpty = '';
function checkEmpty(term: string): void {
  window.setTimeout(() => {
    if (term === lastEmpty) return;
    const none = document.getElementById('empty-state');
    const status = document.querySelector<HTMLElement>('[data-list-search-status]:not([hidden])');
    if (!((none && !none.hidden) || document.querySelector('#search-note[data-none]') || (status && !/^\d/.test(status.textContent || '1')))) return;
    lastEmpty = term;
    track('search_empty', { search_term: term }, { ownOnly: true });
  }, 1500);
}

function onInput(e: Event, delay: number): void {
  const el = e.target;
  if (!(el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement)) return;
  const key = el.id || el.getAttribute('name') || el.tagName;
  window.clearTimeout(timers.get(key));
  timers.set(
    key,
    window.setTimeout(() => {
      const d = describeInput(el);
      if (!d) return;
      const sig = JSON.stringify(d.params);
      if (lastValue.get(key) === sig) return;
      lastValue.set(key, sig);
      track(d.name, d.params);
      if (d.name === 'search') checkEmpty(String(d.params.search_term));
    }, delay),
  );
}

function watchScroll(): void {
  const marks = [25, 50, 75, 90];
  let maxPct = 0;
  let ticking = false;
  const measure = () => {
    ticking = false;
    // 휴대폰에서는 문서가 아니라 안쪽 상자(#page-scroll)가 스크롤된다
    const box = document.getElementById('page-scroll');
    const inner = !!box && getComputedStyle(box).overflowY !== 'visible';
    const doc = document.documentElement;
    const scrollable = inner ? box!.scrollHeight - box!.clientHeight : doc.scrollHeight - window.innerHeight;
    if (scrollable < 400) return; // 한 화면짜리 페이지는 재지 않는다
    const pct = Math.round(((inner ? box!.scrollTop : window.scrollY) / scrollable) * 100);
    if (pct <= maxPct) return;
    while (marks.length && pct >= marks[0]) track('scroll_depth', { percent: marks.shift() });
    maxPct = pct;
  };
  // capture: 안쪽 상자의 scroll 은 위로 전달되지 않으므로 내려가는 단계에서 잡는다 (문서 스크롤도 함께 잡힌다)
  document.addEventListener(
    'scroll',
    () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(measure);
      }
    },
    { passive: true, capture: true },
  );

  // 떠날 때: 머문 시간(구간)과 가장 멀리 내린 위치
  const started = Date.now();
  let left = false;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'hidden' || left) return;
    left = true;
    const sec = Math.round((Date.now() - started) / 1000);
    const stay = sec < 10 ? '10초 미만' : sec < 30 ? '10~30초' : sec < 60 ? '30~60초' : sec < 180 ? '1~3분' : sec < 600 ? '3~10분' : '10분 이상';
    track(
      'page_leave',
      { stay, max_scroll: Math.min(100, maxPct) },
      { own: { sec: Math.min(sec, 7200), clicks: clicks || undefined, first_click: firstClick ? Math.max(1, Math.round(firstClick / 1000)) : undefined, ...seenDeals() } },
    );
  });
}

/** 한가할 때 한 번 — 화면이 뜨고 눌리는 것을 늦추지 않는다 */
const whenIdle = (fn: () => void): void => {
  if (typeof requestIdleCallback === 'function') requestIdleCallback(fn, { timeout: 4000 });
  else window.setTimeout(fn, 1500);
};

/** 목록에서 실제로 보인 이벤트 (0.7초 넘게 60% 이상 보인 것). 떠날 때 번호만 모아 한 번에 보낸다 */
const SEEN_WATCH = 300;
const seen = new Set<number>();
const inView = new Map<Element, number>();
const dealBoxes = new WeakMap<Element, number>();
function settle(box: Element, until: number): void {
  const from = inView.get(box);
  inView.delete(box);
  const id = dealBoxes.get(box);
  if (from !== undefined && id && until - from >= 700) seen.add(id);
}
function seenDeals(): Params {
  const now = performance.now();
  for (const box of Array.from(inView.keys())) settle(box, now);
  let ids = '';
  for (const id of seen) {
    const next = ids ? `${ids},${id}` : String(id);
    if (next.length > SEEN_MAX) break;
    ids = next;
  }
  return ids ? { seen: ids, seen_n: seen.size } : {};
}
function watchSeen(): void {
  if (!enabled || !ENDPOINT || !('IntersectionObserver' in window)) return;
  const io = new IntersectionObserver(
    (entries) => {
      for (const en of entries) {
        if (en.isIntersecting) inView.set(en.target, en.time);
        else settle(en.target, en.time);
      }
    },
    { threshold: 0.6 },
  );
  let watched = 0;
  const scan = (): void => {
    for (const a of document.querySelectorAll<HTMLAnchorElement>('main a[href^="/deal/"]')) {
      if (watched >= SEEN_WATCH) return;
      const box = a.closest('.event-card, li, tr') || a;
      const id = Number(/^\/deal\/(\d+)\//.exec(a.getAttribute('href') || '')?.[1]);
      if (!id || dealBoxes.has(box)) continue;
      dealBoxes.set(box, id);
      watched += 1;
      io.observe(box);
    }
  };
  whenIdle(scan);
  // 「더 보기」나 조건을 눌러 새로 나온 줄도 본다
  let timer: number | undefined;
  document.addEventListener('click', () => {
    if (watched >= SEEN_WATCH) return;
    window.clearTimeout(timer);
    timer = window.setTimeout(() => whenIdle(scan), 800);
  }, { passive: true });
}

/** 다른 앱·탭으로 나갔다가 돌아온 것 — 참여하러 간 사람이 다시 오는지 본다 */
function watchReturn(): void {
  let hiddenAt = 0;
  let to = '';
  let n = 0;
  document.addEventListener('visibilitychange', () => {
    const now = Date.now();
    if (document.visibilityState === 'hidden') {
      hiddenAt = now;
      to = now - lastGo.at < 3000 ? lastGo.to : '';
      flush();
      return;
    }
    const sec = Math.round((now - hiddenAt) / 1000);
    if (!hiddenAt || sec < 1 || n >= 5) return;
    n += 1;
    const away = sec < 10 ? '10초 미만' : sec < 60 ? '10~60초' : sec < 300 ? '1~5분' : sec < 1800 ? '5~30분' : '30분 이상';
    track('page_return', { away, after: to || '다른 앱·탭', item_id: dealIdOf(document.body) }, { ownOnly: true });
  });
}

/**
 * 표시 환경 (자체 로그 전용). 값은 구간·종류로만 남긴다 — 기기를 가려내는 데 쓰지 않는다.
 * - vp: 보이는 화면 크기를 100px 단위로 (예: 400x800)
 * - dpr: 화면 배율 (1, 2, 3 …)
 */
function displayInfo(): Params {
  const out: Params = {};
  try {
    const r = (n: number) => Math.max(100, Math.round(n / 100) * 100);
    if (window.innerWidth && window.innerHeight) out.vp = `${r(window.innerWidth)}x${r(window.innerHeight)}`;
    const dpr = Math.round((window.devicePixelRatio || 1) * 2) / 2;
    if (dpr > 0 && dpr <= 5) out.dpr = dpr;
    if (window.matchMedia) out.dark = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'y' : 'n';
    const conn = (navigator as Navigator & { connection?: { effectiveType?: string; saveData?: boolean } }).connection;
    if (conn?.effectiveType) out.conn = String(conn.effectiveType).slice(0, 8) + (conn.saveData ? ' 절약' : '');
    out.touch = navigator.maxTouchPoints > 0 ? 'y' : 'n';
  } catch {}
  return out;
}

/**
 * 실제 방문자 기준 속도 — 화면마다 한 번, 화면을 떠날 때 보낸다 (자체 로그 전용).
 * 숫자만 남긴다: ttfb·fcp·lcp·dcl·load 는 밀리초, cls 는 1000 을 곱한 정수.
 * 첫 응답(ttfb)이 어디서 걸렸는지 나눈 것: pre 요청 전 대기 · dns 주소 찾기 · tcp 연결 · tls 암호 맞추기 · wait 요청 뒤 서버 답 · body 내용 받기. 0(이어 쓴 연결)은 남기지 않는다.
 */
function watchPerf(): void {
  if (!ENDPOINT || !enabled || typeof PerformanceObserver !== 'function') return;
  let lcp = 0;
  let cls = 0;
  let fcp = 0;
  const observe = (type: string, fn: (e: PerformanceEntry) => void): void => {
    try {
      new PerformanceObserver((list) => list.getEntries().forEach(fn)).observe({ type, buffered: true });
    } catch {
      // 이 브라우저가 모르는 종류면 건너뛴다
    }
  };
  observe('largest-contentful-paint', (e) => {
    lcp = e.startTime;
  });
  observe('layout-shift', (e) => {
    const shift = e as PerformanceEntry & { value?: number; hadRecentInput?: boolean };
    // 방문자가 방금 누른 것 때문에 움직인 것은 세지 않는다
    if (!shift.hadRecentInput) cls += shift.value || 0;
  });
  observe('paint', (e) => {
    if (e.name === 'first-contentful-paint') fcp = e.startTime;
  });

  let sent = false;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'hidden' || sent) return;
    sent = true;
    const ms = (n: number | undefined): number | undefined => (typeof n === 'number' && n > 0 && n < 600000 ? Math.round(n) : undefined);
    const nav = performance.getEntriesByType?.('navigation')[0] as PerformanceNavigationTiming | undefined;
    const gap = (from: number | undefined, to: number | undefined): number | undefined => (from && to ? ms(to - from) : undefined);
    const params: Params = {
      ttfb: ms(nav?.responseStart),
      pre: ms(nav?.domainLookupStart),
      dns: gap(nav?.domainLookupStart, nav?.domainLookupEnd),
      tcp: gap(nav?.connectStart, nav?.secureConnectionStart),
      tls: gap(nav?.secureConnectionStart, nav?.connectEnd),
      wait: gap(nav?.requestStart, nav?.responseStart),
      body: gap(nav?.responseStart, nav?.responseEnd),
      fcp: ms(fcp),
      lcp: ms(lcp),
      dcl: ms(nav?.domContentLoadedEventEnd),
      load: ms(nav?.loadEventEnd),
      cls: Math.min(5000, Math.round(cls * 1000)),
      nav_type: nav?.type,
    };
    // 화면이 한 번도 그려지지 않았으면(뒤에서 열린 탭 등) 보낼 것이 없다
    if (params.ttfb === undefined && params.lcp === undefined) return;
    track('perf', params, { ownOnly: true });
  });
}

function watchAds(): void {
  if (!('IntersectionObserver' in window)) return;
  const seen = new WeakSet<Element>();
  const io = new IntersectionObserver(
    (entries) => {
      for (const en of entries) {
        if (!en.isIntersecting || seen.has(en.target)) continue;
        seen.add(en.target);
        io.unobserve(en.target);
        const el = en.target as HTMLElement;
        track('ad_view', { placement: el.dataset.adPlacement || el.dataset.offerId || 'unknown', kind: el.dataset.offerId ? 'affiliate' : 'ad' });
      }
    },
    { threshold: 0.5 },
  );
  document.querySelectorAll('[data-ad-placement],[data-offer-id]').forEach((el) => io.observe(el));
}

function init(): void {
  initSinks();

  const ref = refHost();
  // 저장 기록을 보기 전에 먼저 판단한다 (이 화면이 기록을 남기기 전)
  const returning = isReturning();
  const nth = pageNumber();
  const q = new URLSearchParams(location.search);
  // 속도 기록은 page_leave 보다 먼저 대기열에 들어가야 같은 전송에 실린다 (watchScroll 보다 먼저 건다)
  watchPerf();
  track(
    'page_view',
    {
      ...refDetail(),
      // 방문의 첫 화면인지, 이 탭에서 몇 번째 화면인지
      entry: nth === 1 ? 'y' : undefined,
      nth: nth || undefined,
      visitor: returning ? '재방문' : '첫 방문',
      utm_source: q.get('utm_source') || q.get('source') || undefined,
      utm_medium: q.get('utm_medium') || undefined,
      utm_campaign: q.get('utm_campaign') || undefined,
      screen: widthBucket(window.innerWidth),
      lang: (navigator.language || '').slice(0, 5) || undefined,
      page_location: cleanUrl(location.href),
      page_title: document.title.slice(0, 100),
      item_id: dealIdOf(document.body),
      referrer_host: ref && ref !== location.host ? ref : undefined,
      // 홈 화면에 추가해 연 경우
      display_mode: window.matchMedia?.('(display-mode: standalone)').matches ? 'standalone' : undefined,
    },
    { own: { ...displayInfo(), ...entryHints(nth === 1) } },
  );

  document.addEventListener('click', onClick, true);
  document.addEventListener('change', (e) => onInput(e, 0), true);
  document.addEventListener('input', (e) => onInput(e, 1500), true);
  // <details> 의 toggle 은 버블링하지 않아 캡처 단계에서 받는다
  document.addEventListener(
    'toggle',
    (e) => {
      const d = e.target as HTMLDetailsElement;
      if (d.tagName !== 'DETAILS' || !d.open) return;
      track('faq_open', { label: cleanText(d.querySelector('summary')?.textContent || '', 60), section: sectionOf(d) });
    },
    true,
  );
  watchScroll();
  watchReturn();
  watchSeen();
  watchAds();
  let copies = 0;
  document.addEventListener('copy', (e) => {
    const el = e.target instanceof Element ? e.target : (e.target as Node | null)?.parentElement;
    if (!el || el.closest('input,textarea') || copies >= 5) return;
    copies += 1;
    track('copy', { section: sectionOf(el), item_id: dealIdOf(el) }, { ownOnly: true });
  });
  // 다른 화면의 검색창에서 넘어온 검색
  const asked = cleanText(q.get('q') || '', 40);
  if (asked.length >= 2) checkEmpty(asked);
  window.addEventListener('appinstalled', () => track('pwa_install'));

  let errors = 0;
  window.addEventListener('error', (e) => {
    if (errors++ >= 3) return;
    const file = (e.filename || '').split('?')[0].split('/').pop() || '';
    track('js_error', { message: cleanText(e.message || '', 80), file: file.slice(0, 40), line: e.lineno || undefined });
  });
}

try {
  init();
} catch (err) {
  if (debug) console.debug('[track] 초기화 실패', err);
}
