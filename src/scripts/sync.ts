/**
 * 기록 연동 (운영자용).
 *
 * 「내 기록」 화면을 /my/#owner 로 열어 연동 문구를 넣어 둔 브라우저만, 완료·찜으로 표시한 이벤트 번호 목록을
 * 자체 로그(/api/log)로 보낸다. 데이터 쪽은 /api/pull 로 받은 로그에서 n === 'my_sync' 이고
 * d.owner 가 약속한 문구와 같은 줄만 골라 쓴다 (형식은 DATA.md 의 「기록 연동」).
 *
 *   - 문구를 넣지 않은 브라우저에서는 아무것도 보내지 않는다.
 *   - 보내는 것은 그때의 목록 전체다 (바뀐 것만 보내지 않는다). 받는 쪽은 가장 최근 묶음만 보면 된다.
 *   - 직접 켠 기능이므로 「방문 통계 끄기」·추적 거부 신호와는 따로 동작한다.
 */
import { CHANGE_EVENT, DONE_KEY, OWNER_KEY, OWNER_SENT_KEY, SAVED_KEY, readSet, readText, writeText } from './store';

const ENDPOINT = document.documentElement.dataset.logEndpoint || '';
/** 한 줄에 싣는 번호 수 (서버가 받는 길이 안에 들어오게) */
const CHUNK = 300;
/** 한 번의 전송에 싣는 줄 수 (서버의 본문 크기 제한 안에 들어오게) */
const ROWS_PER_SEND = 4;
/** 연동 문구 형식: 영문·숫자·-·_ 로 8~40자 */
export const OWNER_RE = /^[A-Za-z0-9_-]{8,40}$/;

export function ownerMark(): string {
  const v = (readText(OWNER_KEY) || '').trim();
  return OWNER_RE.test(v) ? v : '';
}

/** 지금의 완료·찜 목록 전체를 보낸다. 보냈으면 true */
export function syncMine(): boolean {
  const owner = ownerMark();
  if (!owner || !ENDPOINT || typeof navigator.sendBeacon !== 'function') return false;
  // 같은 묶음의 줄은 sync 값이 같다
  const sync = Date.now();
  const rows: unknown[] = [];
  for (const [kind, key] of [
    ['done', DONE_KEY],
    ['saved', SAVED_KEY],
  ] as const) {
    const ids = [...readSet(key)].filter((n) => Number.isInteger(n) && n > 0).sort((a, b) => a - b);
    const parts = Math.max(1, Math.ceil(ids.length / CHUNK));
    for (let i = 0; i < parts; i += 1) {
      rows.push({
        n: 'my_sync',
        p: location.pathname,
        r: '',
        d: { owner, sync, kind, part: i + 1, parts, total: ids.length, ids: ids.slice(i * CHUNK, (i + 1) * CHUNK).join(',') },
      });
    }
  }
  let ok = true;
  try {
    for (let i = 0; i < rows.length; i += ROWS_PER_SEND) {
      const body = JSON.stringify({ b: rows.slice(i, i + ROWS_PER_SEND) });
      // text/plain 으로 보내 사전 요청(preflight) 없이 전송한다
      ok = navigator.sendBeacon(ENDPOINT, new Blob([body], { type: 'text/plain' })) && ok;
    }
  } catch {
    ok = false;
  }
  if (ok) writeText(OWNER_SENT_KEY, String(sync));
  return ok;
}

// 완료·찜이 바뀌면 잠시 뒤 한 번에 보낸다 (연달아 누를 때 한 번만 보내게)
let timer: number | undefined;
function flushPending(): void {
  if (timer === undefined) return;
  window.clearTimeout(timer);
  timer = undefined;
  syncMine();
}
document.addEventListener(CHANGE_EVENT, (e) => {
  const key = (e as CustomEvent<{ key?: string }>).detail?.key;
  if ((key !== DONE_KEY && key !== SAVED_KEY) || !ownerMark()) return;
  window.clearTimeout(timer);
  timer = window.setTimeout(flushPending, 1500);
});
// 보내기 전에 화면을 떠나면 그때 보낸다
window.addEventListener('pagehide', flushPending);
