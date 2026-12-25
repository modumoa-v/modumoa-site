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

/*
 * 이자는 모두 정수(BigInt)로 계산한다.
 * 소수 금리를 그대로 곱하면 1,000,000 × 2.01% 가 20,099.999… 가 되어 1원이 깎이기 때문이다.
 * 금리는 100만 배(소수 여섯째 자리까지)로 올려 정수로 만들고, 나눗셈은 맨 끝에 한 번만 해서 원 단위 미만을 버린다.
 */
const RATE_SCALE = 1_000_000;
const big = (n: number): bigint => BigInt(Math.max(0, Math.round(Number.isFinite(n) ? n : 0)));
const rateUnits = (pct: number): bigint => big(pct * RATE_SCALE);
/** 세율(0.154 등)을 천분율 정수로 */
const taxMilli = (kind: TaxKind): bigint => BigInt(Math.round(TAX_RATES[kind] * 1000));
/** 1년치 이자를 원으로 바꾸는 나눗수 (금리 % → 100, 금리 배율 → RATE_SCALE) */
const ANNUAL_DIV = BigInt(100 * RATE_SCALE);

/** 구간별 금리를 반영한 1년치 세전 이자 × ANNUAL_DIV — 정수 */
function annualUnits(amount: number, tiers: Tier[]): bigint {
  let rest = big(amount);
  let floor = 0n;
  let sum = 0n;
  for (const t of tiers) {
    if (rest <= 0n) break;
    let band = rest;
    if (t.up_to != null) {
      const width = big(t.up_to) - floor;
      band = width <= 0n ? 0n : rest < width ? rest : width;
      floor = big(t.up_to);
    }
    sum += band * rateUnits(t.rate);
    rest -= band;
  }
  return sum;
}

/** 구간별 금리를 반영한 1년치 세전 이자 */
export function annualInterest(amount: number, tiers: Tier[]): number {
  return Number(annualUnits(amount, tiers)) / Number(ANNUAL_DIV);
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
  /** 같은 값의 정수 원본. 약 9,007조 원(2^53)을 넘는 결과는 숫자로는 1원 단위까지 담을 수 없어, 화면에 찍을 때는 이쪽을 쓴다 */
  exact: { gross: bigint; tax: bigint; net: bigint };
}

/**
 * 세전 이자가 (num ÷ den)원일 때의 결과. 이자와 세금 모두 원 단위 미만을 버린다.
 * 세금은 버리기 전의 이자에 세율을 곱한다 — 이전 식 Math.floor(이자 × 세율) 과 같은 뜻이고, 오차만 없앴다.
 */
function withTax(num: bigint, den: bigint, kind: TaxKind): InterestResult {
  const gross = num / den;
  const tax = (num * taxMilli(kind)) / (den * 1000n);
  const net = gross - tax;
  return { gross: Number(gross), tax: Number(tax), net: Number(net), exact: { gross, tax, net } };
}

/** 파킹통장: 하루 단위 이자 (days 일 보관) */
export function parkingInterest(amount: number, tiers: Tier[], days: number, kind: TaxKind = 'normal'): InterestResult {
  return withTax(annualUnits(amount, tiers) * big(days), ANNUAL_DIV * 365n, kind);
}

/** 정기예금: 단리, 만기 일시 지급 */
export function depositInterest(amount: number, ratePct: number, months: number, kind: TaxKind = 'normal'): InterestResult {
  return withTax(big(amount) * rateUnits(ratePct) * big(months), ANNUAL_DIV * 12n, kind);
}

/** 정기적금: 매달 같은 금액, 단리 */
export function savingInterest(monthly: number, ratePct: number, months: number, kind: TaxKind = 'normal'): InterestResult {
  const m = big(months);
  return withTax(big(monthly) * rateUnits(ratePct) * m * (m + 1n), ANNUAL_DIV * 24n, kind);
}

