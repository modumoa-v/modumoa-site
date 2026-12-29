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
  /** 첫 화면 HTML 에 담는 카드 수 (PC 가 쓰는 개수. PC 는 앞의 widePageSize 개, 태블릿은 pageSize 개만 보인다). 나머지는 /partials/deals-rest/ 에서 불러온다 */
  firstPaint: 30,
  /** PC(1024px 부터)에서 한 번에 보이는 개수. 「더 보기」도 이만큼씩 잇는다. 10줄씩 화살표로 넘기던 때(12/26~29)는 처음 온 사람이 참여하러 간 비율이 35%에서 11%로 떨어졌다 */
  widePageSize: 30,
  /** 태블릿에서 한 번에 보이는 개수. 「더 보기」도 이만큼씩 잇는다 */
  pageSize: 20,
  /** 휴대폰에서 한 번에 보이는 개수 (고르는 단추가 없다) */
  phonePageSize: 24,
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
   * best      추천순 — 쉽고 마감이 가깝고 받을 만한 것부터. 자세한 순서는 src/lib/events.ts 의 bestRank
   * deadline  마감 임박순 — 마감 날짜가 가까운 것부터, 같은 날 안에서는 정보가 빠진 것을 뒤로, 쉬운 것(난이도 → 할 일 수) 먼저
   */
  sorts: [
    { key: 'best', label: '추천순' },
    { key: 'deadline', label: '마감 임박순' },
  ],
  /** 방문자가 고르기 전의 기본 정렬 — 첫 화면 HTML 도 이 순서로 만든다 */
  defaultSort: 'best' as 'best' | 'deadline',
} as const;

/**
 * 정렬에 쓰는 기준값 (순서를 정하는 함수는 src/lib/events.ts 의 bestRank · easeRank).
 */
export const RECOMMEND = {
  /**
   * 같은 날 마감·같은 난이도 안에서 먼저 보여 줄 참여 창구 순서. 난이도가 창구보다 먼저다.
   * nform = 네이버폼 · gform = 구글폼(그 밖의 응모 폼 포함) · youtube = 유튜브 · insta = 인스타
   * site = 공식홈(SNS·폼 표시 없음) · other = 네이버블로그·카카오.
   * 순서를 바꾸려면 이 배열만 고친다 (분류 기준은 src/lib/events.ts 의 channelOf).
   */
  channels: ['nform', 'gform', 'youtube', 'insta', 'site', 'other'] as const,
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
