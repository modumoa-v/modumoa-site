/** 계산기 결과 판(PC): 숫자가 길어지면(입력 칸도) 글자 크기만 줄여 판의 높이를 지킨다. 크기 계산은 src/styles/pc/calc.css 의 --n(큰 숫자) · --w(그 아래에서 가장 긴 숫자) */
export const fitStyle = (big: string, rest: string[]) => `--n:${big.length};--w:${Math.max(...rest.map((t) => t.length))}`;

export function fitResult(box: HTMLElement, bigId: string): void {
  const text = (el: Element) => (el.textContent ?? '').trim();
  box.style.cssText = fitStyle(text(document.getElementById(bigId)!), Array.from(box.querySelectorAll('[data-fit]'), text));
  for (const el of document.querySelectorAll<HTMLInputElement>('.calc-fields input')) el.style.setProperty('--len', String(Math.max(3, el.value.length)));
}
