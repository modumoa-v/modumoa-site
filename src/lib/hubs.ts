import { missingInfo } from './participation.mjs';
import { ACTIVE_ITEMS, BUILD_DATE, addDaysISO, hasAnswer, rewardValue, type EventItem } from './events';

/** 검색 유입용 모아보기(허브) 페이지 정의 — /events/<slug>/ */
export interface Hub {
  slug: string;
  /** 칩·브레드크럼에 쓰는 짧은 이름 */
  label: string;
  /** H1 */
  heading: string;
  /** <title> 용 (건수·날짜는 페이지에서 붙인다) */
  keyword: string;
  /** 소개 문장 */
  intro: string;
  filter: (it: EventItem) => boolean;
  /** 전체를 이어서 볼 홈 주소의 조건 (예: 'rw=gift') — 홈의 필터 이름은 src/pages/index.astro 의 URL_KEY */
  home: string;
  /** 기본은 마감 임박순 */
  sort?: (a: EventItem, b: EventItem) => number;
  faq: { q: string; a: string }[];
}

const has = (tag: string) => (it: EventItem) => it.tags.includes(tag);

function endOfWeek(today: string): string {
  const [y, m, d] = today.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return addDaysISO(today, (7 - dow) % 7);
}
const WEEK_END = endOfWeek(BUILD_DATE);

const COMMON_FAQ = {
  q: '마감일이 바뀔 수도 있나요?',
  a: '주최사 사정에 따라 조기 마감되거나 연장될 수 있습니다. 응모 전에 원문 공지의 최신 일정을 확인해 주세요.',
};

