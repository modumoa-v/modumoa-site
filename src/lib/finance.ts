import parkingRaw from '../data/parking.json';
import cardsRaw from '../data/cards.json';
import benefitsRaw from '../data/benefits.json';
import offersRaw from '../data/affiliates.json';
import { effectiveRate, parkingInterest, type Tier } from './calc';
import { BUILD_DATE } from './events';

/* ------------------------------------------------------------------ *
 * 스키마 (자세한 설명은 저장소 루트의 DATA.md)
 * ------------------------------------------------------------------ */

export interface ParkingItem {
  id: string;
  bank: string;
  product: string;
  /** bank: 1금융권 · savings: 저축은행 · securities: 증권사(CMA 등) */
  sector: 'bank' | 'savings' | 'securities';
  base_rate: number;
  max_rate: number;
  tiers: Tier[];
  conditions: string[];
  interest_cycle: 'daily' | 'monthly' | 'quarterly';
  protected: boolean;
  url: string;
  affiliate_url?: string;
  note?: string;
}
export interface ParkingFile {
  updated_at: string;
  is_sample?: boolean;
  items: ParkingItem[];
}

export interface CardItem {
  id: string;
  issuer: string;
  name: string;
  channel: string;
  cashback: number;
  spend_required: number;
  spend_by: string;
  annual_fee: number;
  target: string;
  deadline: string;
  conditions: string[];
  url: string;
  affiliate_url?: string;
  /** 여신금융협회 등 광고 심의필 번호 — 제휴 링크를 걸 때 필수 */
  review_no?: string;
  note?: string;
}
export interface CardsFile {
  updated_at: string;
  month: string;
  is_sample?: boolean;
  items: CardItem[];
}

export interface BenefitItem {
  id: string;
  name: string;
  type: 'once' | 'monthly';
  /** type=once: [첫째, 둘째, 셋째 이상] */
  amount_by_order?: number[];
  /** type=monthly: 아이 개월 수 구간별 월 지급액 (양 끝 포함) */
  schedule?: { from_month: number; to_month: number; amount: number }[];
  provider: string;
  note?: string;
  url?: string;
}
export interface BenefitsFile {
  updated_at: string;
  is_sample?: boolean;
  base_year: number;
  items: BenefitItem[];
}

export interface Offer {
  id: string;
  title: string;
  desc: string;
  /** 강조해서 보여 줄 혜택 한마디 (예: "최대 10만 원 캐시백") */
  benefit?: string;
  /** 버튼 문구 (없으면 "혜택 보기") */
  cta?: string;
  url: string;
  /** 노출 위치: event(이벤트 상세·목록) · parking · cards · calc · guide */
  placements: string[];
  /** 이벤트 태그와 하나라도 겹치면 우선 노출 (비우면 항상 후보) */
  match_tags?: string[];
  /** 광고주 표기 (예: "○○카드") */
  advertiser: string;
  review_no?: string;
  /** 제휴 네트워크: adpick · linkprice · direct (없으면 direct). 화면에는 나오지 않고 클릭 로그에만 남는다 */
  network?: string;
  /** 노출 기간 (YYYY-MM-DD, 둘 다 선택). 기간 밖이면 active 여도 내려간다 */
  starts?: string;
  ends?: string;
  /** false 로 두면 내려간다 (없으면 노출) */
  active?: boolean;
}

/* ------------------------------------------------------------------ *
 * 빌드 시 검증 — 공급 데이터가 스키마와 다르면 어디가 틀렸는지 알려 주고 빌드를 멈춘다
 * ------------------------------------------------------------------ */

function fail(file: string, where: string, msg: string): never {
  throw new Error(`[data] src/data/${file} ${where}: ${msg}`);
}
const isStr = (v: unknown): v is string => typeof v === 'string';
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isDate = (v: unknown) => isStr(v) && /^\d{4}-\d{2}-\d{2}$/.test(v);

