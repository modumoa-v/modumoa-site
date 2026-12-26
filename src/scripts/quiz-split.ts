/**
 * 퀴즈 화면(PC)의 자리 계산. 빌드할 때(quiz.astro · QuizCard.astro)와 브라우저에서 새 정답을 합칠 때(quiz-live.ts) 같이 쓴다.
 */
import type { QuizRow } from '../lib/apptech';

/**
 * 이름판: 캐시워크처럼 문제가 많은 앱은 이름만 모두 깔아 두고, 고른 이름의 답을 그 위의 한자리에 크게 보여 준다 (styles/quiz-board.css).
 * 여섯 개가 안 되는 날은 보통 목록이 더 빠르다.
 */
export const isBoard = (app: string | undefined, n: number) => app === '캐시워크' && n > 5;
/** 고른 답을 놓을 줄. 폰은 이 줄대로, PC 는 이어서 한 줄로 놓는다 */
export const viewLines = (answers: string[]): string[][] => {
  let at = 0;
  return linesOf(answers).map((n) => answers.slice(at, (at += n)));
};
/** 어느 이름을 골라도 높이가 같도록 가장 긴 답의 줄 수만큼 자리를 잡아 둔다 */
export const viewTall = (rows: QuizRow[], app = '') => Math.max(1, ...rows.map((r) => viewLines(answersOf(r.answer, app)).length));

/** 묶음의 대략 높이: 제목 3 · 한 줄 2 · 두 줄로 접힐 줄 3. 이름판은 답 자리 2 와 세 이름에 2 */
export const unitsOf = (rows: QuizRow[], app?: string) => isBoard(app, rows.length) ? 5 + 2 * Math.ceil(rows.length / 3) : (rows.length ? 3 + rows.reduce((n, r) => n + (r.answer.length > 18 || r.title.length > 20 || (r.question && !r.solo) ? 3 : 2), 0) : 0);

export interface Place {
  col: string;
  row: string;
  wide: boolean;
  /** 오른쪽 단을 혼자 쓰는 긴 묶음이 보여 줄 줄 수. 나머지는 「모두 보기」로 잇는다 */
  show?: number;
}
const EVEN = 1.35;
const sum = (list: { units: number }[]) => list.reduce((n, g) => n + g.units, 0);
const uneven = (l: { units: number }[], r: { units: number }[]) => {
  const [a, b] = [sum(l), sum(r)];
  // 한 줄 차이면 나란히 둔다 — 정답이 한두 개뿐인 아침에 한 줄이 화면 끝까지 늘어나지 않게
  return a && b ? (Math.abs(a - b) <= 2 ? 1 : Math.max(a, b) / Math.min(a, b)) : Infinity;
};
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

/**
 * 앱 묶음을 두 단에 나눈다. 두 단의 높이가 비슷해지는 쪽을 고르고, 어떻게 나눠도 한쪽이 비면
 * 가장 긴 묶음을 오른쪽 단에 혼자 두고 왼쪽의 나머지와 같은 높이까지만 보인다(show). 나머지가 너무 짧으면 양쪽에 걸쳐 놓는다. 첫 묶음은 늘 왼쪽이다.
 * now: 지금 놓인 단. 새 정답이 더해져도 아직 고르면 묶음을 옮기지 않는다.
 */
export function placeGroups(all: { key: string; units: number }[], now: Record<string, string> = {}): Record<string, Place> {
  const shown = all.filter((g) => g.units > 0);
  let rest = shown;
  let left: typeof shown = [];
  let right: typeof shown = [];
  let cap: { key: string; show: number; units: number } | undefined;
  const side = (n: string) => shown.filter((g) => now[g.key] === n);
  if (shown.length && side('1').length + side('2').length === shown.length && uneven(side('1'), side('2')) <= EVEN) {
    left = side('1');
    right = side('2');
  } else {
    for (;;) {
      let best = Infinity;
      for (let mask = 1; mask < 2 ** rest.length; mask += 2) {
        const l = rest.filter((_, i) => mask & (1 << i));
        const r = rest.filter((_, i) => !(mask & (1 << i)));
        if (uneven(l, r) < best) [best, left, right] = [uneven(l, r), l, r];
      }
      if (best <= EVEN) break;
      left = right = [];
      if (!rest.length) break;
      const top = rest.reduce((a, b) => (b.units > a.units ? b : a));
      const others = rest.filter((g) => g !== top);
      // 제목 3 · 모두 보기 2 를 빼고 한 줄에 2 씩
      const show = Math.max(6, Math.floor((sum(others) - 5) / 2));
      if (others.length && sum(others) >= 14 && top.units > 2 * show + 5) {
        cap = { key: top.key, show, units: 2 * show + 5 };
        left = others;
        right = [{ key: top.key, units: cap.units }];
        break;
      }
      rest = others;
    }
  }
  const out: Record<string, Place> = {};
  // 정답이 하나뿐인 날은 왼쪽 단에만 놓는다
  if (shown.length === 1 && shown[0].units <= 6) return { [shown[0].key]: { col: '1', row: '1', wide: false } };
  let line = 1;
  let paired = false;
  const placed = new Set([...left, ...right].map((g) => g.key));
  for (const g of shown) {
    if (!placed.has(g.key)) {
      out[g.key] = { col: '1 / -1', row: String(line++), wide: true };
    } else if (!paired) {
      // 두 단을 같은 칸 수로 쪼개 위아래 끝을 맞춘다
      paired = true;
      const [a, b] = [sum(left), sum(right)];
      const tracks = (a * b) / gcd(a, b);
      for (const [col, list, total] of [['1', left, a], ['2', right, b]] as const) {
        let at = line;
        for (const x of list) {
          const span = (x.units * tracks) / total;
          out[x.key] = { col, row: `${at} / span ${span}`, wide: false, show: x.key === cap?.key ? cap.show : undefined };
          at += span;
        }
      }
      line += tracks;
    }
  }
  return out;
}