/** 예금·적금과 같은 조건으로 파킹통장에 넣었을 때의 세후 이자(일반과세). 적금이면 매달 쌓이는 잔액마다 구간 금리를 적용한다 */
export function parkingLike(amount: number, tiers: Tier[], months: number, monthly: boolean): number {
  let gross = 0;
  if (monthly) for (let k = 1; k <= months; k += 1) gross += annualInterest(amount * k, tiers) / 12;
  else gross = (annualInterest(amount, tiers) * months) / 12;
  gross = Math.floor(gross + 1e-6);
  return gross - Math.floor(gross * TAX_RATES.normal + 1e-6);
}

export const won = (n: number | bigint): string => (typeof n === 'bigint' ? n : Math.round(n)).toLocaleString('ko-KR');

/* ---------- 입력 칸 (브라우저에서만 쓴다) ---------- */

/** 전각 숫자(０-９)를 반각으로 */
const halfWidth = (v: string): string => v.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));

/** 입력 직전(beforeinput)의 값과 선택 영역 */
interface Snapshot {
  value: string;
  start: number;
  end: number;
}
const snapshot = (el: HTMLInputElement): Snapshot => ({
  value: el.value,
  start: el.selectionStart ?? el.value.length,
  end: el.selectionEnd ?? el.value.length,
});
/** 받아들일 수 없는 입력을 되돌린다: 값과 커서(선택 영역)를 입력 전 그대로 */
function revert(el: HTMLInputElement, was: Snapshot | null, fallback: string): void {
  el.value = was ? was.value : fallback;
  if (document.activeElement !== el) return;
  if (was) el.setSelectionRange(was.start, was.end);
  else el.setSelectionRange(el.value.length, el.value.length);
}
/** 0 만 있는 칸에서 커서를 0 의 왼쪽에 두고 숫자를 친 경우 — 원래 있던 0 을 떼야 한다 ("50" 이 아니라 "5") */
const typedBeforeZero = (was: Snapshot | null, kind: string, now: string): boolean =>
  !!was && was.value === '0' && was.start === 0 && was.end === 0 && kind.startsWith('insert') && /^\d+0$/.test(now);

export interface AmountInputOptions {
  /** 넣을 수 있는 가장 큰 값. 넘으면 이 값으로 바꿔 칸에 보여 준다 — 칸의 값이 곧 계산 값이다 */
  max?: number;
  /** 방금 입력이 상한에 걸렸는지 알려 준다 — 칸 아래 「최대 ○○까지 계산합니다」 안내를 켜고 끄는 데 쓴다 */
  onLimit?: (hit: boolean) => void;
}

/**
 * 금액 입력 칸: 숫자만 받고 천 단위 쉼표를 붙인다.
 * - 0 은 0 으로 보이고, 다 지우면 0 이 들어간다 — 칸이 비지 않는다.
 * - 앞자리 0 은 뗀다 ("05" → "5"). 0 만 있는 칸에서는 커서가 어느 쪽에 있든 친 숫자가 0 을 대신한다.
 * - 가운데를 고쳐도 커서가 끝으로 튀지 않고, 쉼표 앞뒤에서 지우면 쉼표가 아니라 숫자가 지워진다.
 *   쉼표를 골라서(선택해서) 지운 경우에는 아무 숫자도 지우지 않는다.
 * - 붙여넣기·끌어다 놓기는 숫자·쉼표·공백·끝의 「원」만 받는다. "1.2억" · "-500" · "1,000.50" 처럼
 *   숫자만 남기면 뜻이 달라지는 글은 통째로 거절하고 원래 값을 둔다. 글자 키도 받지 않는다.
 * - 한글 입력기로 조합하는 동안은 건드리지 않고, 조합이 끝났을 때 한 번 정리한다.
 * - 정리한 값이 칸의 값과 같으면 다시 쓰지 않는다 (값을 다시 쓰면 브라우저의 실행 취소 기록이 끊긴다).
 */