function checkParking(file: ParkingFile) {
  const F = 'parking.json';
  if (!Array.isArray(file.items)) fail(F, 'items', '배열이어야 합니다');
  const ids = new Set<string>();
  file.items.forEach((it, i) => {
    const at = `items[${i}]${it?.id ? ` (${it.id})` : ''}`;
    if (!isStr(it.id) || !/^[a-z0-9-]+$/.test(it.id)) fail(F, at, 'id 는 영문 소문자·숫자·하이픈만 쓸 수 있습니다');
    if (ids.has(it.id)) fail(F, at, 'id 가 중복됩니다');
    ids.add(it.id);
    for (const k of ['bank', 'product', 'url'] as const) if (!isStr(it[k]) || !it[k]) fail(F, at, `${k} 가 비어 있습니다`);
    if (!['bank', 'savings', 'securities'].includes(it.sector)) fail(F, at, 'sector 는 bank | savings | securities 중 하나여야 합니다');
    if (!['daily', 'monthly', 'quarterly'].includes(it.interest_cycle)) fail(F, at, 'interest_cycle 은 daily | monthly | quarterly 중 하나여야 합니다');
    if (!isNum(it.base_rate) || !isNum(it.max_rate)) fail(F, at, 'base_rate · max_rate 는 숫자(연 %)여야 합니다');
    if (!Array.isArray(it.tiers) || !it.tiers.length) fail(F, at, 'tiers 가 비어 있습니다');
    let prev = 0;
    it.tiers.forEach((t, j) => {
      if (!isNum(t.rate)) fail(F, `${at}.tiers[${j}]`, 'rate 는 숫자여야 합니다');
      const last = j === it.tiers.length - 1;
      if (last ? t.up_to !== null : !isNum(t.up_to) || (t.up_to as number) <= prev)
        fail(F, `${at}.tiers[${j}]`, 'up_to 는 오름차순 금액이어야 하고, 마지막 구간만 null 이어야 합니다');
      if (isNum(t.up_to)) prev = t.up_to;
    });
    if (!Array.isArray(it.conditions)) fail(F, at, 'conditions 는 문자열 배열이어야 합니다');
    if (typeof it.protected !== 'boolean') fail(F, at, 'protected 는 true/false 여야 합니다');
  });
}

function checkCards(file: CardsFile) {
  const F = 'cards.json';
  if (!Array.isArray(file.items)) fail(F, 'items', '배열이어야 합니다');
  if (!/^\d{4}-\d{2}$/.test(file.month)) fail(F, 'month', 'YYYY-MM 형식이어야 합니다');
  const ids = new Set<string>();
  file.items.forEach((it, i) => {
    const at = `items[${i}]${it?.id ? ` (${it.id})` : ''}`;
    if (!isStr(it.id) || !/^[a-z0-9-]+$/.test(it.id)) fail(F, at, 'id 는 영문 소문자·숫자·하이픈만 쓸 수 있습니다');
    if (ids.has(it.id)) fail(F, at, 'id 가 중복됩니다');
    ids.add(it.id);
    for (const k of ['issuer', 'name', 'channel', 'spend_by', 'target', 'url'] as const)
      if (!isStr(it[k]) || !it[k]) fail(F, at, `${k} 가 비어 있습니다`);
    for (const k of ['cashback', 'spend_required', 'annual_fee'] as const) if (!isNum(it[k])) fail(F, at, `${k} 는 숫자(원)여야 합니다`);
    if (!isDate(it.deadline)) fail(F, at, 'deadline 은 YYYY-MM-DD 형식이어야 합니다');
    if (!Array.isArray(it.conditions)) fail(F, at, 'conditions 는 문자열 배열이어야 합니다');
    if (it.affiliate_url && !it.review_no) fail(F, at, 'affiliate_url 을 쓰려면 review_no(광고 심의필 번호)가 필요합니다');
  });
}

function checkBenefits(file: BenefitsFile) {
  const F = 'benefits.json';
  if (!Array.isArray(file.items)) fail(F, 'items', '배열이어야 합니다');
  file.items.forEach((it, i) => {
    const at = `items[${i}]${it?.id ? ` (${it.id})` : ''}`;
    if (!isStr(it.id) || !isStr(it.name)) fail(F, at, 'id · name 이 필요합니다');
    if (it.type === 'once') {
      if (!Array.isArray(it.amount_by_order) || it.amount_by_order.length !== 3 || !it.amount_by_order.every(isNum))
        fail(F, at, 'type=once 는 amount_by_order 에 [첫째, 둘째, 셋째 이상] 금액 3개가 필요합니다');
    } else if (it.type === 'monthly') {
      if (!Array.isArray(it.schedule) || !it.schedule.length) fail(F, at, 'type=monthly 는 schedule 이 필요합니다');
      for (const s of it.schedule!) if (![s.from_month, s.to_month, s.amount].every(isNum) || s.to_month < s.from_month) fail(F, at, 'schedule 구간이 올바르지 않습니다');
    } else fail(F, at, 'type 은 once | monthly 중 하나여야 합니다');
  });
}

/** 제휴 추천 블록이 나올 수 있는 자리 */
export const AFFILIATE_PLACEMENTS = ['event', 'parking', 'cards', 'calc', 'guide'];

