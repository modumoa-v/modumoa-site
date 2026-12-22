/**
 * 이자 계산 공용 함수 — 빌드(서버)와 브라우저 스크립트가 같은 식을 쓴다.
 * 모든 금리는 「연 %, 세전」, 금액은 원 단위.
 */

/** 이자 과세 유형 */
export const TAX_RATES = {
  normal: 0.154, // 일반과세 (이자소득세 14% + 지방소득세 1.4%)
  low: 0.014, // 조합 예탁금 비과세분 — 이자소득세 없이 농어촌특별세 1.4%만 (조세특례제한법 제89조의3)
  low5: 0.059, // 조합 예탁금 2026년 가입분 중 비과세 대상이 아닌 경우 — 분리과세 5% + 농어촌특별세 0.9% (2027년 가입분부터 9% + 0.5%)
  free: 0, // 비과세
} as const;
export type TaxKind = keyof typeof TAX_RATES;

/** 금액 구간별 금리. up_to 까지의 금액 「구간분」에 rate 를 적용한다 (null = 그 위 전부) */
export interface Tier {
  up_to: number | null;
  rate: number;
}

/** 구간별 금리를 반영한 1년치 세전 이자 */
export function annualInterest(amount: number, tiers: Tier[]): number {
  let rest = Math.max(0, amount);
  let floor = 0;
  let sum = 0;
  for (const t of tiers) {
    if (rest <= 0) break;
    const band = t.up_to == null ? rest : Math.max(0, Math.min(rest, t.up_to - floor));
    sum += (band * t.rate) / 100;
    rest -= band;
    if (t.up_to != null) floor = t.up_to;
  }
  return sum;
}

/** 맡긴 금액 전체 기준 실효 금리(연 %) */
export function effectiveRate(amount: number, tiers: Tier[]): number {
  if (amount <= 0) return tiers[0]?.rate ?? 0;
  return (annualInterest(amount, tiers) / amount) * 100;
}

export interface InterestResult {
  gross: number;
  tax: number;
  net: number;
}

function withTax(gross: number, kind: TaxKind): InterestResult {
  const tax = Math.floor(gross * TAX_RATES[kind]);
  return { gross: Math.floor(gross), tax, net: Math.floor(gross) - tax };
}

/** 파킹통장: 하루 단위 이자 (days 일 보관) */
export function parkingInterest(amount: number, tiers: Tier[], days: number, kind: TaxKind = 'normal'): InterestResult {
  return withTax((annualInterest(amount, tiers) * days) / 365, kind);
}

/** 정기예금: 단리, 만기 일시 지급 */
export function depositInterest(amount: number, ratePct: number, months: number, kind: TaxKind = 'normal'): InterestResult {
  return withTax((amount * ratePct * months) / 100 / 12, kind);
}

/** 정기적금: 매달 같은 금액, 단리 */
export function savingInterest(monthly: number, ratePct: number, months: number, kind: TaxKind = 'normal'): InterestResult {
  return withTax((monthly * ratePct * months * (months + 1)) / 2 / 100 / 12, kind);
}

export const won = (n: number): string => Math.round(n).toLocaleString('ko-KR');

/**
 * 금액 입력 칸 (브라우저에서만 쓴다): 숫자만 받고 천 단위 쉼표를 붙인다.
 * - 0 은 0 으로 보이고, 다 지우면 0 이 들어간다 — 칸이 비지 않는다.
 * - 앞자리 0 은 뗀다 ("05" → "5"). 그래서 0 이 있는 칸에 그냥 이어 쳐도 된다.
 * - 가운데를 고쳐도 커서가 끝으로 튀지 않고, 쉼표 앞뒤에서 지우면 쉼표가 아니라 숫자가 지워진다.
 */
export function bindAmountInput(el: HTMLInputElement, onChange: () => void): void {
  const digits = (v: string) => v.replace(/\D/g, '');
  let prev = digits(el.value);
  el.addEventListener('beforeinput', () => {
    prev = digits(el.value);
  });
  el.addEventListener('input', (e) => {
    const caret = el.selectionStart ?? el.value.length;
    let all = digits(el.value);
    let before = digits(el.value.slice(0, caret)).length;
    // 쉼표만 지워진 경우: 그 옆의 숫자를 지운 것으로 본다
    const kind = (e as InputEvent).inputType;
    if (all === prev && kind === 'deleteContentBackward' && before > 0) {
      all = all.slice(0, before - 1) + all.slice(before);
      before -= 1;
    } else if (all === prev && kind === 'deleteContentForward' && before < all.length) {
      all = all.slice(0, before) + all.slice(before + 1);
    }
    const trimmed = all.replace(/^0+(?=\d)/, '').slice(0, 15);
    const keep = Math.max(0, before - (all.length - all.replace(/^0+(?=\d)/, '').length));
    const text = trimmed ? Number(trimmed).toLocaleString('ko-KR') : '0';
    el.value = text;
    let pos = 0;
    for (let seen = 0; pos < text.length && seen < keep; pos += 1) if (/\d/.test(text[pos])) seen += 1;
    if (!trimmed || (text === '0' && keep === 0)) pos = text.length;
    if (document.activeElement === el) el.setSelectionRange(pos, pos);
    onChange();
  });
}

/** 숫자 칸(금리·기간·나이): 비워 둔 채 나가면 0 을 넣는다 */
export function zeroWhenEmpty(el: HTMLInputElement, onChange: () => void): void {
  el.addEventListener('blur', () => {
    if (el.value.trim() !== '') return;
    el.value = '0';
    onChange();
  });
}

/** 5000000 → "500만 원", 100000000 → "1억 원" */
export function wonShort(n: number): string {
  if (n >= 100000000) {
    const eok = n / 100000000;
    return `${Number.isInteger(eok) ? eok : eok.toFixed(1)}억 원`;
  }
  if (n >= 10000) {
    const man = n / 10000;
    return `${Number.isInteger(man) ? man.toLocaleString('ko-KR') : man.toFixed(1)}만 원`;
  }
  return `${won(n)}원`;
}
