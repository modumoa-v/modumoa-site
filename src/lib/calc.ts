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
