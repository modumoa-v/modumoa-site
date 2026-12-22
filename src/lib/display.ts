/**
 * 화면에 보일 때만 쓰는 이름 다듬기. 자료(JSON)·상세 화면 제목·검색 노출용 제목은 바꾸지 않는다.
 */

/** 떼어 낸 자리에 남는 공백·구분 기호 */
const LEAD = /^[\s·:：,\-–—|/]+/;

/**
 * 목록 카드의 제목 — 바로 위 줄에 주최사 이름이 따로 나오므로, 제목이 같은 이름으로 시작하면 그 부분을 뗀다.
 *   "광주교통공사 「2026년 CS 우수사례 투표」" → "2026년 CS 우수사례 투표"
 * 이름 뒤에 글자가 바로 이어지면(예: 주최사 "KB", 제목 "KB국민카드 …") 다른 낱말이므로 그대로 둔다.
 * 떼고 남은 것이 너무 짧으면 원래 제목을 쓴다.
 */
export function displayTitle(title: string, org?: string | null): string {
  const t = (title || '').trim();
  const o = (org || '').trim();
  if (!o || !t.startsWith(o)) return t;
  const after = t.slice(o.length);
  // 이름 바로 뒤가 띄어쓰기·구분 기호·낫표가 아니면 이름의 일부가 아니다
  if (after && !/^[\s·:：,\-–—|/「『\[(]/.test(after)) return t;
  let rest = after.replace(LEAD, '').trim();
  // 남은 것이 낫표 한 쌍으로 통째로 싸여 있으면 낫표도 벗긴다 (안에 다른 낫표가 없을 때만)
  const m = rest.match(/^「([^「」]+)」$/) || rest.match(/^『([^『』]+)』$/);
  if (m) rest = m[1].trim();
  return [...rest].length >= 4 ? rest : t;
}

/**
 * 카드사 + 상품명 한 줄 — 상품명이 이미 카드사 이름으로 시작하면 카드사를 덧붙이지 않는다.
 *   ("신한카드", "신한카드 KaPick") → "신한카드 KaPick"
 */
export function issuerAndName(issuer: string, name: string): string {
  const i = (issuer || '').trim();
  const n = (name || '').trim();
  if (!i || n.startsWith(i)) return n;
  return `${i} ${n}`;
}

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

/**
 * 글 속의 YYYY-MM-DD 를 다른 화면과 같은 "12.31 (목)" 꼴로 바꾼다. 기준 연도와 다른 해는 연도를 앞에 붙인다.
 *   ("2027-01-31까지", 2026) → "2027.01.31 (일)까지"
 */
export function humanizeDates(text: string, baseYear: number): string {
  return (text || '').replace(/(\d{4})-(\d{2})-(\d{2})/g, (_, ys: string, ms: string, ds: string) => {
    const y = Number(ys);
    const wd = WEEKDAYS[new Date(Date.UTC(y, Number(ms) - 1, Number(ds))).getUTCDay()];
    return `${y !== baseYear ? `${y}.` : ''}${ms}.${ds} (${wd})`;
  });
}
