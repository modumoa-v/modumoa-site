/** 글자 폭 어림 (글자 크기의 배수, 자간 -0.06em 안팎일 때) */
const widthOf = (s: string) =>
  [...s].reduce((sum, c) => sum + (/[가-힣ㄱ-ㅎ]/.test(c) ? 0.82 : /[\s·.,:!'"()\u2060]/.test(c) ? (c === '\u2060' ? 0 : 0.22) : 0.56), 0);

/**
 * 큰 글의 줄을 미리 나눈다. 글꼴이 늦게 와도 줄바꿈이 달라지지 않게, 브라우저에 맡기지 않고 빌드할 때 정한다.
 * 들어가는 가장 적은 줄 수로, 가장 긴 줄이 가장 짧아지게 나눈다. 같으면 앞줄을 짧게.
 * @param parts 끊어도 되는 조각 (합치면 원래 글이 된다)
 * @param max 한 줄의 최대 폭 (글자 크기의 배수)
 */
export function breakLines(parts: string[], max: number): string[] {
  const split = (from: number, lines: number): string[][] =>
    lines === 1
      ? [[parts.slice(from).join('')]]
      : parts.slice(from + 1).flatMap((_, i) => split(from + 1 + i, lines - 1).map((rest) => [parts.slice(from, from + 1 + i).join(''), ...rest]));
  const longest = (lines: string[]) => Math.max(...lines.map((l) => widthOf(l.trim())));
  for (let n = 1; n <= Math.min(4, parts.length); n++) {
    const best = split(0, n).sort((a, b) => longest(a) - longest(b) || widthOf(a[0]!) - widthOf(b[0]!))[0]!;
    if (longest(best) <= max || n === Math.min(4, parts.length)) return best.map((l) => l.trim());
  }
  return [parts.join('')];
}
