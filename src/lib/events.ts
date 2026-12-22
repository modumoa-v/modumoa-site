import raw from '../data/events.json';
import { CARD, LIST, RECOMMEND } from './ui';
import { RETIRED_TAGS, answerOf, isEasy, methodOf, missingInfo, steps } from './participation.mjs';

export interface EventItem {
  id: number;
  org: string;
  title: string;
  category: string;
  reward: string;
  won_amount: number;
  deadline: string;
  announce: string;
  url: string;
  tags: string[];
  hint: string;
  /** 선택: 처음 수집한 날짜 (YYYY-MM-DD). 있으면 「오늘 신규」 판별에 먼저 쓴다 */
  added?: string;
}

interface EventsFile {
  updated_at: string;
  total: number;
  items: EventItem[];
}

const data = raw as unknown as EventsFile;

/** scripts/stamp-added.mjs 가 빌드 전에 만드는 「오늘 신규」 id 목록 (파일이 없어도 빌드는 된다) */
const generated = Object.values(import.meta.glob('../data/added.generated.json', { eager: true, import: 'default' }))[0] as { date?: string; ids?: number[] } | undefined;

/** 한국 시간(Asia/Seoul) 기준 YYYY-MM-DD */
export function kstDateString(d: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** 빌드 시점의 한국 날짜 (정적 생성 기준) */
export const BUILD_DATE = kstDateString();

/** 데이터 갱신 시각 (ISO) */
export const UPDATED_AT = data.updated_at;

/**
 * 원본 전체 항목 (최근 마감 참고분 포함).
 * 발표일 칸에 날짜가 아닌 글자("개별 안내" 등)가 오면 비워 둔다 — 발표 D-day·달력 계산이 깨지지 않게.
 * 더는 쓰지 않는 태그(10초컷)는 여기서 버린다 — 원본은 이 저장소 밖에서 만들어져 다시 들어올 수 있다.
 */
export const ALL_ITEMS: EventItem[] = (Array.isArray(data.items) ? data.items : []).map((it) => ({
  ...it,
  announce: /^\d{4}-\d{2}-\d{2}$/.test(it.announce || '') ? it.announce : '',
  tags: it.tags.filter((t) => !RETIRED_TAGS.includes(t)),
}));

/** YYYY-MM-DD 에 n일 더하기 */
export function addDaysISO(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** 마감 후에도 상세 페이지를 유지하는 기간(일). 데일리 글·외부 링크가 하루 만에 깨지지 않게 한다 */
export const CLOSED_KEEP_DAYS = 30;
/** 마감 후 검색 색인을 유지하는 기간(일). astro.config.mjs 의 값과 같아야 한다 */
export const CLOSED_INDEX_DAYS = 7;

/** 진행 중(마감일이 빌드 날짜와 같거나 이후)인 항목만 */
export const ACTIVE_ITEMS: EventItem[] = ALL_ITEMS.filter((it) => it.deadline >= BUILD_DATE).sort(
  (a, b) => a.deadline.localeCompare(b.deadline) || b.id - a.id
);

/** 상세 페이지를 만드는 항목: 진행 중 + 최근 마감분 */
export const PAGE_ITEMS: EventItem[] = ALL_ITEMS.filter((it) => it.deadline >= addDaysISO(BUILD_DATE, -CLOSED_KEEP_DAYS));

export const isClosed = (it: EventItem): boolean => it.deadline < BUILD_DATE;
export const isIndexable = (it: EventItem): boolean => it.deadline >= addDaysISO(BUILD_DATE, -CLOSED_INDEX_DAYS);

/** hint 를 「참여 방법」과 「정답」으로 분리 */
export function parseHint(item: EventItem): { method: string; answer: string } {
  return { method: methodOf(item.hint), answer: answerOf(item.hint) };
}
export const hasAnswer = (it: EventItem): boolean => answerOf(it.hint) !== '';

/** 보상 유형 (OG 이미지 템플릿 · 제휴 카드 매칭용) */
export type RewardType = 'naverpay' | 'gifticon' | 'giftcard' | 'cash' | 'goods' | 'etc';
export function rewardType(item: EventItem): RewardType {
  const t = item.tags;
  if (t.includes('네이버페이')) return 'naverpay';
  if (t.includes('기프티콘')) return 'gifticon';
  if (t.includes('상품권')) return 'giftcard';
  if (t.includes('현금')) return 'cash';
  if (t.includes('실물')) return 'goods';
  return 'etc';
}

/** 경품 텍스트에서 가장 큰 원화 금액을 어림 (정렬용) */
export function rewardValue(reward: string): number {
  if (!reward) return 0;
  const vals: number[] = [];
  for (const m of reward.matchAll(/(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(만|천)?\s*원/g)) {
    const num = Number(m[1].replace(/,/g, ''));
    const unit = m[2];
    vals.push(Math.round(num * (unit === '만' ? 10000 : unit === '천' ? 1000 : 1)));
  }
  for (const m of reward.matchAll(/(\d+(?:\.\d+)?)\s*만(?!\s*원)/g)) {
    vals.push(Math.round(Number(m[1]) * 10000));
  }
  for (const m of reward.matchAll(/(\d+(?:\.\d+)?)\s*천(?!\s*원)/g)) {
    vals.push(Math.round(Number(m[1]) * 1000));
  }
  return vals.length ? Math.max(...vals) : 0;
}

/** YYYY-MM-DD → 날짜 차이(일) */
export function daysBetween(fromISO: string, toISO: string): number {
  const [fy, fm, fd] = fromISO.split('-').map(Number);
  const [ty, tm, td] = toISO.split('-').map(Number);
  const a = Date.UTC(fy, fm - 1, fd);
  const b = Date.UTC(ty, tm - 1, td);
  return Math.round((b - a) / 86400000);
}

/** D-day 라벨 */
export function ddayLabel(deadline: string, today: string = BUILD_DATE): string {
  const diff = daysBetween(today, deadline);
  if (diff < 0) return '마감';
  if (diff === 0) return 'D-DAY';
  if (diff === 1) return 'D-1';
  return `D-${diff}`;
}

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

/** YYYY-MM-DD → "12.24 (목)" */
export function formatDateShort(iso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso || '';
  const [y, m, d] = iso.split('-').map(Number);
  const wd = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${String(m).padStart(2, '0')}.${String(d).padStart(2, '0')} (${wd})`;
}

/** YYYY-MM-DD → "2026년 12월 24일 (목)" */
export function formatDateLong(iso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso || '';
  const [y, m, d] = iso.split('-').map(Number);
  const wd = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${y}년 ${m}월 ${d}일 (${wd})`;
}

/** 카테고리 정렬 순서 */
export const CATEGORY_ORDER = ['SNS이벤트', '설문·퀴즈', '공모전', '투표', '출첵·적립', '이벤트', '기타'];

export function categoryCounts(items: EventItem[]): { name: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const it of items) counts.set(it.category, (counts.get(it.category) ?? 0) + 1);
  return [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => {
      const ia = CATEGORY_ORDER.indexOf(a.name);
      const ib = CATEGORY_ORDER.indexOf(b.name);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib) || b.count - a.count;
    });
}

/** 카드에 표시할 핵심 뱃지 (우선순위 순) */
const BADGE_PRIORITY = [
  '무로그인',
  '간단',
  '보통',
  '복잡',
  '고보상',
  '네이버페이',
  '상품권',
  '기프티콘',
  '현금',
  '실물',
  '로그인필요',
  '인스타',
  '유튜브',
  '네이버블로그',
  '네이버폼',
  '구글폼',
  '모두의광장',
  '국민생각함',
  '카페',
  '이메일',
  '설문',
  '퀴즈',
  '투표',
  '공모',
  '출석',
  '댓글',
  '팔로우',
  '좋아요',
  '구독',
  '이웃추가',
  '캡처',
  '폼제출',
];

export function badgeTags(tags: string[], limit = 4): string[] {
  const out: string[] = [];
  for (const t of BADGE_PRIORITY) {
    if (tags.includes(t) && !out.includes(t)) out.push(t);
    if (out.length >= limit) break;
  }
  for (const t of tags) {
    if (out.length >= limit) break;
    if (!out.includes(t)) out.push(t);
  }
  return out;
}

/** 카드에서 플랫폼으로 보여 주는 태그 (앞에 있는 것 하나만) */
const CARD_PLATFORM_TAGS = ['인스타', '유튜브', '네이버블로그', '네이버폼', '구글폼', '카카오', '모두의광장', '국민생각함', '카페', '이메일'];
/**
 * 목록 카드에 보여 줄 태그 — 플랫폼 하나 + 난이도, 최대 CARD.maxTags 개. 실제로 할 일은 카드의 날짜 줄에 적는다(stepText).
 * 플랫폼 태그가 없으면 남는 자리를 우선순위가 높은 다른 태그로 채운다. 전체 태그는 상세 화면에서 보여 준다.
 */
export function cardBadges(tags: string[], limit: number = CARD.maxTags): string[] {
  const out: string[] = [];
  const platform = CARD_PLATFORM_TAGS.find((t) => tags.includes(t));
  if (platform) out.push(platform);
  const level = LEVELS.find((l) => tags.includes(l));
  if (level) out.push(level);
  for (const t of badgeTags(tags, tags.length)) {
    if (out.length >= limit) break;
    if (!out.includes(t) && t !== '로그인필요') out.push(t);
  }
  return out.slice(0, limit);
}

/** 카드에 적는 「실제로 할 일」 — 예: 「팔로우·좋아요·댓글」. 데이터에 없으면 '' */
export const stepText = (it: EventItem): string => steps(it).join('·');

export interface ConditionRow {
  label: string;
  text: string;
}

/** 상세 페이지 「참여 조건」 표 — 태그·힌트에서 사실만 조합 */
export function participationFacts(item: EventItem): ConditionRow[] {
  const rows: ConditionRow[] = [];
  const t = item.tags;
  const platLabels: Record<string, string> = {
    인스타: '인스타그램',
    유튜브: '유튜브',
    네이버블로그: '네이버 블로그',
    네이버폼: '네이버폼',
    구글폼: '구글폼',
    모두의광장: '모두의 광장',
    국민생각함: '국민생각함',
    카페: '네이버 카페',
    카카오: '카카오톡 채널',
    이메일: '이메일 접수',
  };
  const platforms = Object.keys(platLabels).filter((k) => t.includes(k)).map((k) => platLabels[k]);
  if (platforms.length) rows.push({ label: '참여 채널', text: platforms.join(' · ') });

  const actions: string[] = [];
  for (const [tag, label] of [
    ['팔로우', '팔로우'],
    ['좋아요', '좋아요'],
    ['구독', '구독'],
    ['이웃추가', '이웃추가'],
    ['댓글', '댓글'],
    ['설문', '설문 응답'],
    ['퀴즈', '퀴즈 풀이'],
    ['투표', '투표'],
    ['출석', '출석 체크'],
    ['캡처', '화면 캡처 첨부'],
    ['폼제출', '폼 제출'],
    ['이메일', '이메일 제출'],
  ] as const) {
    if (t.includes(tag)) actions.push(label);
  }
  if (actions.length) rows.push({ label: '참여 방법', text: actions.join(' · ') });

  if (t.includes('로그인필요')) {
    rows.push({ label: '로그인', text: '로그인(회원가입·본인인증 등)이 필요한 이벤트입니다.' });
  } else if (t.includes('무로그인')) {
    rows.push({ label: '로그인', text: '별도 로그인 없이 참여할 수 있는 유형입니다.' });
  } else {
    rows.push({ label: '로그인', text: '원문 공지에서 확인하세요.' });
  }

  if (t.includes('공모')) rows.push({ label: '접수 방식', text: '공모전 — 원문 공지에서 주제·규격·접수 양식을 확인하세요.' });
  rows.push({ label: '마감일', text: formatDateLong(item.deadline) });
  if (item.announce) rows.push({ label: '발표일', text: formatDateLong(item.announce) });
  if (t.includes('실물')) {
    rows.push({ label: '경품 유형', text: '실물 경품 — 당첨 후 배송을 위한 개인정보(이름·연락처·주소) 제공이 요구될 수 있습니다.' });
  }
  if (t.includes('고보상')) rows.push({ label: '보상 규모', text: '원화 환산 5만 원 이상 경품이 포함된 고보상 이벤트입니다.' });
  return rows;
}

/** 같은 카테고리의 마감 임박 이벤트 (상세 하단 추천) */
export function relatedItems(item: EventItem, limit = 3): EventItem[] {
  const same = ACTIVE_ITEMS.filter((it) => it.id !== item.id && it.category === item.category);
  same.sort((a, b) => {
    const info = missingInfo(a) - missingInfo(b);
    if (info) return info;
    const ha = a.tags.includes('고보상') ? 0 : 1;
    const hb = b.tags.includes('고보상') ? 0 : 1;
    return ha - hb || a.deadline.localeCompare(b.deadline);
  });
  return same.slice(0, limit);
}

const PAGE_INDEX = new Map(PAGE_ITEMS.map((it) => [it.id, it]));
/** 상세 페이지가 있는 항목 조회 (마감 30일 이내 포함) */
export function byId(id: number): EventItem | undefined {
  return PAGE_INDEX.get(id);
}

/** 데이터 갱신 시각 → "12.21 09:18" (KST) */
export function formatUpdatedAt(iso: string = UPDATED_AT): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return BUILD_DATE;
  const parts = new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('month')}.${get('day')} ${get('hour')}:${get('minute')}`;
}

/** "12월 21일" */
export function formatMonthDay(iso: string): string {
  const [, m, d] = iso.split('-').map(Number);
  return `${m}월 ${d}일`;
}

/** 처음 수집한 날짜. added 필드 → 빌드 때 git 기록으로 뽑은 목록 순으로 찾고, 모르면 '' */
const GENERATED_IDS = new Set(generated?.ids ?? []);
export function addedDate(it: EventItem): string {
  if (it.added && /^\d{4}-\d{2}-\d{2}$/.test(it.added)) return it.added;
  return generated?.date && GENERATED_IDS.has(it.id) ? generated.date : '';
}
export const isNewToday = (it: EventItem): boolean => addedDate(it) === BUILD_DATE;

/** 난이도 4단계 (이벤트마다 하나) */
export const LEVELS = ['무로그인', '간단', '보통', '복잡'] as const;
/**
 * 현황판 필터의 분류 기준 — 칩 구성을 바꿀 때는 여기만 고친다.
 * 이벤트 하나에 태그가 여러 개 붙을 수 있으므로(예: 인스타 + 유튜브) 한 이벤트가 여러 칩에 함께 잡힌다.
 * 진행 중인 이벤트가 0건인 칩은 화면에 나오지 않는다.
 */
export interface FacetOption {
  key: string;
  label: string;
  /** 휴대폰처럼 좁은 화면에서 줄여 보일 이름 — label 의 앞부분이어야 한다 (예: 「폼(네이버·구글)」 → 「폼」) */
  short?: string;
  /** 이 태그 중 하나라도 있으면 해당 */
  tags: string[];
  help?: string;
}
/** 참여하는 곳 */
export const PLATFORMS: FacetOption[] = [
  { key: 'insta', label: '인스타', tags: ['인스타'] },
  { key: 'youtube', label: '유튜브', tags: ['유튜브'] },
  { key: 'blog', label: '네이버블로그', tags: ['네이버블로그'] },
  { key: 'nform', label: '네이버폼', tags: ['네이버폼'] },
  { key: 'gform', label: '구글폼', tags: ['구글폼'] },
  { key: 'kakao', label: '카카오', tags: ['카카오'] },
];
/**
 * 플랫폼 묶음 — 여러 플랫폼을 한 칩으로 거른다. 플랫폼 줄(pf)의 값으로 함께 쓰이므로 key 가 PLATFORMS 와 겹치면 안 된다.
 * 필터 전용이다: 카드에 보이는 플랫폼 배지(cardBadges)와 정렬의 참여 창구 단계(channelOf)는 PLATFORMS 만 본다.
 */
const SITE_KEY = 'site';
export const PLATFORM_GROUPS: FacetOption[] = [
  { key: 'form', label: '폼(네이버·구글)', short: '폼', tags: ['네이버폼', '구글폼', '폼제출'], help: '네이버폼·구글폼 등 응모 폼을 내는 이벤트' },
  // 태그로 정하지 않는다: 위 플랫폼·폼 어디에도 들지 않는 이벤트가 여기에 든다 (platformGroupKeys 참고)
  { key: SITE_KEY, label: '공식홈', tags: [], help: 'SNS·응모 폼이 아니라 주최 기관 홈페이지나 공공 참여 누리집에서 참여하는 이벤트' },
];
/** 받는 것 */
export const REWARDS: FacetOption[] = [
  { key: 'high', label: '고보상', tags: ['고보상'], help: '경품 표기 금액 5만 원 이상' },
  { key: 'npay', label: '네이버페이', tags: ['네이버페이'] },
  { key: 'gift', label: '기프티콘', tags: ['기프티콘'] },
  { key: 'voucher', label: '상품권', tags: ['상품권'] },
  { key: 'goods', label: '실물', tags: ['실물'] },
];
/** 플랫폼 칩으로 이미 나뉘어 있어 분야 칩에서는 빼는 분야 */
export const CATEGORY_HIDDEN = ['SNS이벤트'];

const keysOf = (opts: FacetOption[], it: EventItem): string[] => opts.filter((o) => o.tags.some((t) => it.tags.includes(t))).map((o) => o.key);
export const platformKeys = (it: EventItem): string[] => keysOf(PLATFORMS, it);
export const platformGroupKeys = (it: EventItem): string[] => {
  const keys = keysOf(PLATFORM_GROUPS, it);
  // 「공식홈」 — 인스타·유튜브·블로그·카카오·폼 어디에도 들지 않으면 주최 측 누리집에서 참여하는 것으로 본다
  return keys.length || platformKeys(it).length ? keys : [SITE_KEY];
};
export const rewardKeys = (it: EventItem): string[] => keysOf(REWARDS, it);

/** 카드에 심는 분류 표시 — "lv:간단 lv:easy pf:insta pf:youtube pf:form rw:gift cat:설문·퀴즈" (홈 필터가 읽는다). lv:easy 는 할 일이 한 가지뿐인 것 */
export function facetTokens(it: EventItem): string {
  return [
    ...LEVELS.filter((l) => it.tags.includes(l)).map((l) => `lv:${l}`),
    ...(isEasy(it) ? ['lv:easy'] : []),
    ...platformKeys(it).map((k) => `pf:${k}`),
    ...platformGroupKeys(it).map((k) => `pf:${k}`),
    ...rewardKeys(it).map((k) => `rw:${k}`),
    `cat:${it.category.replace(/\s+/g, '')}`,
  ].join(' ');
}
/** 경품 문구에서 당첨 인원을 어림한다 — 「총 200명」이 있으면 그 값, 없으면 「○명」을 모두 더한다 */
export function winnerCount(reward: string): number {
  if (!reward) return 0;
  const total = reward.match(/총\s*(\d[\d,]*)\s*명/);
  if (total) return Number(total[1].replace(/,/g, ''));
  let n = 0;
  for (const m of reward.matchAll(/(\d[\d,]*)\s*명/g)) n += Number(m[1].replace(/,/g, ''));
  return n;
}

/** 가산점 — 고보상 + 당첨 인원 (가중치는 src/lib/ui.ts 의 RECOMMEND) */
export function bonusScore(it: EventItem): number {
  let score = it.tags.includes('고보상') ? RECOMMEND.highReward : 0;
  const winners = winnerCount(it.reward);
  const step = RECOMMEND.winners.find(([min]) => winners >= min);
  if (step) score += step[1];
  return score;
}
/**
 * 참여 창구 — 같은 난이도 안에서 놓는 순서 (순서는 src/lib/ui.ts 의 RECOMMEND.channels).
 *   nform: 네이버폼 · gform: 구글폼(그 밖의 응모 폼 포함) · youtube: 유튜브 · insta: 인스타
 *   site: 공식홈 — SNS·폼 표시가 없어 주최 측 누리집에서 참여하는 것 (빠른 필터 「공식홈」과 같은 기준)
 *   other: 그 밖의 플랫폼(네이버블로그·카카오)
 * 여러 가지를 함께 요구하면 그중 가장 번거로운 쪽으로 본다 (인스타 > 유튜브 > 블로그·카카오 > 폼).
 */
export function channelOf(it: EventItem): (typeof RECOMMEND.channels)[number] {
  const keys = platformKeys(it);
  if (keys.includes('insta')) return 'insta';
  if (keys.includes('youtube')) return 'youtube';
  if (keys.some((k) => k !== 'nform' && k !== 'gform')) return 'other';
  if (keys.includes('nform') && !keys.includes('gform')) return 'nform';
  if (keys.length || it.tags.includes('폼제출')) return 'gform';
  return 'site';
}
/**
 * 같은 마감일 안의 순서 — 작을수록 앞.
 *   1) 경품이나 참여 방법이 불명확한 것은 뒤로 (missingInfo)
 *   2) 난이도 무로그인 → 간단 → 보통 → 복잡 (태그가 없으면 맨 뒤)
 *   3) 할 일의 수가 적은 것 (댓글만 → 팔로우·댓글 → …)
 *   4) 참여 창구 (네이버폼 → 구글폼 → 유튜브 → 인스타 → 공식홈 → 그 밖)
 */
export function easeRank(it: EventItem): number {
  const level = LEVELS.findIndex((l) => it.tags.includes(l));
  // 할 일을 모르면 같은 난이도의 맨 뒤
  const count = Math.min(steps(it).length || 9, 9);
  return missingInfo(it) * 1000 + (level === -1 ? LEVELS.length : level) * 100 + count * 10 + RECOMMEND.channels.indexOf(channelOf(it));
}
/** 「쉬운 것부터」 점수 — 난이도 + 할 일 한 가지 + 가산점. 경품·방법이 불명확한 것은 모두 뒤로 보낸다 */
export function recommendScore(it: EventItem): number {
  let score = bonusScore(it);
  for (const l of LEVELS) if (it.tags.includes(l)) score += RECOMMEND.level[l] ?? 0;
  if (isEasy(it)) score += RECOMMEND.oneStep;
  return score - missingInfo(it) * RECOMMEND.missingInfo;
}

export type SortKey = (typeof LIST.sorts)[number]['key'];
/**
 * 목록 정렬 함수. 홈 스크립트(src/pages/index.astro)가 카드의 data-deadline · data-ease · data-bonus · data-score · data-id 로
 * 같은 순서를 낸다 — 여기를 바꾸면 그쪽의 SORTERS 도 같이 바꾼다.
 */
export const SORTERS: Record<SortKey, (a: EventItem, b: EventItem) => number> = {
  // 마감 날짜 → 같은 날 안에서 easeRank(정보가 빠진 것은 뒤로 → 난이도 → 할 일 수 → 참여 창구) → 가산점 큰 것 → 새로 올라온 것
  deadline: (a, b) => a.deadline.localeCompare(b.deadline) || easeRank(a) - easeRank(b) || bonusScore(b) - bonusScore(a) || b.id - a.id,
  // 점수 높은 것 → 마감 가까운 것 → 새로 올라온 것
  easy: (a, b) => recommendScore(b) - recommendScore(a) || a.deadline.localeCompare(b.deadline) || b.id - a.id,
};
/** 홈 목록에 쓰는 순서 — 기본 정렬(LIST.defaultSort)로 늘어놓은 진행 중 이벤트. ACTIVE_ITEMS(마감일 → id)와는 같은 날 안의 순서가 다르다 */
export const HOME_ITEMS: EventItem[] = [...ACTIVE_ITEMS].sort(SORTERS[LIST.defaultSort]);

const countBy = (opts: FacetOption[], keys: (it: EventItem) => string[]) =>
  Object.fromEntries(opts.map((o) => [o.key, ACTIVE_ITEMS.filter((it) => keys(it).includes(o.key)).length])) as Record<string, number>;

export const STATS = {
  newToday: ACTIVE_ITEMS.filter(isNewToday).length,
  levels: Object.fromEntries(LEVELS.map((l) => [l, ACTIVE_ITEMS.filter((it) => it.tags.includes(l)).length])) as Record<string, number>,
  platforms: countBy(PLATFORMS, platformKeys),
  platformGroups: countBy(PLATFORM_GROUPS, platformGroupKeys),
  rewards: countBy(REWARDS, rewardKeys),
  total: ACTIVE_ITEMS.length,
  easy: ACTIVE_ITEMS.filter(isEasy).length,
  easyToday: ACTIVE_ITEMS.filter((it) => isEasy(it) && it.deadline === BUILD_DATE).length,
  noLogin: ACTIVE_ITEMS.filter((it) => it.tags.includes('무로그인')).length,
  highReward: ACTIVE_ITEMS.filter((it) => it.tags.includes('고보상')).length,
  today: ACTIVE_ITEMS.filter((it) => it.deadline === BUILD_DATE).length,
  quiz: ACTIVE_ITEMS.filter((it) => it.tags.includes('퀴즈')).length,
  answers: ACTIVE_ITEMS.filter(hasAnswer).length,
  /** 가장 큰 id — 「지난 방문 이후 새 이벤트」 계산용 */
  maxId: ACTIVE_ITEMS.reduce((m, it) => Math.max(m, it.id), 0),
};
