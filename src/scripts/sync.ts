/**
 * 완료 맞추기 (운영자용).
 *
 * 「찜·완료」 화면을 /my/#owner 로 열어 연동 문구를 넣어 둔 브라우저만 움직인다. 지난번에 맞춘 뒤 바뀐 완료 번호를
 * 사이트 서버(/api/done)로 보내고, 다른 기기와 데이터 DB 의 것까지 합친 목록을 받아 이 브라우저에 적는다.
 *
 *   - 문구를 넣지 않은 브라우저에서는 아무것도 보내지 않는다. 찜은 보내지 않는다.
 *   - 받은 목록은 조용히 적어만 둔다. 보고 있는 화면의 줄이 움직이지 않게, 다음에 여는 화면부터 보인다.
 *   - 한꺼번에 많이 지운 것(「기록 모두 지우기」, 브라우저 기록 삭제)은 다른 기기로 번지지 않는다.
 */
import { CHANGE_EVENT, DONE_KEY, OWNER_KEY, OWNER_SENT_KEY, SYNC_BASE_KEY, readSet, readText, writeText } from './store';

const URL_DONE = '/api/done';
/** 한 번에 보내는 번호 수 (서버의 DONE_ADD_MAX 보다 작게) */
const ADD_MAX = 1500;
/** 완료를 푼 것이 이보다 많으면 실수나 기록 삭제로 보고 보내지 않는다 */
const REMOVE_MAX = 10;
/** 화면을 열 때마다 묻지 않게 두는 간격 */
const GAP = 60_000;
/** 연동 문구 형식: 영문·숫자·-·_ 로 24~64자 (서버의 OWNER_MARK 와 같은 값) */
export const OWNER_RE = /^[A-Za-z0-9_-]{24,64}$/;

export function ownerMark(): string {
  const v = (readText(OWNER_KEY) || '').trim();
  return OWNER_RE.test(v) ? v : '';
}
const minus = (a: Set<number>, b: Set<number>) => [...a].filter((id) => !b.has(id));
const put = (key: string, set: Set<number>) => writeText(key, JSON.stringify([...set]));

/** ok 맞춤 · wrong 문구가 다르거나 서버에 문구가 없음 · fail 연결 안 됨 · off 꺼짐 */
export type SyncResult = 'ok' | 'wrong' | 'fail' | 'off';
let running: Promise<SyncResult> | null = null;
export function syncMine(): Promise<SyncResult> {
  running ??= run().finally(() => (running = null));
  return running;
}

async function run(): Promise<SyncResult> {
  const owner = ownerMark();
  if (!owner) return 'off';
  const mine = readSet(DONE_KEY);
  // 처음 맞출 때는 기준이 비어 있어 이 브라우저의 완료가 모두 더해진다
  const base = readSet(SYNC_BASE_KEY);
  const add = minus(mine, base);
  const gone = minus(base, mine);
  const remove = gone.length > REMOVE_MAX ? [] : gone;
  try {
    const res = await fetch(URL_DONE, {
      method: 'POST',
      headers: { Authorization: `Bearer ${owner}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ add: add.slice(0, ADD_MAX), remove }),
      cache: 'no-store',
      keepalive: true,
    });
    if (res.status === 404) return 'wrong';
    if (!res.ok) return 'fail';
    const { done } = await res.json();
    if (!Array.isArray(done)) return 'fail';
    // 기다리는 동안 문구를 지웠거나 바꿨으면 받은 것을 버린다
    if (ownerMark() !== owner) return 'off';
    const all = new Set<number>(done.map(Number).filter((n) => Number.isSafeInteger(n) && n > 0));
    put(SYNC_BASE_KEY, all);
    // 아직 못 보낸 것과, 기다리는 동안 누른 것은 그대로 둔다
    const now = readSet(DONE_KEY);
    const next = new Set([...all, ...add.slice(ADD_MAX), ...minus(now, mine)]);
    for (const id of minus(mine, now)) next.delete(id);
    if (minus(next, now).length || minus(now, next).length) put(DONE_KEY, next);
    writeText(OWNER_SENT_KEY, String(Date.now()));
    if (minus(next, all).length || minus(all, next).length) later();
    return 'ok';
  } catch {
    return 'fail';
  }
}

// 완료가 바뀌면 잠시 뒤 한 번에 보낸다 (연달아 누를 때 한 번만 보내게)
let timer: number | undefined;
function later(): void {
  window.clearTimeout(timer);
  timer = window.setTimeout(flush, 1500);
}
function flush(): void {
  if (timer === undefined) return;
  window.clearTimeout(timer);
  timer = undefined;
  if (running) void running.then(() => syncMine());
  else void syncMine();
}
document.addEventListener(CHANGE_EVENT, (e) => {
  if ((e as CustomEvent<{ key?: string }>).detail?.key === DONE_KEY && ownerMark()) later();
});
// 보내기 전에 화면을 떠나면 그때 보낸다
window.addEventListener('pagehide', flush);

// 화면을 열거나 다시 돌아왔을 때 다른 기기의 완료를 받아 둔다
const check = () => {
  if (document.visibilityState === 'visible' && ownerMark() && Date.now() - Number(readText(OWNER_SENT_KEY) || 0) > GAP) void syncMine();
};
if (document.readyState === 'complete') window.setTimeout(check, 800);
else window.addEventListener('load', () => window.setTimeout(check, 800));
document.addEventListener('visibilitychange', check);