export function bindAmountInput(el: HTMLInputElement, onChange: () => void, opts: AmountInputOptions = {}): void {
  const max = BigInt(Math.min(Math.floor(opts.max ?? Number.MAX_SAFE_INTEGER), Number.MAX_SAFE_INTEGER));
  const pasteOk = (text: string) => {
    const t = halfWidth(text).trim();
    return /\d/.test(t) && /^[\d,\s]*원?$/.test(t);
  };

  // 바로 앞 beforeinput 에서 적어 둔 상태. beforeinput 없이 온 입력(자동 완성 등)에서는 null
  let before: Snapshot | null = null;
  let composing = false;
  // 조합을 시작하기 직전의 상태 — 조합 중의 beforeinput 은 이미 글자가 들어간 뒤라 기준으로 쓸 수 없다
  let composeFrom: Snapshot | null = null;
  // 조합이 끝나면서 정리해 둔 값. 같은 순간에 뒤따라오는 input 이 그 값 그대로면 다시 계산하지 않는다
  let settled: string | null = null;

  function apply(kind: string, data: string | null) {
    const was = before;
    before = null;

    // paste·drop 이벤트를 거치지 않고 들어온 붙여넣기를 위한 두 번째 문턱
    if (was && (kind === 'insertFromPaste' || kind === 'insertFromDrop') && data != null && !pasteOk(data)) {
      revert(el, was, was.value);
      return;
    }

    const raw = halfWidth(el.value);
    const caret = el.selectionStart ?? raw.length;
    let all = raw.replace(/\D/g, '');
    let lead = raw.slice(0, caret).replace(/\D/g, '').length;

    if (was && was.start === was.end && raw !== was.value && all === halfWidth(was.value).replace(/\D/g, '')) {
      // 숫자는 그대로인데 글자만 줄었다 = 쉼표만 지워졌다 → 그 옆의 숫자를 지운 것으로 본다
      if (kind === 'deleteContentBackward' && lead > 0) {
        all = all.slice(0, lead - 1) + all.slice(lead);
        lead -= 1;
      } else if (kind === 'deleteContentForward' && lead < all.length) {
        all = all.slice(0, lead) + all.slice(lead + 1);
      }
    } else if (typedBeforeZero(was, kind, all)) {
      all = all.slice(0, -1);
    }

    const stripped = all.replace(/^0+(?=\d)/, '');
    let value = stripped ? BigInt(stripped) : 0n;
    const hit = value > max;
    if (hit) value = max;
    const text = Number(value).toLocaleString('ko-KR');

    if (el.value !== text) {
      el.value = text;
      let pos = text.length;
      if (!hit && value !== 0n) {
        // 커서 앞에 있던 숫자 개수를 그대로 지킨다 (떼어 낸 앞자리 0 은 뺀다)
        const keep = Math.min(stripped.length, Math.max(0, lead - (all.length - stripped.length)));
        pos = 0;
        for (let seen = 0; pos < text.length && seen < keep; pos += 1) if (/\d/.test(text[pos])) seen += 1;
      }
      if (document.activeElement === el) el.setSelectionRange(pos, pos);
    }
    opts.onLimit?.(hit);
    onChange();
  }

  el.addEventListener('beforeinput', (e) => {
    before = snapshot(el);
    // 숫자가 하나도 없는 글자 키는 받지 않는다 — 선택해 둔 숫자가 글자 때문에 지워지지 않게.
    // (조합 입력은 여기서 막을 수 없어 조합이 끝난 뒤에 정리한다)
    if (e.inputType === 'insertText' && !e.isComposing && e.data && !/\d/.test(halfWidth(e.data))) {
      e.preventDefault();
      before = null;
    }
  });
  el.addEventListener('paste', (e) => {
    if (!pasteOk(e.clipboardData?.getData('text') ?? '')) e.preventDefault();
  });
  el.addEventListener('drop', (e) => {
    if (!pasteOk(e.dataTransfer?.getData('text') ?? '')) e.preventDefault();
  });
  el.addEventListener('compositionstart', () => {
    composing = true;
    composeFrom = snapshot(el);
  });
  el.addEventListener('compositionend', () => {
    composing = false;
    before = composeFrom;
    composeFrom = null;
    apply('insertCompositionText', null);
    // 브라우저에 따라 조합이 끝난 직후 input 이 한 번 더 온다. 같은 순간의 것만 건너뛴다
    settled = el.value;
    setTimeout(() => {
      settled = null;
    }, 0);
  });
  el.addEventListener('input', (e) => {
    const ev = e as InputEvent;
    if (composing || ev.isComposing) return;
    if (settled !== null && el.value === settled) return;
    apply(ev.inputType || '', ev.data ?? null);
  });
}

