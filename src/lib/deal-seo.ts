/**
 * 이벤트 상세(/deal/<id>/)의 검색용 제목·설명.
 *
 *   퀴즈:   {주최사} 퀴즈 정답 및 참여 방법 ({마감일} 마감)   ← 확인된 정답이 있을 때만
 *           {주최사} 퀴즈 경품·참여 방법 ({마감일} 마감)       ← 정답이 없을 때
 *   그 외:  {주최사} {이벤트명} 경품·응모 방법 ({마감일} 마감)
 *   설명:   [정답 …] · {경품} 증정 · {플랫폼} 참여 · 마감 {마감일}. …
 *
 * 같은 주최사가 같은 날 마감하는 퀴즈를 여러 개 열면 제목이 겹치므로, 그때는 이벤트명을 함께 넣는다.
 */
import { PAGE_ITEMS, PLATFORMS, hasAnswer, isClosed, platformKeys, type EventItem } from './events';

/** 제목 본문(뒤에 붙는 사이트 이름 제외)의 최대 길이 */
const MAX_TITLE = 62;
/** n 글자로 자른다. 이모지처럼 두 칸을 쓰는 글자가 반으로 잘려 깨지지 않게 글자 단위로 센다 */
const clip = (s: string, n: number): string => (s.length > n ? Array.from(s).slice(0, n).join('') : s);
const monthDay = (iso: string): string => {
  const [, m, d] = iso.split('-').map(Number);
  return `${m}월 ${d}일`;
};
export const isQuiz = (it: EventItem): boolean => it.tags.includes('퀴즈') || hasAnswer(it);

/** 주최사 이름의 여러 표기 — 「KT&G(케인싸)」 → KT&G(케인싸) · KT&G · 케인싸 */
function orgForms(org: string): string[] {
  const m = org.match(/^(.+?)\s*[(（](.+?)[)）]\s*$/);
  return (m ? [org, m[1], m[2]] : [org]).map((x) => x.trim()).filter((x) => x.length >= 2);
}

/**
 * 제목에 넣을 이벤트명. 주최사 이름과 겹치는 앞부분을 떼고, 자리가 모자라면 부제 → 말줄임 순으로 줄인다.
 * keep 이 'tail' 이면 앞이 아니라 뒤쪽을 남긴다 (앞부분이 같은 이벤트끼리 구분할 때).
 */
function shortName(it: EventItem, room: number, dropQuizWord = false, keep: 'head' | 'tail' = 'head'): string {
  let t = it.title.trim();
  if (it.org) {
    const forms = orgForms(it.org);
    for (let again = true; again; ) {
      again = false;
      for (const f of forms) {
        if (t.startsWith(f) && t.length > f.length + 3) {
          t = t.slice(f.length).replace(/^[\s—–\-:·]+/, '');
          again = true;
        }
      }
    }
  }
  t = t.replace(/^[\s—–\-:·]+/, '').trim();
  if (dropQuizWord) t = t.replace(/\s*퀴즈(\s*이벤트)?\s*([」』])?$/, '$2').trim();
  if (t.length <= room) return t;
  if (keep === 'tail') {
    const chars = Array.from(t);
    t = `…${chars.slice(-Math.max(8, room - 1)).join('').trimStart()}`;
    // 여는 낫표가 잘려 나갔으면 닫는 낫표도 뗀다
    return t.includes('「') ? t : t.replace(/」/g, '');
  }
  const main = t.split(/\s[—–-]\s/)[0].trim();
  // 부제를 떼면서 닫는 낫표가 사라졌으면 다시 닫는다
  t = main.includes('「') && !main.includes('」') ? `${main}」` : main;
  if (t.length > room) {
    t = `${clip(t, Math.max(8, room - 2)).trimEnd()}…`;
    if (t.includes('「') && !t.includes('」')) t += '」';
  }
  return t;
}

/** 주최사 + 이벤트명 + 꼬리말. 이벤트명이 주최사 이름과 같으면 한 번만 쓴다 */
const join = (org: string, name: string, tail: string): string =>
  [org && (name === org || name.startsWith(org) || org.includes(name)) ? '' : org, name, tail].filter(Boolean).join(' ');

function quizTitle(it: EventItem, withName: boolean, keep: 'head' | 'tail' = 'head'): string {
  const tail = `퀴즈 ${hasAnswer(it) ? '정답 및 참여 방법' : '경품·참여 방법'} (${monthDay(it.deadline)} 마감)`;
  const org = it.org || '';
  if (!withName && org) return `${org} ${tail}`;
  const room = MAX_TITLE - org.length - tail.length - 2;
  return join(org, shortName(it, room, true, keep), tail);
}

// 이벤트명 없이 만든 퀴즈 제목이 몇 번 나오는지 (겹치면 이벤트명을 넣기 위해)
const QUIZ_BASE = new Map<string, number>();
for (const it of PAGE_ITEMS) {
  if (!isQuiz(it)) continue;
  const k = quizTitle(it, false);
  QUIZ_BASE.set(k, (QUIZ_BASE.get(k) ?? 0) + 1);
}

function buildTitle(it: EventItem, keep: 'head' | 'tail'): string {
  if (isQuiz(it)) {
    const base = quizTitle(it, false);
    return it.org && QUIZ_BASE.get(base) === 1 ? base : quizTitle(it, true, keep);
  }
  const tail = `경품·응모 방법 (${monthDay(it.deadline)} 마감)`;
  const org = it.org || '';
  const room = MAX_TITLE - org.length - tail.length - 2;
  return join(org, shortName(it, room, false, keep), tail);
}

// 모든 상세 페이지의 제목을 한 번에 만든다. 앞부분이 같아 겹치는 제목은 이벤트명의 뒤쪽을 남겨 구분한다
const TITLES = new Map<number, string>();
{
  const seen = new Map<string, number>();
  for (const it of PAGE_ITEMS) {
    const t = buildTitle(it, 'head');
    TITLES.set(it.id, t);
    seen.set(t, (seen.get(t) ?? 0) + 1);
  }
  for (const it of PAGE_ITEMS) {
    if ((seen.get(TITLES.get(it.id)!) ?? 0) > 1) TITLES.set(it.id, buildTitle(it, 'tail'));
  }
}

export function dealTitle(it: EventItem): string {
  return TITLES.get(it.id) ?? buildTitle(it, 'head');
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
  const tail = `${it.org ? `${it.org} ` : ''}${o.categoryLabel}${o.method ? ` — ${o.method}` : ''}. 참여 조건과 주의사항을 확인하고 원문에서 응모하세요.`;
  return clip(`${head}. ${tail}`, 158);
}
