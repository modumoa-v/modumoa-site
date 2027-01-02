/**
 * PC 「오늘의 퀴즈 정답」의 티켓판 — 왼쪽은 문제가 많은 캐시워크, 오른쪽은 나머지 앱의 티켓 네 장. 네 칸의 높이가 같아 양쪽의 위아래가 언제나 맞는다.
 * 자료와 차례는 폰의 티켓과 같다 (lib/quizPhone.ts 의 phoneGroups). 빌드할 때(components/QuizBoard.astro)와 새 정답을 합칠 때(scripts/quiz-board.ts) 같이 쓴다.
 * 모양은 styles/pc/quiz-ticket.css. 태블릿과 회사 모드는 앱별 묶음(QuizCard.astro)을 그대로 쓴다.
 */
import { APPTECH_APPS, REST, type QuizSlot } from './apptech';
import { DAILY, REST_NAME, partsOf, phoneGroups, tagOf, type PhoneGroup, type PhoneQuiz } from './quizPhone';

const esc = (v: string) => v.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
/** 글자 폭의 어림: 한글 1, 숫자·영문 0.6, 띄어쓰기 0.3. 큰 정답의 글자 크기를 칸에 맞출 때 쓴다 */
const widthOf = (v: string) => [...v].reduce((n, c) => n + (c === ' ' ? 0.3 : c < '\u0250' ? 0.6 : 1), 0);
const one = (v: string) => `<button type="button" data-one data-label="정답 복사">${esc(v)}</button>`;
const answers = (r: PhoneQuiz) => {
  const parts = partsOf(r);
  return `<div class="qb-a"${parts.length > 1 ? ` data-many${parts.length % 3 === 1 || parts.length === 2 ? ' data-two' : ''}` : r.answer.length > 18 ? ' data-long' : ''} style="--w:${Math.max(...parts.map(widthOf)).toFixed(1)}">${parts.map(one).join('')}</div>`;
};
/** 앱 이름은 티켓 왼쪽에 있으므로 줄에서는 뗀다. 폰처럼 「행운퀴즈 — 」까지 떼면 다른 줄과 구별되지 않아 원래 이름에서 앱 이름만 뗀다 */
const nameOf = (r: PhoneQuiz) => {
  if (r.app === 'cashwalk') return r.title;
  const word = r.app === 'kb' ? '' : (APPTECH_APPS.find((a) => a.key === r.app)?.label.split(' ')[0] ?? '');
  return (word && r.name.startsWith(`${word} `) ? r.name.slice(word.length + 1) : r.name).replace(' — ', ' ').replace(/(오전|오후) (?=\d)/, '$1\u00a0');
};
const line = (r: PhoneQuiz) => `<li><span>${esc(nameOf(r))}${tagOf(r) ? ` <i>${esc(tagOf(r))}</i>` : ''}</span>${answers(r)}</li>`;

/** 날마다 나오는 퀴즈는 정해진 차례의 자리에 놓고, 아직 안 올라온 것은 이름만 적어 둔다 — 정답이 늘어도 다른 줄이 움직이지 않는다 */
function fixedRows(g: PhoneGroup, today: boolean): string[] {
  const left = [...g.rows];
  const out: (PhoneQuiz | string)[] = [];
  for (const [re, name] of DAILY[g.key] ?? []) {
    const mine = left.filter((r) => re.test(r.name));
    for (const r of mine) left.splice(left.indexOf(r), 1);
    out.push(...(mine.length ? mine : today ? [name] : []));
  }
  out.push(...left);
  // 자리는 셋이다. 이름이 다른 퀴즈가 더 올라온 날은 빈자리부터 뺀다
  while (out.length > 3 && out.some((r) => typeof r === 'string')) out.splice(out.findLastIndex((r) => typeof r === 'string'), 1);
  const word = g.label.split(' ')[0];
  return out.map((r) => (typeof r === 'string' ? `<li data-wait><span>${esc(g.key !== 'kb' && r.startsWith(`${word} `) ? r.slice(word.length + 1) : r)}</span><em>아직 없어요</em></li>` : line(r)));
}
const NONE = '<p class="qb-none">아직 없어요</p>';
const rowsHtml = (rows: string[]) => (rows.length ? `<ul data-n="${rows.length}">${rows.join('')}</ul>` : NONE);
const side = (key: string, label: string, n = 0) => {
  const inside = `<svg viewBox="0 0 120 120" aria-hidden="true"><use href="#qa-${key}"/></svg><strong>${esc(label)}${n ? ` <small>${n}</small>` : ''}</strong>`;
  return key === REST.key ? `<div class="qb-side">${inside}</div>` : `<a class="qb-side" href="/quiz/${key}/" aria-label="${esc(label)} 문제와 지난 정답" data-label="퀴즈 티켓 ${esc(label)}">${inside}</a>`;
};

