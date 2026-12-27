/**
 * 폰 「오늘의 퀴즈 정답」의 티켓 — 자료를 앱별 차례로 다듬고 글(HTML)로 만든다.
 * 빌드할 때(components/QuizPhone.astro)와 브라우저에서 새 정답을 합치거나 찾을 때(scripts/quiz-phone.ts) 같이 쓰므로 이벤트 자료나 astro 모듈을 불러오지 않는다.
 * 모양은 styles/phone/quiz-phone.css
 */
import { REST, dayOfOld, fullRow, groupApptech, groupRows, monthDay, noteOf, todayOnly, type QuizSlot } from './apptech';
import { PM_ART } from './quizArt';
import { quizPic } from './quizPic';

export interface PhoneQuiz {
  /** 어느 앱의 문제인지 (apptech.ts 의 key) */
  app: string;
  title: string;
  /** 줄이기 전의 이름. 찾을 때만 쓴다 (「돈버는퀴즈」로도 찾아지게) */
  name: string;
  answer: string;
  question: string;
  /** 며칠 전부터 있던 문제면 그 날짜 */
  since: string;
  /** 찾은 결과에 적는 앱과 날짜 */
  where?: string;
  pic: string;
}
export interface PhoneGroup {
  key: string;
  label: string;
  rows: PhoneQuiz[];
}
/** 앱 고르는 줄에 적는 이름. 다섯째 칸은 어느 앱에도 안 맞는 퀴즈다 */
export const REST_NAME = '기타';

/** 날짜가 적힌 메모(「12월 21일 공개 · 진행 중」 「12월 24일에 나온 문제」)에서 며칠 전 문제인지. 오늘 것이면 0 */
function daysAgo(q: QuizSlot, date: string): number {
  const m = /^(\d+)월 (\d+)일/.exec((q.note ?? '').trim());
  if (!m || !date) return 0;
  const at = (y: number) => Date.UTC(y, Number(m[1]) - 1, Number(m[2]));
  const now = Date.parse(date);
  const year = Number(date.slice(0, 4));
  const then = at(year) > now + 86400_000 ? at(year - 1) : at(year); // 1월에 보는 12월 문제
  return Math.max(0, Math.round((now - then) / 86400_000));
}
const sinceOf = (q: QuizSlot, date: string) => {
  const day = dayOfOld(q);
  if (day) return `${day} 문제`;
  return daysAgo(q, date) ? `${/^\d+월 \d+일/.exec(noteOf(q, date))?.[0] ?? ''}부터` : '';
};

/** 앱마다 보여 줄 줄. 캐시워크는 며칠 전 문제도 앱에 그대로 있으므로 오늘 나온 것을 앞에 두고 최근 날짜부터 잇는다. 다른 앱은 오늘 것만 */
export function phoneGroups(items: QuizSlot[], date: string): PhoneGroup[] {
  const { apps, rest } = groupApptech(items);
  const make = (app: string, slots: QuizSlot[], rows: { title: string; answer: string; question: string }[]): PhoneQuiz[] =>
    rows.map((r, i) => ({
      app,
      title: r.title.replace(/^돈버는퀴즈 — /, '').replace(' — ', ' '),
      name: slots[i].name,
      answer: r.answer,
      question: r.question,
      since: sinceOf(slots[i], date),
      pic: quizPic(r.title, r.answer, i),
    }));
  return [
    ...apps.map((a) => {
      const slots = a.key === 'cashwalk' ? [...a.slots].sort((x, y) => daysAgo(x, date) - daysAgo(y, date)) : todayOnly(a.slots);
      return { key: a.key, label: a.label, rows: make(a.key, slots, groupRows(a.label, slots.map((q) => fullRow(q, date, a.label))).rows) };
    }),
    { key: REST.key, label: REST_NAME, rows: make(REST.key, rest, rest.map((q) => fullRow(q, date))) },
  ];
}