/**
 * 이름을 앱별 화면(PC)의 이름표로 나눈다: [떼는 앱 이름, 이름표, 사이, 나머지]. 이어 붙이면 원래 이름과 같다.
 * 「행운퀴즈 — KT 하이오더」 → 행운퀴즈 | KT 하이오더, 「두근두근 1등 찍기 (오후)」 → 두근두근 1등 찍기 | (오후).
 * 퀴즈 종류가 적혀 있지 않은 이름(「소휘 샐러드구미」)은 이름표가 비고, 그 자리에는 앱 이름이 나온다 (styles/pc/quiz-app.css)
 */
export function titleParts(title: string, app = ''): [string, string, string, string] {
  const word = `${app.split(' ')[0]} `;
  const lead = word !== ' ' && word !== 'KB ' && title.startsWith(word) ? word : '';
  const name = title.slice(lead.length);
  const m = name.match(/^(.+?)( — )(.+)$/) ?? name.match(/^(.*(?:퀴즈|찍기))(\s*)(\([^()]*\))$/);
  if (m) return [lead, m[1], m[2], m[3]];
  return /퀴즈/.test(name) ? [lead, name, '', ''] : [lead, '', '', name];
}
/**
 * 캐시워크는 한 퀴즈에서 문제가 여러 가지로 나오고, 사람마다 그중 하나를 만나 답을 하나만 적는다. 정리 글에는 그 답들이 「20, 40, 150」 처럼
 * 이어 적혀 있으므로 하나씩 나눈다 (따로 보여 주고 따로 복사한다). 다른 앱의 답은 나누지 않는다.
 */
export const answersOf = (answer: string, app = ''): string[] => (app === '캐시워크' && answer.includes(', ') ? answer.split(', ').map((v) => v.trim()).filter(Boolean) : [answer]);

/**
 * 문제 글을 [앞부분, 빈칸이 있는 부분] 으로 나눈다. 두 줄만 보이는 폰에서는 앞의 상품 소개를 감춰 빈칸이 보이게 한다 (styles/phone/quiz.css).
 * 빈칸이 앞쪽에 있거나 없으면 나누지 않는다.
 */
export function askParts(question: string): [string, string] {
  const m = /(?:^|[^A-Za-z])([O○◯〇ㅇ□_]{2,})(?![A-Za-z])/.exec(question);
  const at = m ? m.index : 0;
  if (at < 30) return ['', question];
  // 빈칸 앞의 말을 조금 남기고 낱말 사이에서 자른다
  const cut = question.indexOf(' ', at - 18) + 1;
  return cut > 0 && cut <= at + 1 ? [question.slice(0, cut), question.slice(cut)] : ['', question];
}
/** 접어 둔 날짜 줄에 적을 이름: 상품 이름의 첫 낱말을 겹치지 않게 */
export const brandsOf = (rows: QuizRow[]) => [...new Set(rows.map((r) => r.title.split(' ')[0]))].slice(0, 8).join(' · ');

/** 정답을 [앞부분, 마지막 낱말] 로 나눈다. 폰에서 줄이 바뀔 때 뒤에 붙은 복사 단추가 마지막 낱말과 함께 넘어간다. 마지막 낱말이 길면 나누지 않는다 */
export function tailOf(answer: string): [string, string] {
  const at = answer.trimEnd().lastIndexOf(' ') + 1;
  return answer.length - at <= 8 ? [answer.slice(0, at), answer.slice(at)] : [answer, ''];
}
/** 글자 폭의 어림: 한글 1, 숫자·영문 0.6, 띄어쓰기 0.3 */
const widthOf = (v: string) => [...v].reduce((n, c) => n + (c === ' ' ? 0.3 : c < '\u0250' ? 0.6 : 1), 0);
/** PC: 한 줄에 다 놓으면 넘칠 만큼 긴 답 묶음 — 글자를 조금 줄인다 */
export const isFull = (answers: string[]) => answers.length > 1 && answers.reduce((n, v) => n + widthOf(v), 0) > 21;
/** 한 줄에 셋 · 둘 · 하나를 놓을 때 한 칸에 들어가는 글자 수 */
const ROOM = { 3: 6, 2: 9.5, 1: Infinity } as const;
type Per = keyof typeof ROOM;
/**
 * 폰: 여러 답을 줄로 나눈다 — 한 줄에 셋까지, 줄마다 폭을 고르게 채운다. 셋은 한 줄, 넷은 2+2, 다섯은 3+2 나 2+3 중 글자가 더 넉넉한 쪽.
 * 글자가 길어 칸에 들어가지 않으면 줄을 하나씩 늘린다.
 */