export const HUBS: Hub[] = [
  {
    slug: 'today',
    home: 'f=today',
    label: '오늘 마감',
    heading: '오늘 마감 이벤트',
    keyword: '오늘 마감 이벤트',
    intro: '오늘 자정 전에 끝나는 이벤트만 모았습니다. 로그인 없이 끝나는 것부터 먼저 처리하세요.',
    filter: (it) => it.deadline === BUILD_DATE,
    faq: [
      { q: '오늘 마감 이벤트는 몇 시까지 참여할 수 있나요?', a: '대부분 당일 23:59까지지만, 정오나 18시에 닫는 이벤트도 있습니다. 상세 페이지의 원문 공지에서 마감 시각을 확인하세요.' },
      COMMON_FAQ,
    ],
  },
  {
    slug: 'this-week',
    home: 'sort=deadline',
    label: '이번 주 마감',
    heading: '이번 주 마감 이벤트',
    keyword: '이번 주 마감 이벤트',
    intro: '오늘부터 이번 주 일요일까지 마감되는 이벤트를 마감 임박순으로 정리했습니다.',
    filter: (it) => it.deadline >= BUILD_DATE && it.deadline <= WEEK_END,
    faq: [COMMON_FAQ],
  },
  {
    slug: 'no-login',
    home: 'lv=무로그인',
    label: '무로그인',
    heading: '무로그인 이벤트 모음',
    keyword: '무로그인 이벤트',
    intro: '로그인 없이 웹퀴즈·설문·투표만으로 참여할 수 있는 이벤트입니다. 당첨 안내를 위해 연락처를 따로 묻는 경우가 있으니 원문 조건을 확인하세요.',
    filter: has('무로그인'),
    faq: [
      { q: '무로그인 이벤트는 정말 로그인이 필요 없나요?', a: '주최사 사이트 로그인이나 SNS·구글·네이버 계정 없이 바로 응모할 수 있는 웹퀴즈·모아폼·단순 투표만 모았습니다. 인스타그램·유튜브·네이버·구글폼이 필요한 이벤트는 난이도 간단·보통·복잡으로 분류합니다.' },
      COMMON_FAQ,
    ],
  },
  {
    slug: '10sec',
    home: 'lv=간단',
    // 주소(/events/10sec/)는 이미 알려진 것이라 그대로 두고 이름과 기준만 바꿨다
    label: '간단 참여',
    heading: '한 가지만 하면 되는 이벤트',
    keyword: '간단 참여 이벤트',
    intro: '댓글만, 설문만, 퀴즈만처럼 할 일이 한 가지뿐인 이벤트입니다. 무엇을 해야 하는지는 카드에 적어 두었습니다.',
    filter: (it) => it.tags.includes('간단'),
    faq: [
      { q: '어떤 기준으로 골랐나요?', a: '로그인한 뒤 댓글·설문·퀴즈·투표·구독 가운데 한 가지만 하면 되는 이벤트입니다. 로그인도 필요 없는 것은 무로그인 모음에 있습니다. 캡처 첨부, 서술형, 8문항 이상, 회원가입이나 본인인증이 필요하다고 확인된 것은 뺐습니다. 걸리는 시간은 사람과 문제에 따라 다르며, 원문에 추가 조건이 있을 수 있으니 응모 전에 확인해 주세요.' },
      COMMON_FAQ,
    ],
  },
  {
    slug: 'quiz',
    home: 'f=answer',
    label: '퀴즈 정답',
    heading: '퀴즈 이벤트 정답 모음',
    keyword: '퀴즈 이벤트 정답',
    intro: '진행 중인 퀴즈 이벤트와 확인된 정답을 함께 정리했습니다. 정답이 확인된 이벤트가 위에 옵니다.',
    filter: (it) => it.tags.includes('퀴즈') || hasAnswer(it),
    sort: (a, b) => Number(hasAnswer(b)) - Number(hasAnswer(a)) || a.deadline.localeCompare(b.deadline) || b.id - a.id,
    faq: [
      { q: '퀴즈 정답은 어떻게 확인하나요?', a: '주최사가 공개한 문제와 안내 자료를 바탕으로 정리합니다. 문제가 바뀌거나 회차가 달라질 수 있으니 응모 전에 원문 문제와 대조해 주세요.' },
      { q: '정답이 표시되지 않는 퀴즈는 왜 그런가요?', a: '아직 정답을 확인하지 못했거나, 주관식·의견형이라 정해진 답이 없는 경우입니다.' },
      COMMON_FAQ,
    ],
  },
  {
    slug: 'survey',
    home: 'q=설문',
    label: '설문조사',
    heading: '설문조사 이벤트 모음',
    keyword: '설문조사 이벤트',
    intro: '만족도 조사·인식 조사에 응답하면 기프티콘이나 상품권을 추첨하는 이벤트입니다.',
    filter: has('설문'),
    faq: [
      { q: '설문 이벤트는 응답만 하면 당첨되나요?', a: '대부분 응답자 가운데 추첨합니다. 당첨 인원이 많은 이벤트일수록 확률이 높으니 경품 안내의 인원수를 확인하세요.' },
      COMMON_FAQ,
    ],
  },
  {
    slug: 'high-reward',
    home: 'rw=high',
    label: '고보상',
    heading: '고보상 이벤트 모음',
    keyword: '고보상 이벤트',
    intro: '경품 표기 금액이 5만 원 이상인 이벤트를 금액이 큰 순서로 정리했습니다.',
    filter: has('고보상'),
    sort: (a, b) => rewardValue(b.reward) - rewardValue(a.reward) || a.deadline.localeCompare(b.deadline),
    faq: [
      { q: '경품이 5만 원을 넘으면 세금을 내나요?', a: '5만 원을 초과하는 경품은 제세공과금(22%)이 발생할 수 있습니다. 누가 부담하는지는 주최사 공지에 따릅니다.' },
      COMMON_FAQ,
    ],
  },
  {
    slug: 'naverpay',
    home: 'rw=npay',
    label: '네이버페이',
    heading: '네이버페이 포인트 이벤트',
    keyword: '네이버페이 이벤트',
    intro: '네이버페이 포인트를 경품으로 주는 이벤트입니다.',
    filter: has('네이버페이'),
    faq: [COMMON_FAQ],
  },
  {
    slug: 'gifticon',
    home: 'rw=gift',
    label: '기프티콘',
    heading: '기프티콘 이벤트 모음',
    keyword: '기프티콘 이벤트',
    intro: '커피·편의점·치킨 기프티콘을 주는 이벤트입니다.',
    filter: has('기프티콘'),
    faq: [COMMON_FAQ],
  },
  {
    slug: 'instagram',
    home: 'pf=insta',
    label: '인스타그램',
    heading: '인스타그램 이벤트 모음',
    keyword: '인스타그램 이벤트',
    intro: '인스타그램 팔로우·좋아요·댓글로 참여하는 이벤트입니다.',
    filter: has('인스타'),
    faq: [
      { q: '비공개 계정으로도 참여할 수 있나요?', a: '대부분의 주최사가 당첨자 확인을 위해 공개 계정을 요구합니다. 응모 기간과 발표일까지는 공개로 두는 편이 안전합니다.' },
      COMMON_FAQ,
    ],
  },
  {
    slug: 'youtube',
    home: 'pf=youtube',
    label: '유튜브',
    heading: '유튜브 댓글 이벤트 모음',
    keyword: '유튜브 이벤트',
    intro: '유튜브 구독·댓글로 참여하는 이벤트입니다.',
    filter: has('유튜브'),
    faq: [COMMON_FAQ],
  },
  {
    slug: 'contest',
    home: 'q=공모',
    label: '공모전',
    heading: '진행 중인 공모전',
    keyword: '공모전',
    intro: '공공기관·기업이 연 공모전을 마감 임박순으로 정리했습니다.',
    filter: (it) => it.category === '공모전' || it.tags.includes('공모'),
    faq: [COMMON_FAQ],
  },
  {
    slug: 'vote',
    home: 'q=투표',
    label: '투표',
    heading: '투표 이벤트 모음',
    keyword: '투표 이벤트',
    intro: '온라인 투표에 참여하면 경품을 추첨하는 이벤트입니다.',
    filter: (it) => it.category === '투표' || it.tags.includes('투표'),
    faq: [COMMON_FAQ],
  },
];