const esc = (v: string) => v.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
export const COPY = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8.5" y="8.5" width="12" height="12" rx="2.5"/><path d="M15.5 5.5V5a2 2 0 0 0-2-2h-8A2.5 2.5 0 0 0 3 5.5v8a2 2 0 0 0 2 2h.5"/></svg>';
/** 정답은 모두 같은 크기로 적고, 아주 긴 것만 줄인다 */
const longOf = (v: string) => (v.length > 26 ? ' data-long' : '');
/** 복사 그림이 혼자 다음 줄로 떨어지지 않게 마지막 낱말(길면 끝 글자)에 붙인다 */
function answerHtml(answer: string): string {
  const cut = answer.length - (/\S{1,8}$/u.exec(answer)?.[0].length ?? 1);
  const at = cut > 0 && /\S/.test(answer[cut - 1]) ? answer.length - [...answer].at(-1)!.length : cut;
  return `<button type="button" class="qp-a" data-qp-copy${longOf(answer)} data-label="정답 복사" aria-label="${esc(answer)} 복사">${esc(answer.slice(0, at))}<span>${esc(answer.slice(at))}${COPY}</span></button>`;
}
/** 답이 여러 개인 문제(캐시워크)는 낱말마다 따로 복사한다. 다른 앱의 쉼표는 답의 일부다 (PC 는 scripts/quiz-split.ts 의 answersOf) */
const partsOf = (r: PhoneQuiz) => (r.app === 'cashwalk' ? r.answer.split(', ').map((v) => v.trim()).filter(Boolean) : [r.answer]);
const manyHtml = (parts: string[]) =>
  `<div class="qp-many"${longOf(parts.join(', '))}>${parts.map((v) => `<button type="button" data-qp-one data-label="정답 복사" aria-label="${esc(v)} 복사">${esc(v)}</button>`).join('')}</div>`;

