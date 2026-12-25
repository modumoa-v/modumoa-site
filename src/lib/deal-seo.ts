/**
 * 이벤트 상세(/deal/<id>/)의 검색용 제목·설명.
 *
 *   퀴즈:   {주최사} {이벤트명} 퀴즈 정답   ← 확인된 정답이 있을 때만. 없으면 「퀴즈 응모 방법」
 *   그 외:  {주최사} {이벤트명} 응모 방법
 *           검색 결과에서 잘리지 않게 짧게 쓴다. 날짜·낫표·말줄임표는 넣지 않고, 길면 꼬리말부터 뺀다 (마감일은 설명에 있다)
 *   설명:   [정답 …] · {경품} 증정 · {플랫폼} 참여 · 마감 {마감일}. …
 *
 * 제목이 겹치는 이벤트끼리만 뒤에 마감일을, 그래도 겹치면 경품을 붙여 구분한다.
 */
import { PAGE_ITEMS, PLATFORMS, hasAnswer, isClosed, isQuiz, platformKeys, type EventItem } from './events';

/** 제목 본문(뒤에 붙는 사이트 이름 제외)의 최대 길이 */
const MAX_TITLE = 36;
/** n 글자로 자른다. 이모지처럼 두 칸을 쓰는 글자가 반으로 잘려 깨지지 않게 글자 단위로 센다 */
const clip = (s: string, n: number): string => (s.length > n ? Array.from(s).slice(0, n).join('') : s);
const monthDay = (iso: string): string => {
  const [, m, d] = iso.split('-').map(Number);
  return `${m}월 ${d}일`;
};
export { isQuiz };

/** 주최사 이름의 여러 표기 — 「KT&G(케인싸)」 → KT&G(케인싸) · KT&G · 케인싸 */
function orgForms(org: string): string[] {
  const m = org.match(/^(.+?)\s*[(（](.+?)[)）]\s*$/);
  return (m ? [org, m[1], m[2]] : [org]).map((x) => x.trim()).filter((x) => x.length >= 2);
}

/** 괄호로 묶였거나 연도·달 바로 뒤에 다시 나온 주최사 이름도 뗀다 — 「[오프닝&엔딩] 연말 구독」「2026 당진시 SNS 만족도조사」. 문장 가운데의 이름은 떼면 말이 어색해지므로 둔다 */
function dropOrg(title: string, forms: string[]): string {
  let t = title;
  for (const f of forms) {
    const name = f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    t = t.replace(new RegExp(`[\\[【(（]\\s*${name}\\s*[\\])】）]`, 'g'), ' ').replace(new RegExp(`^([\\s「『]*(?:20\\d\\d(?:년도?)?\\s+)?(?:\\d{1,2}월\\s+)?)${name}(?=\\s)`), '$1');
  }
  t = t.replace(/\s+/g, ' ').trim();
  return t.replace(/[\s「」『』]/g, '').length >= 4 ? t : title;
}

/** 제목에 넣을 이벤트명 — 주최사 이름과 겹치는 앞부분과 낫표를 뗀다 */
function shortName(it: EventItem): string {
  let t = it.title.trim();
  const lead = /^[\s—–\-:·]+/;
  if (it.org) {
    const forms = orgForms(it.org);
    for (let again = true; again; ) {
      again = false;
      for (const f of forms) {
        if (t.startsWith(f) && t.length > f.length + 3) {
          t = t.slice(f.length).replace(lead, '');
          again = true;
        }
      }
    }
    t = dropOrg(t, forms);
  }
  return t.replace(/[「」『』]/g, ' ').replace(/…/g, ' ').replace(/\s+/g, ' ').replace(lead, '').trim();
}

/** 낱말 가운데를 끊지 않고 줄인다 */
function words(s: string, n: number): string {
  if (s.length <= n) return s;
  const cut = s.slice(0, n + 1).replace(/\s+\S*$/, '');
  return (cut.length >= n / 2 && cut.length <= n ? cut : clip(s, n)).replace(/\s*[(（\[][^)）\]]*$/, '').replace(/[\s(·,—–\-:&+]+$/, '');
}

function buildTitle(it: EventItem): string {
  const org = it.org || '';
  let name = shortName(it);
  const quiz = isQuiz(it);
  if (quiz) name = name.replace(/\s*퀴즈(\s*이벤트)?$/, '').trim();
  const tail = quiz ? `퀴즈 ${hasAnswer(it) ? '정답' : '응모 방법'}` : /(응모|참여|신청) ?방법$/.test(name) ? '' : '응모 방법';
  const main = [org && (name === org || name.startsWith(org) || org.includes(name)) ? '' : org, name || org].filter(Boolean).join(' ').replace(/…/g, ' ').replace(/(?<!\S)(\S{3,})\s+(?=\1)/g, '');
  const full = [main, tail].filter(Boolean).join(' ');
  if (full.length <= MAX_TITLE) return full;
  // 퀴즈는 「퀴즈 정답」으로 찾으므로 꼬리말을 남기고, 그 외에는 꼬리말부터 뺀다
  return quiz ? `${words(main, MAX_TITLE - tail.length - 1)} ${tail}` : words(main, MAX_TITLE);
}

// 모든 상세 페이지의 제목을 한 번에 만든다. 겹치는 것끼리만 마감일 → 경품 → 번호 순으로 붙여 구분한다
const TITLES = new Map<number, string>(PAGE_ITEMS.map((it) => [it.id, buildTitle(it)]));
for (const more of [(it: EventItem) => `${monthDay(it.deadline)} 마감`, (it: EventItem) => words(it.reward, 16), (it: EventItem) => String(it.id)]) {
  const seen = new Map<string, number>();
  for (const t of TITLES.values()) seen.set(t, (seen.get(t) ?? 0) + 1);
  for (const it of PAGE_ITEMS) {
    const t = TITLES.get(it.id)!;
    if (seen.get(t)! > 1 && more(it)) TITLES.set(it.id, `${t} (${more(it)})`);
  }
}

export function dealTitle(it: EventItem): string {
  return TITLES.get(it.id) ?? buildTitle(it);
}

/** 핵심 검색어(정답 · 경품 · 플랫폼 · 마감일)를 앞쪽 120자 안에 둔 설명 */
export function dealDescription(it: EventItem, o: { answer?: string; method?: string; categoryLabel: string }): string {
  const cut = (s: string, n: number) => (s.length > n ? `${clip(s, n - 1).trimEnd()}…` : s);
  const platforms = platformKeys(it).map((k) => PLATFORMS.find((p) => p.key === k)?.label ?? k);
  const where = platforms.length ? `${platforms.join('·')} 참여` : it.tags.includes('무로그인') ? '로그인 없이 참여' : '';
  const head = [
    o.answer ? `정답 ${cut(o.answer, 30)}` : '',
    it.reward ? `${cut(it.reward, 56)} 증정` : '',
    where,
    `마감 ${monthDay(it.deadline)}${isClosed(it) ? ' (종료)' : ''}`,
  ]
    .filter(Boolean)
    .join(' · ');
  const tail = `${it.org ? `${it.org} ` : ''}${o.categoryLabel}${o.method ? ` — ${o.method}` : ''}. 참여 조건을 확인하고 원문에서 응모하세요.`;
  return clip(`${head}. ${tail}`, 158);
}