/**
 * 금리 칸: 숫자와 소수점 하나, 0~max, 소수 decimals 자리까지. "3." 처럼 치는 중인 값은 그대로 둔다.
 * 받아들일 수 없는 입력("3,5" · "-3.5" · "3..5" · 글자 · 상한 초과 · 자릿수 초과)은 통째로 거절하고 원래 값을 둔다
 * — 칸에 보이는 값이 곧 계산 값이다. 비워 둔 채 나가면 0, "3." 으로 나가면 "3", ".5" 로 나가면 "0.5" 로 정리한다.
 */
export function bindRateInput(el: HTMLInputElement, onChange: () => void, opts: { max?: number; decimals?: number } = {}): void {
  const max = opts.max ?? 100;
  const shape = new RegExp('^\\d*(?:\\.\\d{0,' + (opts.decimals ?? 3) + '})?$');
  const ok = (v: string) => shape.test(v) && (Number(v) || 0) <= max;
  let good = ok(el.value) ? el.value : '0';
  let before: Snapshot | null = null;
  let composing = false;
  let composeFrom: Snapshot | null = null;

  function settle(kind: string) {
    const was = before;
    before = null;
    let v = halfWidth(el.value);
    if (typedBeforeZero(was, kind, v)) v = v.slice(0, -1);
    if (!ok(v)) {
      revert(el, was, good);
      return;
    }
    // 앞자리 0 정리: "03" → "3" ("0.5" 의 0 은 둔다)
    const tidy = v.replace(/^0+(?=\d)/, '');
    if (el.value !== tidy) {
      // 커서는 앞에서 떼어 낸 0 의 개수만큼만 당긴다
      const pos = Math.max(0, Math.min(tidy.length, (el.selectionStart ?? tidy.length) - (v.length - tidy.length)));
      el.value = tidy;
      if (document.activeElement === el) el.setSelectionRange(pos, pos);
    }
    good = tidy;
    onChange();
  }

  el.addEventListener('beforeinput', () => {
    before = snapshot(el);
  });
  el.addEventListener('compositionstart', () => {
    composing = true;
    composeFrom = snapshot(el);
  });
  el.addEventListener('compositionend', () => {
    composing = false;
    before = composeFrom;
    composeFrom = null;
    settle('insertCompositionText');
  });
  el.addEventListener('input', (e) => {
    const ev = e as InputEvent;
    if (composing || ev.isComposing) return;
    settle(ev.inputType || '');
  });
  el.addEventListener('blur', () => {
    let next = el.value.trim().replace(/\.$/, '');
    if (next.startsWith('.')) next = `0${next}`;
    if (next === '') next = '0';
    if (next === el.value) return;
    el.value = next;
    good = next;
    onChange();
  });
}

/**
 * 기간·개월 수 칸: 0 이상의 정수만 받는다. 빈칸은 그대로 둔다 — 「아직 안 넣었다」는 뜻이고, 안내는 화면이 한다.
 * 숫자가 아닌 입력은 통째로 거절하고 원래 값을 두며, max() 를 넘으면 그 값으로 바꿔 칸에 보여 준다.
 */
