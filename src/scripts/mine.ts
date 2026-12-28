/**
 * 「찜·완료」를 열자마자 그리기 위해, 완료·찜한 이벤트의 제목·경품·날짜를 이 브라우저에 함께 저장해 둔다.
 * 서버로 보내는 것은 없다. 원본은 /data/events-lite.json 이고, 여기에는 내가 표시한 이벤트만 남긴다.
 */
import { CHANGE_EVENT, DONE_KEY, SAVED_KEY, kstToday, readSet, readText, writeSet, writeText } from './store';

export interface Lite {
  id: number;
  title: string;
  org: string;
  reward: string;
  deadline: string;
  announce: string;
  /** 폰 티켓에 적는 짧은 말: 그림 · 경품 이름 · 인원 · 주최(줄였을 때만) · 할 일 (src/pages/data/events-lite.json.ts) */
  pic?: string;
  name?: string;
  people?: string;
  by?: string;
  how?: string;
  /** 마감한 지 오래돼 사이트 목록에서 내려간 이벤트 — 저장해 둔 내용으로만 보여 준다 */
  gone?: true;
}
interface Cache {
  /** 저장할 때 찾아본 번호 — 목록에서 이미 내려간 이벤트도 「찾아봤음」으로 남긴다 */
  ids: number[];
  items: Lite[];
}
const CACHE_KEY = 'modumoa:myCache:v1';
const LITE_URL = '/data/events-lite.json';
const myIds = () => new Set([...readSet(SAVED_KEY), ...readSet(DONE_KEY)]);

function readCache(): Cache | null {
  try {
    const c = JSON.parse(readText(CACHE_KEY) || 'null');
    return c && Array.isArray(c.ids) && Array.isArray(c.items) ? c : null;
  } catch {
    return null;
  }
}
/** 저장해 둔 내용. 지금 기록을 모두 담고 있을 때만 준다 (일부만 있으면 null) */
export function cachedMine(): Lite[] | null {
  const mine = myIds();
  if (!mine.size) return [];
  const c = readCache();
  if (!c) return null;
  const known = new Set(c.ids);
  return [...mine].every((id) => known.has(id)) ? c.items : null;
}

/** 참여하지 못하고 끝난 찜은 이레 동안 「종료」 도장을 찍어 보여 준 뒤 푼다. 이 날보다 먼저 끝난 것이 풀 것 */
const keepFrom = () => new Date(Date.parse(kstToday().iso) - 7 * 864e5).toISOString().slice(0, 10);
/** 저장해 둔 내용으로 보아 끝난 찜: 마감이 지났거나 목록에서 내려갔는데 참여하지 못한 것 */
function overSaved(): Set<number> {
  const today = kstToday().iso;
  const done = readSet(DONE_KEY);
  const saved = readSet(SAVED_KEY);
  return new Set((readCache()?.items ?? []).filter((it) => saved.has(it.id) && !done.has(it.id) && (it.gone || it.deadline < today)).map((it) => it.id));
}
/** 끝난 것과 완료한 것을 뺀 찜 */
export function openSaved(): Set<number> {
  const saved = readSet(SAVED_KEY);
  if (saved.size) for (const id of [...overSaved(), ...readSet(DONE_KEY)]) saved.delete(id);
  return saved;
}
/**
 * 참여하지 못하고 끝난 지 이레가 지난 찜을 푼다. 완료한 것은 그대로 둔다.
 * 마감이 늘어난 것까지 풀지 않도록 방금 받은 목록으로만 정한다. 목록보다 새 이벤트(번호가 더 큰 것)는 건드리지 않는다.
 */
function dropOver(all: Lite[]): void {
  const from = keepFrom();
  const done = readSet(DONE_KEY);
  const saved = readSet(SAVED_KEY);
  const now = new Map([...(readCache()?.items ?? []), ...all].map((it) => [it.id, it]));
  const newest = all.reduce((n, it) => Math.max(n, it.id), 0);
  const left = [...saved].filter((id) => {
    const it = now.get(id);
    return done.has(id) || (it ? it.deadline >= from : id > newest);
  });
  if (left.length !== saved.size) writeSet(SAVED_KEY, new Set(left));
}

let list: Promise<Lite[]> | null = null;
/** 이벤트 목록을 받아 내가 표시한 것에 해당하는 것만 저장하고 돌려준다. 파일은 한 화면에서 한 번만 받는다 (이미 받고 있으면 started 로 넘긴다) */
export async function refreshMine(started: Promise<Lite[]> | null = null): Promise<Lite[]> {
  list ??= started ?? fetch(LITE_URL).then((r) => {
    if (!r.ok) throw new Error(String(r.status));
    return r.json();
  });
  try {
    const all = await list;
    storeMine(all);
    // 「찜·완료」를 보는 동안에는 줄이 눈앞에서 사라지지 않게 떠날 때 푼다
    if (document.getElementById('my-root')) window.addEventListener('pagehide', () => dropOver(all), { once: true });
    else dropOver(all);
    document.querySelector('.my-link')?.toggleAttribute('data-on', openSaved().size > 0);
    return cachedMine() ?? all;
  } catch (e) {
    list = null;
    throw e;
  }
}
/** 이 화면을 연 뒤로 본 것 — 표시를 지웠다가 「되돌리기」를 눌러도 내려간 이벤트의 내용이 남게 */
const held = new Map<number, Lite>();
function storeMine(all: Lite[]): void {
  const mine = myIds();
  const items = all.filter((it) => mine.has(it.id));
  const have = new Set(items.map((it) => it.id));
  // 목록에서 내려갔어도 내가 표시한 것은 계속 볼 수 있게 저장해 둔 내용을 남긴다
  for (const it of readCache()?.items ?? []) held.set(it.id, it);
  const old = [...held.values()].filter((it) => mine.has(it.id) && !have.has(it.id)).map((it) => ({ ...it, gone: true as const }));
  writeText(CACHE_KEY, JSON.stringify({ ids: [...mine], items: [...items, ...old] } satisfies Cache));
}

/** 완료·찜이 바뀌면 다음에 「찜·완료」를 열 때 쓸 내용을 미리 저장한다 */
let timer = 0;
document.addEventListener(CHANGE_EVENT, (e) => {
  const key = (e as CustomEvent<{ key?: string }>).detail?.key;
  if (key !== DONE_KEY && key !== SAVED_KEY) return;
  window.clearTimeout(timer);
  timer = window.setTimeout(() => {
    // 지우기만 했다면 이미 가진 내용으로 충분하다
    const have = cachedMine();
    if (have) storeMine(have);
    else refreshMine().catch(() => {});
  }, 150);
});

// 이 기능이 생기기 전부터 기록이 있던 브라우저이거나 끝난 찜이 있으면 한가할 때 한 번 받아 맞춘다
window.addEventListener('load', () => {
  window.setTimeout(() => {
    const from = keepFrom();
    const done = readSet(DONE_KEY);
    if (!cachedMine() || (readCache()?.items ?? []).some((it) => it.deadline < from && !done.has(it.id))) refreshMine().catch(() => {});
  }, 1500);
});