/** 문제가 이만큼은 되어야 이름을 깔아 두고 고르게 한다. 그보다 적으면 두 칸 높이의 티켓 한 장에 정답까지 모두 적고, 그 아래에 「기타」를 놓아 오른쪽 세 앱과 끝을 맞춘다 */
const PICK_FROM = 6;
/** 캐시워크에서 고른 문제. local: 화면에 이미 있는 그림인지 (아니면 모아 둔 파일에서 부른다) */
export const heroHtml = (r: PhoneQuiz, local: (pic: string) => boolean): string =>
  `<div class="qb-hero"><div><p><b>${esc(r.title)}</b>${tagOf(r) ? `<i>${esc(tagOf(r))}</i>` : ''}</p>${answers(r)}</div><svg viewBox="0 0 64 64" aria-hidden="true"><use href="${local(r.pic) ? '' : '/quiz-pics.svg'}#g-${r.pic}"/></svg></div>`;

/** pick: 고른 문제의 이름 (다시 그려도 보던 것을 그대로 둔다). today: 자료의 날짜가 오늘인지 — 지난 날짜면 「아직 없어요」를 적지 않는다 */
export function boardHtml(items: QuizSlot[], date: string, today: boolean, local: (pic: string) => boolean, pick = ''): string {
  const groups = phoneGroups(items, date);
  const cash = groups.find((g) => g.key === 'cashwalk')!;
  const at = Math.max(0, cash.rows.findIndex((r) => r.title === pick));
  const many = cash.rows.length >= PICK_FROM;
  const left = many
      ? `<section class="qb-t" data-app="cashwalk" aria-label="캐시워크 정답">${side('cashwalk', cash.label, cash.rows.length)}${heroHtml(cash.rows[at], local)}</section>` +
        `<div class="qb-names" data-size="${cash.rows.length > 24 ? 'l' : cash.rows.length > 10 ? 'm' : 's'}">${cash.rows.map((r, i) => `<button type="button" data-qb="${i}" aria-pressed="${i === at}" data-label="퀴즈 이름 고르기"><span>${esc(r.title)}</span></button>`).join('')}</div>`
      : `<section class="qb-t" data-app="cashwalk" data-tall aria-label="캐시워크 정답">${side('cashwalk', cash.label, cash.rows.length)}${rowsHtml(cash.rows.map((r) => (cash.rows.length > 3 ? line(r) : `<li>${heroHtml(r, local)}</li>`)))}</section>`;
  const right = groups
    .filter((g) => g !== cash)
    .map((g) => {
      const rows = g.key === REST.key || !g.rows.length ? g.rows.map(line) : fixedRows(g, today);
      return `<section class="qb-t" data-app="${g.key}" aria-label="${esc(g.label)} 정답">${side(g.key, g.key === REST.key ? REST_NAME : g.label)}${rowsHtml(rows)}</section>`;
    });
  // groups 의 마지막이 「기타」
  const rest = many ? '' : right.pop()!;
  // 정답이 바로 보이는 쪽을 왼쪽에, 이름 목록이 긴 캐시워크는 오른쪽에
  return `<div class="qb-col">${right.join('')}</div><div class="qb-col">${left}${rest}</div>`;
}