export function linesOf(answers: string[]): Per[] {
  const wide = answers.map(widthOf);
  const cuts = (left: number, lines: number): Per[][] =>
    lines === 1 ? (left >= 1 && left <= 3 ? [[left as Per]] : []) : ([3, 2, 1] as Per[]).flatMap((n) => (left > n ? cuts(left - n, lines - 1).map((rest) => [n, ...rest]) : []));
  for (let lines = Math.ceil(answers.length / 3); lines < answers.length; lines++) {
    let best: Per[] | undefined;
    let tight = 1;
    for (const cut of cuts(answers.length, lines)) {
      let at = 0;
      const full = Math.max(...cut.map((n) => Math.max(...wide.slice(at, (at += n)).map((w) => w / ROOM[n])) + (n === 1 ? 0.5 : 0)));
      if (full <= tight && (!best || full < tight)) [best, tight] = [cut, full];
    }
    if (best) return best;
  }
  return answers.map(() => 1);
}
/** 답마다 차지할 칸 (여섯 칸 가운데 2 · 3 · 6) */
export const cellsOf = (lines: Per[]) => lines.flatMap((n) => Array.from({ length: n }, (_, i) => ({ span: 6 / n, lead: i === 0 })));

/** 폰: 한 장에 세 문제. 전체 화면은 첫 장만 보여 주고 「모두 보기」로 잇고, 앱별 화면은 장마다 옆으로 넘긴다 (styles/phone/quiz.css) */
const PAGE = 3;
export interface Spot {
  page: number;
  top: number;
  span: number;
  /** 그 장의 마지막 문제 — 남은 칸까지 늘어난다 */
  last: boolean;
}
/**
 * 문제마다 놓일 장과 자리.
 * 칸은 44px: 이름 한 칸, 답 한 줄에 한 칸, 문제 글(두 줄까지)에 한 칸.
 */
export function pagesOf(rows: QuizRow[], app = ''): { spots: Spot[]; pages: number } {
  const put: Spot[] = [];
  for (const r of rows) {
    const before = put.length % PAGE ? put[put.length - 1] : undefined;
    const span = 1 + linesOf(answersOf(r.answer, app)).length + (r.question ? 1 : 0);
    put.push({ page: Math.floor(put.length / PAGE) + 1, top: before ? before.top + before.span : 1, span, last: false });
  }
  put.forEach((s, i) => (s.last = i % PAGE === PAGE - 1 || i === put.length - 1));
  // 장마다 가장 긴 장의 높이에 맞춘다
  const tall = Math.max(0, ...put.map((s) => s.top + s.span - 1));
  for (const s of put) if (s.last) s.span = tall - s.top + 1;
  return { spots: put, pages: Math.ceil(put.length / PAGE) };
}
export const spotStyle = (s: Spot) => `--pg:${s.page};--top:${s.top};--span:${s.span}`;
export const PART_NAMES = ['lead', 'kind', 'sep', 'rest'] as const;

export interface RunRow extends QuizRow {
  /** PC 에서 달리 적는 이름 (폰은 title 그대로): 묶음 제목에 있는 앱 이름(「신한 」)과 따로 적는 회차를 뗀다. 같으면 빈칸 */
  short: string;
  /** 이름 끝의 회차 (「(오전)」) */
  round: string;
  /** 같은 문제가 이어지는 줄 수. 첫 줄에만 적고, 이어지는 줄은 0, 혼자인 줄은 1 */
  run: number;
}
/**
 * 이름과 문제가 같고 회차만 다른 줄이 이어지면 PC 에서 이름과 문제를 한 번만 보여 주도록 표시한다.
 * app 의 첫 낱말은 줄에서 뗀다 (「KB Pay」 는 붙여 쓰는 이름이라 그대로 둔다).
 */
export function markRuns(rows: QuizRow[], app = ''): RunRow[] {
  const word = `${app.split(' ')[0]} `;
  const out = rows.map((r) => {
    const m = r.title.match(/^(.*\S)(\s*)(\([^()]*\))$/);
    const from = word !== ' ' && word !== 'KB ' && r.title.startsWith(word) ? word.length : 0;
    return { ...r, short: r.title.slice(from), base: (m ? m[1] : r.title).slice(from), round: m ? m[3] : '', run: 1 };
  });
  let first: (typeof out)[number] | undefined;
  for (const r of out) {
    if (first && r.question && r.round && first.round && r.base === first.base && r.question === first.question) {
      first.run++;
      r.run = 0;
    } else first = r;
  }
  return out.map(({ base, ...r }) => ({ ...r, short: r.run > 1 ? base : r.short === r.title ? '' : r.short }));
}
