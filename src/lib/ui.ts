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