export function bindIntInput(el: HTMLInputElement, onChange: () => void, opts: { max?: () => number } = {}): void {
  const ok = (v: string) => /^\d*$/.test(v);
  let good = ok(el.value) ? el.value : '';
  let before: Snapshot | null = null;
  let composing = false;
  let composeFrom: Snapshot | null = null;

  function settle(kind: string) {
    const was = before;
    before = null;
    let v = halfWidth(el.value);
    if (typedBeforeZero(was, kind, v)) v = v.slice(0, -1);
    if (!ok(v)) {
      revert(el, was, good);
      return;
    }
    let tidy = v.replace(/^0+(?=\d)/, '');
    const lead = v.length - tidy.length;
    const cap = opts.max?.();
    const capped = cap != null && tidy !== '' && (tidy.length > 15 || Number(tidy) > cap);
    if (capped) tidy = String(cap);
    if (el.value !== tidy) {
      const pos = capped ? tidy.length : Math.max(0, Math.min(tidy.length, (el.selectionStart ?? tidy.length) - lead));
      el.value = tidy;
      if (document.activeElement === el) el.setSelectionRange(pos, pos);
    }
    good = tidy;
    onChange();
  }

  el.addEventListener('beforeinput', () => {
    before = snapshot(el);
  });
  el.addEventListener('compositionstart', () => {
    composing = true;
    composeFrom = snapshot(el);
  });
  el.addEventListener('compositionend', () => {
    composing = false;
    before = composeFrom;
    composeFrom = null;
    settle('insertCompositionText');
  });
  el.addEventListener('input', (e) => {
    const ev = e as InputEvent;
    if (composing || ev.isComposing) return;
    settle(ev.inputType || '');
  });
}

/** 숫자 칸: 비워 둔 채 나가면 0 을 넣는다 */
export function zeroWhenEmpty(el: HTMLInputElement, onChange: () => void): void {
  el.addEventListener('blur', () => {
    if (el.value.trim() !== '') return;
    el.value = '0';
    onChange();
  });
}

/**
 * 금액을 반올림 없이 읽기 쉽게: 3,500,000 → "350만 원", 3,501,200 → "350만 1,200원", 123,456,789 → "1억 2,345만 6,789원".
 * 넣은 값을 되짚어 보여 줄 때 쓴다 (wonShort 는 "1.0만 원" 처럼 반올림하므로 확인용으로는 쓰지 않는다).
 */
export function wonExact(n: number): string {
  const v = Math.max(0, Math.round(n));
  if (v < 10000) return `${v.toLocaleString('ko-KR')}원`;
  const jo = Math.floor(v / 1e12);
  const eok = Math.floor((v % 1e12) / 1e8);
  const man = Math.floor((v % 1e8) / 1e4);
  const rest = v % 1e4;
  const parts: string[] = [];
  if (jo) parts.push(`${jo.toLocaleString('ko-KR')}조`);
  if (eok) parts.push(`${eok.toLocaleString('ko-KR')}억`);
  if (man) parts.push(`${man.toLocaleString('ko-KR')}만`);
  return rest ? `${parts.join(' ')} ${rest.toLocaleString('ko-KR')}원` : `${parts.join(' ')} 원`;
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

/** 파킹통장 PC 금액 막대에 글자로 적는 금액 */
export const RULER_STOPS = [1_000_000, 10_000_000, 30_000_000, 50_000_000, 100_000_000];
/** 막대를 끌 때 금액이 바뀌는 단위 */
export const RULER_STEP = 10_000_000;
/** 막대에서 금액의 자리 (0 = 왼쪽 끝, 1 = 1억 원). 어디서나 간격이 같고, 0원 자리는 100만 원이 맡는다 */
export const rulerAt = (amount: number): number => (amount <= RULER_STOPS[0] ? 0 : Math.min(1, amount / 100_000_000));
/** 막대의 자리에서 가장 가까운 금액 (1,000만 원 단위, 왼쪽 끝은 100만 원) */
export const rulerAmount = (at: number): number => Math.max(RULER_STOPS[0], Math.round((at * 100_000_000) / RULER_STEP) * RULER_STEP);
