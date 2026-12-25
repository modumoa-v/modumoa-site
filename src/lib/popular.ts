import seed from '../data/popular.json';

/**
 * 여러 사람이 본 이벤트 번호 (원문까지 간 비율이 높은 순). 사이트를 만들 때 한 번 서버(/api/popular)에서 받아 화면에 넣는다 —
 * 방문자 화면은 아무것도 더 불러오지 않는다. 서버에 닿지 않으면 저장해 둔 목록(src/data/popular.json)을 쓴다.
 */
async function load(): Promise<number[]> {
  try {
    const res = await fetch(new URL('/api/popular', import.meta.env.SITE), { signal: AbortSignal.timeout(5000) });
    const ids: unknown = res.ok ? (await res.json()).ids : null;
    if (Array.isArray(ids) && ids.length && ids.every((id) => Number.isSafeInteger(id))) return ids;
  } catch {}
  return seed.ids;
}
export const POPULAR_IDS = await load();