/** 한 장에 놓는 티켓 수. 어느 앱이든 같아서 앱을 바꿔도 티켓 줄이 어긋나지 않는다 */
export const PER = 3;
/** 티켓 한 장. local: 화면에 이미 들어 있는 그림인지 (아니면 폰에서만 모아 둔 파일을 부른다 — scripts/quiz-phone.ts 의 far) */
export function ticketHtml(r: PhoneQuiz, local: (pic: string) => boolean): string {
  const parts = partsOf(r);
  const day = r.where ?? r.since;
  const pic = `<svg viewBox="0 0 64 64" aria-hidden="true"><use ${local(r.pic) ? 'href="' : 'data-far="/quiz-pics.svg'}#g-${r.pic}"/></svg>`;
  return (
    `<div class="qp-t" data-app="${r.app}">` +
    `<div class="qp-c">${parts.length > 1 ? manyHtml(parts) : answerHtml(r.answer)}<p class="qp-n"${parts.length > 1 || r.where ? ' data-line' : ''}><span>${esc(r.title)}</span>${day ? ` <i>${esc(day)}</i>` : ''}</p></div>` +
    (r.question
      ? `<button type="button" class="qp-s" data-qp-ask data-label="문제 보기" aria-expanded="false">${pic}<b>문제 보기</b></button><p class="qp-q" hidden>${esc(r.question)}</p>`
      : `<div class="qp-s">${pic}</div>`) +
    '</div>'
  );
}
const ARROW = (d: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
/** 날마다 나오는 퀴즈. 석 장이 안 되면 남는 자리에 아직 안 올라온 것의 이름을 적는다 (scripts/sync_quiz_kv.py 와 같은 이름) */
const DAILY: Record<string, [RegExp, string][]> = {
  toss: [[/\(오전\)/, '두근두근 1등 찍기 (오전)'], [/\(오후\)/, '두근두근 1등 찍기 (오후)'], [/행운\s*퀴즈/, '행운퀴즈']],
  shinhan: [[/쏠\s*퀴즈|쏠\s*야구/, '신한 쏠퀴즈'], [/팡팡/, '신한 SOL페이 퀴즈팡팡'], [/출석/, '신한 슈퍼SOL 출석퀴즈']],
  kb: [[/스타\s*퀴즈/, 'KB스타뱅킹 스타퀴즈'], [/한국사/, 'KB스타뱅킹 한국사 매일퀴즈'], [/KB\s*Pay|KB\s*페이/i, 'KB Pay 오늘의 퀴즈']],
};
/** 빈 칸의 큰 글. 토스 오후 정답은 낮 12시 무렵 들어온다 (hour: 오늘 화면의 한국 시각) */
export const waitText = (hour: number) => (hour < 13 ? '낮 12시쯤' : '아직 없어요');
const waitHtml = (key: string, name: string, hour: number) => {
  const pm = key === 'toss' && name.endsWith('(오후)');
  return `<div class="qp-t qp-wait" data-app="${key}"><div class="qp-c"><b${pm ? ' data-pm' : ''}>${pm ? waitText(hour) : '아직 없어요'}</b><p class="qp-n"><span>${name}</span></p></div><div class="qp-s"><svg viewBox="0 0 100 104" aria-hidden="true">${PM_ART}</svg></div></div>`;
};
/** 앱 하나의 티켓 묶음. 셋이 넘으면 옆으로 넘기고 아래에 몇째 장인지 적는다(그 줄의 자리는 어느 앱이든 비워 둔다). 석 장이 안 되면 아직 안 올라온 퀴즈로 채운다. hour: 오늘 화면이면 한국 시각, 지난 날 화면이면 24 */
export function groupHtml(g: PhoneGroup, local: (pic: string) => boolean, hour = 24): string {
  const n = g.rows.length;
  const waits = (DAILY[g.key] ?? []).filter(([re]) => !g.rows.some((r) => re.test(r.name))).slice(0, Math.max(0, PER - n));
  const body = n + waits.length
    ? g.rows.map((r) => ticketHtml(r, local)).join('') + waits.map(([, name]) => waitHtml(g.key, name, hour)).join('')
    : g.key === 'find'
      ? '<p class="qp-none">찾는 문제가 없습니다</p>'
      : `<p class="qp-none"><svg viewBox="0 0 120 120" aria-hidden="true"><use href="#qa-${g.key}"/></svg>아직 올라오지 않았습니다</p>`;
  return (
    `<section class="qp-app" data-app="${g.key}" aria-label="${esc(g.label)} 정답"><div class="qp-grid">${body}</div>` +
    (n > PER ? `<div class="qp-count"><button type="button" data-qp-go="-1" aria-label="앞 문제" data-label="퀴즈 앞 장" disabled>${ARROW('m15 5-7 7 7 7')}</button><span>1–${PER} / ${n}개</span><button type="button" data-qp-go="1" aria-label="다음 문제" data-label="퀴즈 다음 장">${ARROW('m9 5 7 7-7 7')}</button></div>` : '<div class="qp-count"></div>') +
    '</section>'
  );
}
const flat = (v: string) => v.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
/** 찾는 낱말. 빈칸 자리(「OOO」 「ㅇㅇ」)는 찾는 말이 아니다 */
export const wordsOf = (v: string) => v.split(/\s+/).map(flat).filter((w) => w && !(w.length > 1 && /^[oㅇ0]+$/.test(w)));
/** 앱과 날짜를 가리지 않고 찾는다. 문제를 통째로 붙여 넣어도 되게, 낱말이 다 맞는 것이 없으면 많이 겹치는 것을 보여 준다 (scripts/quiz-find.ts 와 같은 규칙) */
export function findQuiz(text: string, days: { name: string; groups: PhoneGroup[] }[]): PhoneQuiz[] {
  const ask = wordsOf(text);
  const seen = new Set<string>();
  const hits: { row: PhoneQuiz; score: number }[] = [];
  for (const d of days)
    for (const g of d.groups)
      for (const r of g.rows) {
        const all = flat(`${r.name} ${r.title} ${r.question} ${r.answer} ${g.key === REST.key ? '' : g.label}`);
        const hit = ask.filter((w) => all.includes(w)).length;
        const id = `${flat(r.title)}=${flat(r.answer)}`;
        if (!hit || seen.has(id)) continue;
        seen.add(id);
        const day = r.since || d.name;
        hits.push({ row: { ...r, where: g.key === REST.key ? day : `${g.label} ${day}` }, score: hit / ask.length });
      }
  const exact = hits.filter((h) => h.score === 1);
  return (exact.length || ask.length < 3 ? exact : hits.filter((h) => h.score >= 0.5).sort((a, b) => b.score - a.score)).map((h) => h.row);
}
/** 「어제」 「12월 24일」 */
export const dayName = (date: string, today: string) => {
  const gap = Math.round((Date.parse(today) - Date.parse(date)) / 86400_000);
  return gap <= 0 ? '오늘' : gap === 1 ? '어제' : monthDay(date);
};