/** 마감 임박순 — 같은 날 안에서는 경품·참여 방법이 불명확한 것을 뒤로 */
const defaultSort = (a: EventItem, b: EventItem) => a.deadline.localeCompare(b.deadline) || missingInfo(a) - missingInfo(b) || b.id - a.id;

export function hubItems(hub: Hub): EventItem[] {
  return ACTIVE_ITEMS.filter(hub.filter).sort(hub.sort ?? defaultSort);
}

/** 칩·목록에 보여 줄 건수. 퀴즈 정답 모아보기는 정답이 확인된 건수만 센다 */
export const HUB_COUNTS: Record<string, number> = Object.fromEntries(
  HUBS.map((h) => [h.slug, h.slug === 'quiz' ? hubItems(h).filter(hasAnswer).length : hubItems(h).length]),
);
export const hubBySlug = (slug: string) => HUBS.find((h) => h.slug === slug);
export const hubHref = (slug: string) => `/events/${slug}/`;

/** 태그 → 허브 (상세 페이지의 태그 칩을 내부 링크로 바꾼다) */
export const TAG_TO_HUB: Record<string, string> = {
  무로그인: 'no-login',
  고보상: 'high-reward',
  퀴즈: 'quiz',
  설문: 'survey',
  네이버페이: 'naverpay',
  기프티콘: 'gifticon',
  인스타: 'instagram',
  유튜브: 'youtube',
  공모: 'contest',
  투표: 'vote',
};

/** 이벤트 하나의 대표 허브 (브레드크럼 · 「다음 이벤트」 기준) */
const PRIMARY_ORDER = ['quiz', '10sec', 'survey', 'contest', 'vote', 'naverpay', 'no-login', 'instagram', 'youtube', 'gifticon'];
export function primaryHub(item: EventItem): Hub | undefined {
  for (const slug of PRIMARY_ORDER) {
    const hub = hubBySlug(slug);
    if (hub && hub.filter(item)) return hub;
  }
  return undefined;
}

/** 같은 허브에서 이 이벤트 다음 차례(마감 임박순, 끝이면 처음으로) */
export function nextInHub(item: EventItem, hub: Hub | undefined, count = 1): EventItem[] {
  const list = (hub ? hubItems(hub) : [...ACTIVE_ITEMS].sort(defaultSort)).filter((it) => it.id !== item.id);
  if (!list.length) return [];
  const after = list.findIndex((it) => defaultSort(it, item) > 0);
  const start = after === -1 ? 0 : after;
  const out: EventItem[] = [];
  for (let i = 0; i < Math.min(count, list.length); i++) out.push(list[(start + i) % list.length]);
  return out;
}
