export const SITE = {
  name: '모두모아',
  tagline: '오늘 마감 혜택·이벤트·금융 정보를 한 곳에',
  description:
    '매일 갱신되는 공공기관·기업 혜택 이벤트를 모아 정리했습니다. 무로그인·10초컷, 오늘·이번주 마감, 고보상순 필터와 검색으로 지금 참여할 수 있는 것만 빠르게 확인하세요.',
  locale: 'ko_KR',
  // 도메인 연결 전 임시 문의 주소 (개인 연락처 아님)
  contactEmail: 'contact@example.com',
} as const;

export const TABS = [
  { href: '/', key: 'deals', label: '일일 혜택·이벤트', short: '혜택·이벤트', ready: true },
  { href: '/parking/', key: 'parking', label: '파킹통장·금리', short: '파킹통장', ready: false },
  { href: '/cards/', key: 'cards', label: '카드 캐시백', short: '카드 캐시백', ready: false },
] as const;

export type TabKey = (typeof TABS)[number]['key'];
