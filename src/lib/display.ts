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

/** 주최사 이름의 여러 표기 — 「KT&G(케인싸)」 → KT&G(케인싸) · KT&G · 케인싸 */
export function orgForms(org: string): string[] {
  const m = org.match(/^(.+?)\s*[(（](.+?)[)）]\s*$/);
  return (m ? [org, m[1], m[2]] : [org]).map((x) => x.trim()).filter((x) => x.length >= 2);
}

/** 괄호로 묶였거나 연도·달 바로 뒤에 다시 나온 주최사 이름도 뗀다 — 「[오프닝&엔딩] 연말 구독」「2026 당진시 SNS 만족도조사」. 문장 가운데의 이름과 「온뉴 x 에틀리에」처럼 짝을 이룬 이름은 떼면 말이 어색해지므로 둔다 */
export function dropOrg(title: string, forms: string[]): string {
  let t = title;
  for (const f of forms) {
    const name = f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    t = t.replace(new RegExp(`[\\[【(（]\\s*${name}\\s*[\\])】）]`, 'g'), ' ').replace(new RegExp(`^([\\s「『]*(?:20\\d\\d(?:년도?)?\\s+)?(?:\\d{1,2}월\\s+)?)${name}(?=\\s)(?!\\s+[xX×&]\\s)`), '$1');
  }
  t = t.replace(/\s+/g, ' ').trim();
  return t.replace(/[\s「」『』]/g, '').length >= 4 ? t : title;
}

/**
 * 상세 화면의 제목 — 맨 앞의 주최사 이름은 두고, 뒤에 또 나온 같은 이름만 뗀다.
 *   "오프닝&엔딩 「[오프닝&엔딩] 연말 구독 이벤트」" → "오프닝&엔딩 「연말 구독 이벤트」"
 */
export function onceTitle(title: string, org?: string | null): string {
  const at = title.indexOf('「');
  if (at < 1) return title;
  const head = title.slice(0, at);
  const body = title.slice(at);
  // 앞에 이미 적힌 이름만 뗀다 (서천군 「서천여행 …」의 서천여행은 처음 나온 이름이므로 둔다)
  const cut = dropOrg(body, orgForms((org || '').trim()).filter((f) => head.includes(f)));
  return cut === body ? title : head + cut.replace(/「\s+/g, '「').replace(/\s+」/g, '」');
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