function checkOffers(items: Offer[]) {
  const F = 'affiliates.json';
  if (!Array.isArray(items)) fail(F, 'items', '배열이어야 합니다');
  items.forEach((it, i) => {
    const at = `items[${i}]${it?.id ? ` (${it.id})` : ''}`;
    for (const k of ['id', 'title', 'desc', 'url', 'advertiser'] as const) if (!isStr(it[k]) || !it[k]) fail(F, at, `${k} 가 비어 있습니다`);
    if (!Array.isArray(it.placements) || !it.placements.length) fail(F, at, 'placements 가 비어 있습니다');
    for (const pl of it.placements) if (!AFFILIATE_PLACEMENTS.includes(pl)) fail(F, at, `placements 에 쓸 수 없는 값입니다: ${pl} (${AFFILIATE_PLACEMENTS.join(' · ')})`);
    if (items.findIndex((x) => x?.id === it.id) !== i) fail(F, at, 'id 가 겹칩니다');
    if (!/^https:\/\//.test(it.url)) fail(F, at, 'url 은 https:// 로 시작해야 합니다');
    for (const k of ['starts', 'ends'] as const) if (it[k] != null && !/^\d{4}-\d{2}-\d{2}$/.test(String(it[k]))) fail(F, at, `${k} 는 YYYY-MM-DD 형식이어야 합니다`);
    if (it.network != null && !isStr(it.network)) fail(F, at, 'network 는 글자여야 합니다 (adpick · linkprice · direct)');
  });
}

export const PARKING = parkingRaw as unknown as ParkingFile;
export const CARDS = cardsRaw as unknown as CardsFile;
export const BENEFITS = benefitsRaw as unknown as BenefitsFile;
export const OFFERS = ((offersRaw as unknown as { items: Offer[] }).items ?? []) as Offer[];

checkParking(PARKING);
checkCards(CARDS);
checkBenefits(BENEFITS);
checkOffers(OFFERS);

/** 샘플 데이터인 동안은 페이지에 안내를 띄우고 검색 색인에서 뺀다 */
export const PARKING_IS_SAMPLE = PARKING.is_sample === true;
export const CARDS_IS_SAMPLE = CARDS.is_sample === true;
export const BENEFITS_IS_SAMPLE = BENEFITS.is_sample === true;

/* ------------------------------------------------------------------ *
 * 가공
 * ------------------------------------------------------------------ */

export const SECTOR_LABEL: Record<ParkingItem['sector'], string> = {
  bank: '1금융권',
  savings: '저축은행',
  securities: '증권사',
};

export interface ParkingRanked extends ParkingItem {
  /** 해당 금액을 맡겼을 때 실효 금리 (연 %) */
  effective: number;
  /** 하루 세후 이자 (원) */
  perDay: number;
  /** 30일 세후 이자 (원) */
  perMonth: number;
}

/** 금액별 순위 — 제휴 여부와 무관하게 실효 금리순으로만 정렬한다 */
export function rankParking(amount: number): ParkingRanked[] {
  return PARKING.items
    .map((it) => ({
      ...it,
      effective: effectiveRate(amount, it.tiers),
      perDay: parkingInterest(amount, it.tiers, 1).net,
      perMonth: parkingInterest(amount, it.tiers, 30).net,
    }))
    .sort((a, b) => b.effective - a.effective || b.max_rate - a.max_rate || a.id.localeCompare(b.id));
}

/** 금액별 랜딩 페이지 — /parking/amount/<slug>/ */
export const PARKING_AMOUNTS = [
  { slug: '100', amount: 1000000 },
  { slug: '500', amount: 5000000 },
  { slug: '1000', amount: 10000000 },
  { slug: '3000', amount: 30000000 },
  { slug: '5000', amount: 50000000 },
  { slug: '10000', amount: 100000000 },
] as const;

/** 진행 중인 카드 이벤트 — 캐시백 큰 순 */
export function activeCards(today: string): CardItem[] {
  return CARDS.items.filter((c) => c.deadline >= today).sort((a, b) => b.cashback - a.cashback || a.deadline.localeCompare(b.deadline));
}

/** 노출 위치·태그에 맞는 제휴 안내 */
export function pickOffers(placement: string, tags: string[] = [], limit = 2): Offer[] {
  const today = BUILD_DATE;
  const pool = OFFERS.filter((o) => o.active !== false && o.placements.includes(placement) && (!o.starts || o.starts <= today) && (!o.ends || o.ends >= today));
  const score = (o: Offer) => (o.match_tags?.length ? (o.match_tags.some((t) => tags.includes(t)) ? 2 : 0) : 1);
  return pool
    .map((o) => ({ o, s: score(o) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, limit)
    .map((x) => x.o);
}
