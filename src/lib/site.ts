/** 사이트 상수. 식별자·연락처는 저장소에 넣지 않고 빌드 환경변수(PUBLIC_*)로만 주입한다. */
const env = import.meta.env;

export const SITE = {
  name: '모두모아',
  tagline: '오늘 마감 혜택·이벤트·금융 정보를 한 곳에',
  description:
    '매일 갱신되는 공공기관·기업 이벤트와 퀴즈 정답, 파킹통장 금리·카드 캐시백 비교, 생활 혜택 가이드를 한곳에 정리했습니다. 무로그인·10초컷, 오늘 마감, 고보상순으로 지금 참여할 것만 빠르게 확인하세요.',
  locale: 'ko_KR',
  /** 글 작성 주체 — 개인 이름을 쓰지 않는다 */
  author: '모두모아 편집팀',
  /** 문의 메일 — 사이트 공개 문의 주소(도메인 메일). PUBLIC_CONTACT_EMAIL 로 바꿀 수 있고, 비워 두면 이 기본값을 쓴다 */
  contactEmail: (env.PUBLIC_CONTACT_EMAIL as string | undefined) || 'help@modumoai.com',
} as const;

/** 외부 서비스 식별자 — 전부 선택값. 비어 있으면 관련 태그 자체가 출력되지 않는다 */
export const INTEGRATIONS = {
  adsenseClient: (env.PUBLIC_ADSENSE_CLIENT as string | undefined) || '',
  /** Google 애널리틱스 4 측정 ID (G-…) */
  gaId: (env.PUBLIC_GA_ID as string | undefined) || '',
  /** Cloudflare 웹 분석 토큰 (쿠키 없는 페이지뷰 집계) */
  cfBeaconToken: (env.PUBLIC_CF_BEACON_TOKEN as string | undefined) || '',
  /** 자체 로그 수집 주소 (sendBeacon 으로 JSON 을 받는 엔드포인트) */
  /** 자체 로그 수신 주소. 기본은 이 사이트의 Worker(/api/log). 끄려면 PUBLIC_LOG_ENDPOINT=off */
  logEndpoint: ((v) => (v === 'off' ? '' : v || '/api/log'))(env.PUBLIC_LOG_ENDPOINT as string | undefined),
  // 네이버 서치어드바이저 소유 확인값 (공개 값). 환경변수가 있으면 그 값이 우선한다
  naverVerification: (env.PUBLIC_NAVER_VERIFICATION as string | undefined) || '13f866f293f62fad845138902ee5fdf72f82394c',
  googleVerification: (env.PUBLIC_GOOGLE_VERIFICATION as string | undefined) || '',
  telegramUrl: (env.PUBLIC_TELEGRAM_URL as string | undefined) || '',
  /** 후원 링크 (☕ 개발자에게 커피 한 잔). 비우면 카드가 나오지 않는다 */
  donateUrl: (env.PUBLIC_DONATE_URL as string | undefined) || '',
  /** 기능·이벤트 요청 링크 (💬). 비우면 카드가 나오지 않는다 */
  requestUrl: (env.PUBLIC_REQUEST_URL as string | undefined) || '',
  openChatUrl: (env.PUBLIC_OPENCHAT_URL as string | undefined) || '',
} as const;

export const TABS = [
  { href: '/', key: 'deals', label: '이벤트 현황판', short: '현황판' },
  { href: '/daily/', key: 'daily', label: '오늘의 정리', short: '오늘의 정리' },
  { href: '/quiz/', key: 'quiz', label: '퀴즈 정답', short: '퀴즈' },
  { href: '/parking/', key: 'parking', label: '파킹통장', short: '파킹통장' },
  { href: '/cards/', key: 'cards', label: '카드 캐시백', short: '카드' },
  { href: '/calc/', key: 'calc', label: '계산기', short: '계산기' },
  { href: '/guides/', key: 'guides', label: '혜택 가이드', short: '가이드' },
] as const;

export type TabKey = (typeof TABS)[number]['key'];

/**
 * 휴대폰(640px 미만) 메뉴 — 탭을 네 묶음으로 줄여 로고와 같은 줄에 둔다.
 * tabs: 이 묶음을 켜진 것으로 보여 줄 화면 · sub: 그 화면들 맨 위에 놓을 묶음 안 이동 줄
 */
export const PHONE_MENU: { href: string; label: string; tabs: TabKey[]; sub?: TabKey[] }[] = [
  { href: '/', label: '이벤트', tabs: ['deals', 'daily'] },
  { href: '/quiz/', label: '퀴즈', tabs: ['quiz'] },
  { href: '/parking/', label: '금융·혜택', tabs: ['parking', 'cards', 'guides'], sub: ['parking', 'cards', 'guides'] },
  { href: '/calc/', label: '계산기', tabs: ['calc'] },
];

/** 가운데 메뉴 줄이 아니라 머리글 오른쪽(「내 기록」 왼쪽)에 단추로 두는 탭 */
export const UTILITY_TABS: TabKey[] = ['guides'];
