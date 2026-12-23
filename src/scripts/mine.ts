/**
 * 「찜·완료」를 열자마자 그리기 위해, 완료·찜한 이벤트의 제목·경품·날짜를 이 브라우저에 함께 저장해 둔다.
 * 서버로 보내는 것은 없다. 원본은 /data/events-lite.json 이고, 여기에는 내가 표시한 이벤트만 남긴다.
 */
import { CHANGE_EVENT, DONE_KEY, SAVED_KEY, readSet, readText, writeText } from './store';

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

// 이 기능이 생기기 전부터 기록이 있던 브라우저: 한가할 때 한 번만 받아 둔다
window.addEventListener('load', () => {
  window.setTimeout(() => {
    if (!cachedMine()) refreshMine().catch(() => {});
  }, 1500);
});
