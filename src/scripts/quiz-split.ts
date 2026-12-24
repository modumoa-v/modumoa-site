/**
 * 퀴즈 화면(PC)의 자리 계산. 빌드할 때(quiz.astro · QuizCard.astro)와 브라우저에서 새 정답을 합칠 때(quiz-live.ts) 같이 쓴다.
 */
import type { QuizRow } from '../lib/apptech';

/** 묶음의 대략 높이: 제목 3 · 한 줄 2 · 두 줄로 접힐 줄 3 */
export const unitsOf = (rows: QuizRow[]) => (rows.length ? 3 + rows.reduce((n, r) => n + (r.answer.length > 18 || r.title.length > 20 || r.question ? 3 : 2), 0) : 0);

export interface Place {
  col: string;
  row: string;
  wide: boolean;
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
 * 가장 긴 묶음을 양쪽에 걸쳐 놓고(줄이 두 줄씩 나란히) 나머지로 다시 나눈다. 첫 묶음은 늘 왼쪽이다.
 * now: 지금 놓인 단. 새 정답이 더해져도 아직 고르면 묶음을 옮기지 않는다.
 */
export function placeGroups(all: { key: string; units: number }[], now: Record<string, string> = {}): Record<string, Place> {
  const shown = all.filter((g) => g.units > 0);
  let rest = shown;
  let left: typeof shown = [];
  let right: typeof shown = [];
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
      rest = rest.filter((g) => g !== top);
    }
  }
  const out: Record<string, Place> = {};
  // 정답이 하나뿐인 날은 왼쪽 단에만 놓는다
  if (shown.length === 1 && shown[0].units <= 6) return { [shown[0].key]: { col: '1', row: '1', wide: false } };
  let line = 1;
  let paired = false;
  for (const g of shown) {
    if (!left.includes(g) && !right.includes(g)) {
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
          out[x.key] = { col, row: `${at} / span ${span}`, wide: false };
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
