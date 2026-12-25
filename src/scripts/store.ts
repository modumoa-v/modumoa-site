/** 브라우저 저장소(localStorage) 접근 — 여기서는 서버로 아무것도 보내지 않는다 (기록 연동을 켠 브라우저의 전송은 sync.ts) */
export const DONE_KEY = 'modumoa:done:v1';
export const SAVED_KEY = 'modumoa:saved:v1';
export const HIDE_DONE_KEY = 'modumoa:hideDone:v1';
/** PC 목록에서 찜한 것을 숨길지 */
export const HIDE_SAVED_KEY = 'modumoa:hideSaved:v1';
export const SEEN_KEY = 'modumoa:seenMaxId:v1';
/** 이벤트 목록을 「목록」으로 볼지 (기본은 격자) */
export const LIST_VIEW_KEY = 'modumoa:listView:v1';
/** 상세 필터를 펼쳐 뒀는지 ('1' 펼침 · '0' 접음) */
export const FILTERS_OPEN_KEY = 'modumoa:filtersOpen:v2';
/** 한 번에 보여 줄 이벤트 수 */
export const PAGE_SIZE_KEY = 'modumoa:pageSize:v1';
/** 이벤트 목록 정렬 ('best' 추천순 · 'deadline' 마감 임박순) */
export const SORT_KEY = 'modumoa:sort:v2';
/** 기록 연동(운영자용) 문구와 마지막으로 보낸 시각 — src/scripts/sync.ts */
export const OWNER_KEY = 'modumoa:owner:v1';
export const OWNER_SENT_KEY = 'modumoa:ownerSent:v1';
export const CHANGE_EVENT = 'modumoa:change';

export function readSet(key: string): Set<number> {
  try {
    const raw = localStorage.getItem(key);
    const arr = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(arr) ? arr.map(Number).filter((n) => Number.isFinite(n)) : []);
  } catch {
    return new Set();
  }
}

export function writeSet(key: string, set: Set<number>): void {
  try {
    localStorage.setItem(key, JSON.stringify([...set]));
  } catch {
    /* 저장 불가 환경(사생활 보호 모드 등) — 무시 */
  }
  document.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: { key } }));
}

/** 토글 후의 상태(true = 들어 있음)를 돌려준다 */
export function toggleIn(key: string, id: number): boolean {
  const set = readSet(key);
  const on = !set.has(id);
  if (on) set.add(id);
  else set.delete(id);
  writeSet(key, set);
  return on;
}

export function readFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}
export function writeFlag(key: string, v: boolean): void {
  try {
    localStorage.setItem(key, v ? '1' : '0');
  } catch {
    /* ignore */
  }
}

export function readNumber(key: string): number | null {
  try {
    const v = localStorage.getItem(key);
    return v == null ? null : Number(v);
  } catch {
    return null;
  }
}
export function writeNumber(key: string, n: number): void {
  try {
    localStorage.setItem(key, String(n));
  } catch {
    /* ignore */
  }
}

export function readText(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
export function writeText(key: string, v: string): void {
  try {
    localStorage.setItem(key, v);
  } catch {
    /* ignore */
  }
}

/** 한국 시간 기준 오늘 */
export function kstToday(): { iso: string; dow: number } {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? '0');
  const y = get('year');
  const m = get('month');
  const d = get('day');
  return {
    iso: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
    dow: new Date(Date.UTC(y, m - 1, d)).getUTCDay(),
  };
}

export function addDays(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

export function daysBetween(fromISO: string, toISO: string): number {
  const [fy, fm, fd] = fromISO.split('-').map(Number);
  const [ty, tm, td] = toISO.split('-').map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86400000);
}
