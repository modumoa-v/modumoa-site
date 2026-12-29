/**
 * 이벤트 정답을 문제마다 나눈다 (폰 상세의 복사 단추). 문제 번호와 보기 번호(「1)」「②」)는 보이기만 하고 복사하지 않는다.
 *   no: 문제 번호 · 이름(「가로」)   mark: 보기 번호   text: 복사할 글자
 * 나눠도 되는지 알 수 없는 것(「의회방송국·스튜디오」「2·5·2」)은 하나로 둔다.
 */
export interface Answer {
  no: string;
  mark: string;
  text: string;
}
const CIRCLED = '①②③④⑤⑥⑦⑧⑨⑩';
const MARK = `[${CIRCLED}]`;
/** 답 뒤에 붙은 안내: 「(5문항 중 3문항 …)」「(빈칸: …)」「 · 공식 인스타 팔로우 …」 */
const TAIL = / \((?:[^()]*문항|빈칸)[^]*$| · [^]*(?:팔로우|로그인|전용|필요)[^]*$/;
/** 괄호 밖에서만 나눈다 */
function split(s: string, sep: RegExp): string[] {
  const out: string[] = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '(' && !/^\(\d\)/.test(s.slice(i))) depth++;
    // 「1)」의 닫는 괄호는 짝이 없다
    else if (s[i] === ')' && depth > 0) depth--;
    const m = depth === 0 && s.slice(i).match(sep);
    if (m && m.index === 0) {
      out.push(s.slice(from, i));
      from = i + m[0].length;
      i = from - 1;
    }
  }
  return [...out, s.slice(from)].map((p) => p.trim()).filter(Boolean);
}
/** 1, 2, 3 … 차례로 붙은 번호인지 */
const inOrder = (nums: number[]) => nums.length > 1 && nums.every((n, i) => n === i + 1);

function one(part: string): Answer {
  const no = part.match(/^(?:(\d{1,2})(?:\)|번(?= )|\.(?= ))|(?:QUIZ|Q) ?(\d{1,2})[.:)]?(?= ))\s*/i);
  let text = no ? part.slice(no[0].length) : part;
  const mark = text.match(new RegExp(`^(${MARK})\\s*(?=[^\\s-])`)) ?? (no ? text.match(/^(\d)\s+(?=\S)/) : null);
  if (mark) text = text.slice(mark[0].length);
  return { no: no?.[1] ?? no?.[2] ?? '', mark: mark ? (CIRCLED[Number(mark[1]) - 1] ?? mark[1]!) : '', text: text.trim() };
}

/** 답 뒤에 붙은 안내 (복사하지 않고 옅게 적는다) */
export const answerTail = (answer: string): string => answer.match(TAIL)?.[0].replace(/^ (?:· )?/, '').replace(/^\((.*)\)$/, '$1') ?? '';

export function answersIn(answer: string): Answer[] {
  const s = answer.replace(TAIL, '').trim();
  if (!s) return [];
  // 「가로: 가·나 / 세로: 다·라」
  const named = split(s, /^ ?\/ ?/).map((p) => p.match(/^(\S{1,6}): (.+)$/));
  if (named.length > 1 && named.every(Boolean)) return named.flatMap((m) => split(m![2]!, /^·/).map((text, i) => ({ no: i ? '' : m![1]!, mark: '', text })));
  // 「1) O 2) X」「1) O / 2) O」
  const byNo = split(s, /^ ?\/ ?| (?=\d{1,2}\) ?\S)/);
  if (inOrder(byNo.map((p) => Number(p.match(/^(\d{1,2})\)/)?.[1])))) return byNo.map(one);
  // 「① 가 ② 나 ③ 다」 — 1번부터 차례로면 문제 번호다
  const byMark = split(s, new RegExp(`^ (?=${MARK} )`));
  if (inOrder(byMark.map((p) => CIRCLED.indexOf(p[0]!) + 1))) return byMark.map((p) => ({ no: p[0]!, mark: '', text: p.slice(1).trim() }));
  // 「1 가·2 나·3 다」
  const byDot = split(s, /^·(?=\d )/);
  if (inOrder(byDot.map((p) => Number(p.match(/^(\d) /)?.[1])))) return byDot.map((p) => ({ no: p[0]!, mark: '', text: p.slice(2).trim() }));
  const bySlash = split(s, /^ ?\/ ?/);
  if (bySlash.length > 1) return bySlash.map(one);
  const list = split(s, /^(?:·|, )/);
  if (!new RegExp(`^${MARK}|\\d번`).test(s) && list.every((p) => !/^\d+$/.test(p) && p.length > 1) && (list.length > 2 || (list.length === 2 && s.includes(', ') && list.every((p) => !p.includes(' '))))) return list.map((text) => ({ no: '', mark: '', text }));
  return [one(s)];
}
