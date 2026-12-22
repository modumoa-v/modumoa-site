/**
 * 화면 동작 기준값 — 나중에 바꿀 가능성이 큰 숫자·기본값을 한곳에 모았다.
 *
 * 폭·사이드바 같은 "배치" 기준은 CSS 쪽(src/styles/global.css 맨 위의 @theme)에 있다.
 *   --container-site  본문 최대 폭          → 클래스 max-w-site, @site:
 *   --breakpoint-side 사이드바가 뜨는 화면 폭 → 클래스 side:
 *   --side-w          사이드바 한 칸의 폭
 *   --prose-w         긴 글 문단의 최대 폭
 */

/** 이벤트 목록(현황판) */
export const LIST = {
  /** 첫 화면 HTML 에 담는 카드 수. 나머지는 /partials/deals-rest/ 에서 불러온다 */
  firstPaint: 60,
  /** 「○개씩 보기」 선택지 (2·3·4열 어디서나 줄이 맞게 12의 배수 권장) */
  pageSizes: [24, 60, 120],
  /** 방문자가 고르기 전의 기본 개수 — pageSizes 안의 값이어야 한다 */
  defaultPageSize: 60,
  /** 방문자가 고르기 전의 기본 보기 방식 */
  defaultView: 'grid' as 'grid' | 'list',
  /**
   * 상세 필터(난이도·플랫폼·경품·분야)를 처음에 펼쳐 둘지 — 방문자가 접거나 펼치면 그 선택을 기억한다.
   * auto: 휴대폰에서는 접고 넓은 화면에서는 펼친다 · open: 항상 펼침 · closed: 항상 접음
   */
  filtersOpen: 'closed' as 'auto' | 'open' | 'closed',
  /** 인피드 광고를 몇 번째 카드 뒤에 둘지 */
  adAfter: 12,
  /** 정렬 선택지 (key 는 src/lib/events.ts 의 SORTERS 와 홈 스크립트의 정렬 함수 이름) */
  /**
   * deadline  마감 임박순 — 마감 날짜가 가까운 것부터, 같은 날 안에서는 정보가 빠진 것을 뒤로, 쉬운 것(난이도 → 할 일 수) 먼저
   * easy      간단한 것부터 — 점수(난이도·할 일 한 가지·고보상·당첨 인원)가 높은 것부터, 점수가 같으면 마감이 가까운 것 먼저
   */
  sorts: [
    { key: 'deadline', label: '마감 임박순' },
    { key: 'easy', label: '간단한 것부터' },
  ],
  /** 방문자가 고르기 전의 기본 정렬 — 첫 화면 HTML 도 이 순서로 만든다 */
  defaultSort: 'deadline' as 'deadline' | 'easy',
} as const;

/**
 * 정렬에 쓰는 점수. 이벤트 내용만으로 정해지고 날짜와 무관하다 (빌드한 날과 보는 날이 달라도 순서가 같다).
 *   「간단한 것부터」: 난이도 + 할 일 한 가지 + 고보상 + 당첨 인원 점수를 모두 더해 높은 것부터 (경품·방법이 불명확하면 맨 뒤)
 *   「마감 임박순」: 같은 날 마감끼리 정보가 다 있는 것 → 난이도(무로그인 → 간단 → 보통 → 복잡) → 할 일 수 → 참여 창구(channels 순서) → 가산점(고보상 + 당첨 인원) 순
 */
export const RECOMMEND = {
  /**
   * 같은 날 마감·같은 난이도 안에서 먼저 보여 줄 참여 창구 순서. 난이도가 창구보다 먼저다.
   * nform = 네이버폼 · gform = 구글폼(그 밖의 응모 폼 포함) · youtube = 유튜브 · insta = 인스타
   * site = 공식홈(SNS·폼 표시 없음) · other = 네이버블로그·카카오.
   * 순서를 바꾸려면 이 배열만 고친다 (분류 기준은 src/lib/events.ts 의 channelOf).
   */
  channels: ['nform', 'gform', 'youtube', 'insta', 'site', 'other'] as const,
  /** 난이도별 기본 점수 */
  level: { 무로그인: 40, 간단: 30, 보통: 12, 복잡: 0 } as Record<string, number>,
  /** 무로그인·간단 가운데 할 일이 한 가지뿐인 것의 가산점 */
  oneStep: 8,
  /** 경품·참여 방법 가운데 불명확한 것 하나마다 빼는 점수 — 다른 점수를 다 합쳐도 앞서지 못하게 크게 둔다 */
  missingInfo: 100,
  /** 「고보상」(5만 원 이상) 태그 가산점 */
  highReward: 10,
  /** 당첨 인원 가산점 — [이 인원 이상, 가산점], 큰 인원부터 적는다 */
  winners: [
    [100, 10],
    [30, 6],
    [10, 3],
  ] as [number, number][],
};

/** 이벤트 카드 */
export const CARD = {
  /** 카드 아래에 보여 줄 태그 수 (플랫폼 + 난이도). 나머지 태그는 상세 화면에서만 보인다 */
  maxTags: 2,
} as const;

/** 홈 화면 */
export const HOME = {
  /** 「오늘의 정리」에 보여 줄 글 수 */
  dailyCount: 3,
  /** 「놓치기 쉬운 생활 혜택」에 보여 줄 가이드 수 */
  guideCount: 3,
} as const;

/** 제휴 네트워크 표기 (affiliates.json 의 network 값 → 화면·로그에 쓰는 이름) */
export const AFFILIATE_NETWORKS: Record<string, string> = {
  adpick: '애드픽',
  linkprice: '링크프라이스',
  direct: '직접 제휴',
};
