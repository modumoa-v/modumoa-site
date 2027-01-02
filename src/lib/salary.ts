/**
 * 연봉 실수령액 계산 — 빌드(정적 페이지)와 브라우저 스크립트가 같은 함수를 쓴다.
 *
 * 숫자는 모두 데이터 파일에서 읽는다. 요율·상한이 바뀌면 코드가 아니라 데이터를 고친다.
 *  - src/data/payroll-2027.json          4대보험 요율·상하한 (출처·확인일 포함)
 *  - src/data/income-tax-table-2026.json 소득세법 시행령 [별표 2] 근로소득 간이세액표 전체
 *
 * 금액은 원 단위. 보험료·세액의 10원 미만은 버린다.
 */
import PAYROLL from '../data/payroll-2027.json' with { type: 'json' };
import TAX from '../data/income-tax-table-2026.json' with { type: 'json' };

export const SALARY_YEAR: number = PAYROLL.year;
export const MEAL_NONTAX: number = PAYROLL.meal_nontax;
export const PAYROLL_DATA = PAYROLL;
export const TAX_TABLE_REVISED: string = TAX.revised;

const ROWS = TAX.rows as number[][];
const AT_10000 = TAX.at_10000 as number[];
const OVER = TAX.over_10000 as { over: number; up_to: number | null; add: number; rate: number; factor: number }[];
const TABLE_TOP = 10_000_000;

/** 요율(%)을 곱하고 10원 미만을 버린다. 소수 오차가 끼지 않게 정수로 계산한다 */
function pctFloor10(base: number, ratePct: number): number {
  const r = Math.round(ratePct * 1000); // 3.595% → 3595
  return Math.floor((Math.round(base) * r) / 1_000_000) * 10;
}

/** 간이세액표의 한 줄(가족 수 1~11명 세액 11칸). 표 밖(1,000만 원 초과)은 별표의 산식으로 만든다 */
function taxRow(monthlyTaxable: number): number[] {
  const v = Math.floor(monthlyTaxable);
  if (v < ROWS[0][0] * 1000) return new Array(11).fill(0);
  if (v < TABLE_TOP) {
    let lo = 0;
    let hi = ROWS.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (ROWS[mid][0] * 1000 <= v) lo = mid;
      else hi = mid - 1;
    }
    return ROWS[lo].slice(2);
  }
  if (v === TABLE_TOP) return AT_10000.slice();
  const band = OVER.find((b) => b.up_to == null || v <= b.up_to * 1000) ?? OVER[OVER.length - 1];
  // 초과분 × (98%) × 세율 — 소수 오차가 끼지 않게 정수로 계산하고 10원 미만은 버린다
  const extra = Math.floor(((v - band.over * 1000) * Math.round(band.factor * 100) * Math.round(band.rate * 100)) / 100_000) * 10 + band.add;
  return AT_10000.map((t) => t + extra);
}

/**
 * 매달 떼는 소득세 (근로소득 간이세액표 100% 기준)
 * @param monthlyTaxable 월급여액 — 비과세 소득을 뺀 금액
 * @param family 공제대상가족 수 (본인 포함, 1명 이상)
 * @param kids 그중 8세 이상 20세 이하 자녀 수
 */
export function incomeTax(monthlyTaxable: number, family = 1, kids = 0): number {
  const f = Math.max(1, Math.floor(family) || 1);
  const row = taxRow(monthlyTaxable);
  // 가족이 11명을 넘으면: 11명 세액 − (10명 세액 − 11명 세액) × 넘는 인원
  let tax = f <= 11 ? row[f - 1] : row[10] - (row[9] - row[10]) * (f - 11);
  const k = Math.max(0, Math.min(Math.floor(kids) || 0, f - 1));
  const c = TAX.child_credit;
  if (k === 1) tax -= c.one;
  else if (k === 2) tax -= c.two;
  else if (k >= 3) tax -= c.two + (k - 2) * c.each_over_two;
  return Math.max(0, tax);
}

export interface SalaryInput {
  /** 연봉 (세전, 원) */
  annual: number;
  /** 월 비과세액 (원). 기본값은 식대 20만 원 */
  nontax?: number;
  /** 공제대상가족 수 (본인 포함) */
  family?: number;
  /** 8세 이상 20세 이하 자녀 수 */
  kids?: number;
}

export interface SalaryResult {
  monthly: number;
  nontax: number;
  taxable: number;
  pension: number;
  health: number;
  care: number;
  employment: number;
  incomeTax: number;
  localTax: number;
  deductions: number;
  net: number;
  annualNet: number;
}

/** 연봉 → 월 실수령액과 공제 내역 (연봉을 12로 나눠 매달 같은 금액을 받는 경우) */
export function monthlyNet(input: SalaryInput): SalaryResult {
  const monthly = Math.floor(Math.max(0, input.annual) / 12);
  const nontax = Math.min(monthly, Math.max(0, Math.floor(input.nontax ?? MEAL_NONTAX)));
  const taxable = monthly - nontax;

  // 국민연금: 기준소득월액(천 원 미만 버림, 하한~상한) × 근로자 요율
  const p = PAYROLL.pension;
  const pensionBase = taxable <= 0 ? 0 : Math.min(p.max_base, Math.max(p.min_base, Math.floor(taxable / 1000) * 1000));
  const pension = pctFloor10(pensionBase, p.employee_rate);

  // 건강보험: 보수월액 × 근로자 요율 (보험료 상·하한의 절반까지)
  const h = PAYROLL.health;
  const health = taxable <= 0 ? 0 : Math.min(h.premium_cap_total / 2, Math.max(h.premium_floor_total / 2, pctFloor10(taxable, h.employee_rate)));
  // 장기요양: 건강보험료 × (장기요양보험료율 ÷ 건강보험료율)
  const care = pctFloor10(health, PAYROLL.care.ratio_to_health);
  const employment = pctFloor10(taxable, PAYROLL.employment.employee_rate);

  const tax = incomeTax(taxable, input.family ?? 1, input.kids ?? 0);
  const localTax = Math.floor((tax * PAYROLL.local_tax_ratio) / 100 / 10) * 10;

  const deductions = pension + health + care + employment + tax + localTax;
  // 국민연금·건강보험은 하한이 있어, 월급이 아주 적으면 떼는 돈이 더 크다
  const net = Math.max(0, monthly - deductions);
  return { monthly, nontax, taxable, pension, health, care, employment, incomeTax: tax, localTax, deductions, net, annualNet: net * 12 };
}

/** 정적 페이지로 미리 만들어 두는 연봉 (만 원). 늘리거나 줄이려면 이 줄만 고친다 */
export const SALARY_PRESETS = [3000, 3500, 4000, 4500, 5000, 5500, 6000, 7000, 8000, 9000, 10000, 12000] as const;
/** 계산기 화면의 빠른 금액 버튼 (만 원) */
export const SALARY_QUICK = [3000, 4000, 5000, 6000, 7000, 8000, 10000, 12000] as const;

/** 3000 → "3,000만 원", 10000 → "1억 원", 12000 → "1억 2,000만 원" */
export function manLabel(man: number): string {
  const eok = Math.floor(man / 10000);
  const rest = man % 10000;
  if (eok === 0) return `${rest.toLocaleString('ko-KR')}만 원`;
  return rest === 0 ? `${eok}억 원` : `${eok}억 ${rest.toLocaleString('ko-KR')}만 원`;
}
