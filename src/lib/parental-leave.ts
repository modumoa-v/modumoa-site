/**
 * 육아휴직 급여 계산 — 빌드와 브라우저 스크립트가 같은 함수를 쓴다.
 * 지급률·상한·하한은 src/data/parental-leave-2026.json (고용보험법 시행령 제95조·제95조의3) 에서 읽는다.
 */
import DATA from '../data/parental-leave-2026.json' with { type: 'json' };

export const LEAVE_YEAR: number = DATA.year;
export const LEAVE_DATA = DATA;
export const LEAVE_MAX_MONTHS: number = DATA.max_months;

/** basic 일반 · together 부모함께 육아휴직제(옛 6+6) · single 한부모 */
export type LeaveMode = 'basic' | 'together' | 'single';

export interface LeaveMonth {
  month: number;
  /** 통상임금 대비 지급률 (%) */
  rate: number;
  /** 그달의 상한액 */
  cap: number;
  amount: number;
  /** 상한(cap)·하한(floor)에 걸렸는지 */
  limited: 'cap' | 'floor' | null;
}

export interface LeaveResult {
  months: LeaveMonth[];
  total: number;
  /** 가장 많이 받는 달의 금액 */
  max: number;
}

interface Band {
  from: number;
  to: number | null;
  rate: number;
  cap: number;
}

function band(month: number, mode: LeaveMode): { rate: number; cap: number } {
  if (mode === 'together' && month <= DATA.together_caps.length) return { rate: 100, cap: DATA.together_caps[month - 1] };
  const bands = (mode === 'single' ? DATA.single_parent : DATA.basic) as Band[];
  const b = bands.find((x) => month >= x.from && (x.to == null || month <= x.to)) ?? bands[bands.length - 1];
  return { rate: b.rate, cap: b.cap };
}

/**
 * @param wage 월 통상임금 (원)
 * @param months 휴직 개월 수 (1 ~ LEAVE_MAX_MONTHS)
 */
export function leavePay(wage: number, months: number, mode: LeaveMode = 'basic'): LeaveResult {
  const w = Math.max(0, Math.floor(wage));
  const n = Math.max(0, Math.min(LEAVE_MAX_MONTHS, Math.floor(months) || 0));
  const out: LeaveMonth[] = [];
  let total = 0;
  let max = 0;
  for (let m = 1; m <= n; m++) {
    const { rate, cap } = band(m, mode);
    const raw = Math.floor((w * rate) / 100);
    let amount = raw;
    let limited: LeaveMonth['limited'] = null;
    if (raw > cap) {
      amount = cap;
      limited = 'cap';
    } else if (raw < DATA.floor) {
      amount = DATA.floor;
      limited = 'floor';
    }
    out.push({ month: m, rate, cap, amount, limited });
    total += amount;
    max = Math.max(max, amount);
  }
  return { months: out, total, max };
}
