import raw from '../data/events.json';
import fixes from '../data/event-fixes.json';
import { CARD, LIST, RECOMMEND } from './ui';
import { askCount, burdenOf, LEVELS, levelLabel, answerOf, bansAutomation, hasSubstance, isEasy, methodOf, missingInfo, steps, tagsOf } from './participation.mjs';
import { prizesOf } from './prize';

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
  /** 선택: 원문에 적힌 대상·횟수 제한. 응모 순서·유의 사항은 구글에 연 상세에만 보인다 (dealGuideOf · DATA.md) */
  detail?: { limits?: string[]; steps?: string[]; cautions?: string[]; checked?: string };
  /** 선택: 같은 이벤트가 두 번 들어왔을 때 남길 쪽의 id. 목록에서는 빠지고 상세 주소는 그대로 열린다 (event-fixes.json) */
  same?: number;
  /** 선택: 80자를 넘어 reward 가 잘린 경품의 전체 글자. 있으면 화면은 이것을 쓴다 */
  reward_override?: string;
}

interface EventsFile {
  updated_at: string;
  /** 모으는 동안 걸러낸 건수 (선택) */
  excluded?: number;
  total: number;
  items: EventItem[];
}

const data = raw as unknown as EventsFile;

/** scripts/stamp-added.mjs 가 빌드 전에 만드는 「오늘 신규」 id 목록 (파일이 없어도 빌드는 된다) */
const generated = Object.values(import.meta.glob('../data/added.generated.json', { eager: true, import: 'default' }))[0] as { date?: string; ids?: number[]; was?: Record<string, string> } | undefined;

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
/** 죽은 링크·중복·조건이 맞지 않아 싣지 않은 건수. 자료에 없으면 0 이고, 화면에도 나오지 않는다 */
export const EXCLUDED = Number.isInteger(data.excluded) && data.excluded! > 0 ? data.excluded! : 0;

/** 원본보다 앞서는 바로잡은 값 (번호별) */
const FIXES = fixes as unknown as Record<string, Partial<EventItem>>;

/**
 * 원본 전체 항목 (최근 마감 참고분 포함).
 * 발표일 칸에 날짜가 아닌 글자("개별 안내" 등)가 오면 비워 둔다 — 발표 D-day·달력 계산이 깨지지 않게.
 * 더는 쓰지 않는 태그(10초컷)를 버리고 난이도를 다시 정한다(participation.mjs 의 tagsOf) — 원본은 이 저장소 밖에서 만들어져 다시 들어올 수 있다.
 */
export const ALL_ITEMS: EventItem[] = (Array.isArray(data.items) ? data.items : []).map((it) => ({ ...it, reward: it.reward_override || it.reward, ...FIXES[it.id] })).map((it) => ({
  ...it,
  announce: /^\d{4}-\d{2}-\d{2}$/.test(it.announce || '') ? it.announce : '',
  tags: tagsOf(it),
}));

/** YYYY-MM-DD 에 n일 더하기 */
export function addDaysISO(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** 마감 후에도 상세 페이지를 유지하는 기간(일). 데일리 글·외부 링크가 하루 만에 깨지지 않게 한다 */
export const CLOSED_KEEP_DAYS = 30;
/** 마감 후 검색 색인을 유지하는 기간(일). 0 = 마감 다음 날부터 noindex (응모할 수 없는 화면이 검색에 나오지 않게). astro.config.mjs 의 값과 같아야 한다 */
export const CLOSED_INDEX_DAYS = 0;

/** 진행 중(마감일이 빌드 날짜와 같거나 이후)인 항목만. 두 번 들어온 것은 하나만 */
export const ACTIVE_ITEMS: EventItem[] = ALL_ITEMS.filter((it) => it.deadline >= BUILD_DATE && !it.same).sort(
  (a, b) => a.deadline.localeCompare(b.deadline) || b.id - a.id
);

/** 상세 페이지를 만드는 항목: 진행 중 + 최근 마감분 */
export const PAGE_ITEMS: EventItem[] = ALL_ITEMS.filter((it) => it.deadline >= addDaysISO(BUILD_DATE, -CLOSED_KEEP_DAYS));

/**
 * 마감 날에 적힌 시간(「12/31 오후 2시 마감」)이 있으면 그 시각. 하루의 끝(23:59·24시)이거나 적힌 것이 없으면 ''.
 * 화면은 이 시각이 지나면 마감한 것으로 본다 (BaseLayout.astro 의 endTimes)
 */
export function closeTime(it: EventItem): string {
  const texts = [it.hint, ...Object.values(it.detail ?? {}).flat()].filter((x): x is string => typeof x === 'string');
  for (const m of texts.join('\n').matchAll(/(\d{1,2})(?:\/|월\s*)(\d{1,2})일?\s*(오전|오후|낮|밤|저녁)?\s*(\d{1,2})(?::(\d{2})|시(?:\s*(\d{1,2})분)?)\s*마감/g)) {
    if (`${m[1]!.padStart(2, '0')}-${m[2]!.padStart(2, '0')}` !== it.deadline.slice(5)) continue;
    let h = Number(m[4]);
    if (m[3] && m[3] !== '오전' && h < 12) h += 12;
    if (m[3] === '오전' && h === 12) h = 0;
    const at = `${String(h).padStart(2, '0')}:${(m[5] ?? m[6] ?? '0').padStart(2, '0')}`;
    if (at < '23:59') return at;
  }
  return '';
}
/** 곧 마감하는 것 가운데 시간이 적힌 것: [번호, 끝나는 때] */
export const CLOSE_TIMES: [number, string][] = ACTIVE_ITEMS.filter((it) => it.deadline <= addDaysISO(BUILD_DATE, 3) && closeTime(it)).map((it) => [it.id, `${it.deadline}T${closeTime(it)}:00+09:00`]);

export const isClosed = (it: EventItem): boolean => it.deadline < BUILD_DATE;
export const isIndexable = (it: EventItem): boolean => it.deadline >= addDaysISO(BUILD_DATE, -CLOSED_INDEX_DAYS);
/** 구글에 올리는 상세. 짧은 상세를 한꺼번에 열었다가 사이트 전체의 노출이 줄어(2026-12-24~) 쉬운 것과 내용이 있는 것만 남긴다 */
export const isForGoogle = (it: EventItem): boolean => isIndexable(it) && hasSubstance(it);

/** hint 를 「참여 방법」과 「정답」으로 분리 */
export function parseHint(item: EventItem): { method: string; answer: string } {
  // 「1② 11년」은 문제 번호와 보기 번호가 붙어 읽히지 않으므로 「1번 ② 11년」으로 띄운다
  return { method: methodOf(item.hint), answer: answerOf(item.hint).replace(/(^|\/ ?)(\d{1,2}) ?(?=[①-⑳])/g, '$1$2번 ') };
}
/** 문제가 여럿인 정답(「1번 … / 2번 …」)은 문제마다 한 줄로 나눈다. 그 밖에는 한 줄 그대로 */
export function answerLines(answer: string): string[] {
  const lines = answer.split(/ ?\/ ?/);
  return lines.length > 1 && lines.every((s) => /^\d{1,2}번 /.test(s)) ? lines : [answer];
}
export const hasAnswer = (it: EventItem): boolean => answerOf(it.hint) !== '';
/** 퀴즈 이벤트 (정답을 아직 모르는 것도) */
export const isQuiz = (it: EventItem): boolean => it.tags.includes('퀴즈') || hasAnswer(it);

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

/** 마감일이 따로 없고 물량이 떨어지면 끝나는 선착순 이벤트. 자료에는 마감이 2099-12-31 로 들어온다 (화면에서 다시 셈하는 곳: BaseLayout.astro · scripts/cards.ts · pages/my.astro) */
export const isOpenEnded = (iso: string): boolean => iso >= '2090';

/** D-day 라벨 */
export function ddayLabel(deadline: string, today: string = BUILD_DATE): string {
  if (isOpenEnded(deadline)) return '선착순';
  const diff = daysBetween(today, deadline);
  if (diff < 0) return '마감';
  if (diff === 0) return 'D-DAY';
  if (diff === 1) return 'D-1';
  return `D-${diff}`;
}

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

/** YYYY-MM-DD → "12.24 (목)" */
export function formatDateShort(iso: string): string {
  if (isOpenEnded(iso)) return '소진 시';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso || '';
  const [y, m, d] = iso.split('-').map(Number);
  const wd = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${String(m).padStart(2, '0')}.${String(d).padStart(2, '0')} (${wd})`;
}

/** YYYY-MM-DD → "2026년 12월 24일 (목)" */
export function formatDateLong(iso: string): string {
  if (isOpenEnded(iso)) return '소진 시까지';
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
  '간단',
  '쉬움',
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
export const CARD_PLATFORM_TAGS = ['인스타', '유튜브', '네이버블로그', '네이버폼', '구글폼', '카카오', '모두의광장', '국민생각함', '카페', '이메일'];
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
/** 목록 줄에 적는 할 일 — 칸(난이도 옆 79px)에 들어가는 만큼 적고, 남으면 「등」을 붙인다. 글자 폭은 15px 기준 어림 */
export function shortSteps(it: EventItem): string {
  const list = (stepText(it) || it.category).split('·');
  const width = (s: string) => [...s].reduce((w, c) => w + (c === '·' || c === ' ' ? 5 : 12.5), 0);
  for (let n = list.length; n > 1; n -= 1) {
    const s = list.slice(0, n).join('·') + (n < list.length ? ' 등' : '');
    if (width(s) <= 79) return s;
  }
  return list.length > 1 ? `${list[0]} 등` : list[0];
}

/** 참여하는 곳 — 태그 이름과, 참여 방법 문구에 이미 적혀 있는지 볼 말 */
const PLACES: [tag: string, label: string, written: RegExp][] = [
  ['인스타', '인스타그램', /인스타/],
  ['유튜브', '유튜브', /유튜브/],
  ['네이버블로그', '네이버 블로그', /블로그/],
  ['네이버폼', '네이버폼', /네이버폼/],
  ['구글폼', '구글폼', /구글폼/],
  ['모두의광장', '모두의 광장', /모두의 ?광장/],
  ['국민생각함', '국민생각함', /국민생각함/],
  ['카페', '네이버 카페', /카페/],
  ['카카오', '카카오톡 채널', /카카오/],
];
/** 상세 화면: 참여 방법 문구에 빠져 있는 할 일과 참여하는 곳 (예: 캡처 첨부 · 네이버폼). 문구에 있는 것은 되풀이하지 않는다 */
export function extraNeeds(it: EventItem): string[] {
  const method = methodOf(it.hint);
  return [
    // 카카오 채널 추가·이웃 추가가 곧 구독이다
    ...steps(it).filter((s) => !method.includes(s.split(' ')[0]) && !(s === '구독' && /채널 ?추가|이웃 ?추가|친구 ?추가/.test(method))),
    ...PLACES.filter(([tag, , written]) => it.tags.includes(tag) && !written.test(method)).map(([, label]) => label),
  ];
}
/** 상세 화면의 「참여 제한」: 원문에 적힌 대상·횟수. 없으면 빈 글자이고 줄도 나오지 않는다 */
export function limitsOf(it: EventItem): string {
  const limits = it.detail?.limits;
  return Array.isArray(limits) ? limits.map((s) => String(s).trim()).filter(Boolean).join(', ') : '';
}
/** AI 용 목록의 「제한」: 마감 시각은 따로 적으므로 되풀이하지 않고, 뽑는 방식(「추첨」)도 뺀다 */
export const rulesOf = (it: EventItem): string[] => listOf(it.detail?.limits).filter((s) => !/\d.*마감$|추첨$/.test(s));
const listOf = (v: unknown): string[] => (Array.isArray(v) ? v.map((s) => String(s).trim()).filter(Boolean) : []);
/**
 * 유의 사항에는 모르고 하면 참여가 무효가 되거나 경품을 못 받는 것만 남긴다.
 * 발표·연락 안내, 어디나 있는 동의 문구, 「조건」 줄에 이미 적힌 것(나이·횟수·선착순·비공개 계정)은 뺀다
 */
const SAID_IN_LIMITS = [/만 ?\d+세/, /1인 ?(1회|\S*1권)|중복/, /선착순/, /비공개/, /교환 불가/, /[34]종|각각 참여/, /모두/];
const realCaution = (s: string, limits: string): boolean => {
  if (/참여 전 승인|승인 ?대기|폰 ?대기/.test(s)) return false; // 모으는 쪽의 메모. 참여자에게는 「승인을 받아야 한다」로 읽힌다
  if (/확률|선택 사항|변동될 수|참가자 책임|힌트는|게재됩니다|사칭|DM으로 개인정보/.test(s)) return false;
  if (/동의|개인정보 항목/.test(s) && /필수|거부|반드시/.test(s)) return false;
  if (/당첨자|수령자|발표|결과는|당첨 안내|개별/.test(s) && !/취소|제외|유지|부담|미제출|미회신/.test(s)) return false;
  return !SAID_IN_LIMITS.some((re) => re.test(s) && re.test(limits));
};
/** 원문을 읽고 채운 응모 순서·유의 사항. 진행 중이고, 구글에 연 상세이거나 로그인 없이 참여하는 것에만 보인다 */
export function dealGuideOf(it: EventItem): { steps: string[]; cautions: string[]; checked: string } | null {
  if (isClosed(it) || !(isForGoogle(it) || it.tags.includes('무로그인'))) return null;
  const steps = listOf(it.detail?.steps);
  if (steps.length < 2) return null;
  const limits = limitsOf(it);
  return { steps, cautions: listOf(it.detail?.cautions).filter((s) => realCaution(s, limits)), checked: String(it.detail?.checked ?? '') };
}
/** 공식 출처를 부르는 말 */
export const sourceName = (url: string): string =>
  /instagram\.com/.test(url) ? '인스타그램 게시글' : /youtu/.test(url) ? '유튜브' : /naver\.me|form\.naver/.test(url) ? '네이버폼' : /forms\.gle|docs\.google/.test(url) ? '구글폼' : /blog\.naver/.test(url) ? '네이버 블로그' : '이벤트 페이지';
/** 목록의 「조건」 스티커: 회원·학번·사는 곳·구매·계좌·회사 이메일처럼 갖춘 사람만 되는 것. 무엇인지는 상세의 참여 제한에 적혀 있으므로, 거기 적힌 것에만 붙인다 (2026-12-30 사용자 결정) */
export const hasCondition = (it: EventItem): boolean =>
  /이용자 대상|소상공인|사업자|재학생|대학원생|교직원|구성원|방문객|미참여자|주민|전용|회원|계좌|구매자|주문 고객|소속|[가-힣](시민|군민|구민|도민)|보유|신규 가입|거주(?!자 제외)|학번|학생|관내|\d+\s*~\s*\d+세|(?<!\d일 )한정|(기존|신규) 고객|신규 발급|이상 (결제|구매|기부)|매장 방문|(회사|직장) ?(이메일|메일)/.test(limitsOf(it));
/** 추천과 BEST 에서 빼는 것: 조건이 있는 것과, 제목에 정해진 대상이 드러난 것 */
export const forSomeOnly = (it: EventItem): boolean => hasCondition(it) || /재학생|시민과의|고객 ?만족도/.test(it.title);
/** 상세 화면: 이 이벤트에만 해당하는 주의할 점. 모든 이벤트에 같은 말은 넣지 않는다 */
export function dealNotes(it: EventItem): string[] {
  const t = it.tags;
  return [
    ...(!t.includes('로그인필요') && !t.includes('무로그인') ? ['로그인이 필요한지는 원문 공지에서 확인하세요.'] : []),
    ...(t.includes('고보상') || (['공모전', '좌담회·실물'].includes(it.category) && rewardValue(it.reward) >= 50000) ? ['5만 원을 넘는 경품은 제세공과금(22%)이 발생할 수 있습니다. 누가 부담하는지는 주최사 공지에 따릅니다.'] : []),
  ];
}

/**
 * 비슷한 이벤트 — 받는 것(경품 종류)과 하는 곳(플랫폼)이 같은 것을 먼저, 그다음 분야와 난이도가 같은 것.
 * 오늘 끝나는 것은 조금 뒤로 둔다 — 밤에 검색으로 들어온 사람에게도 참여할 시간이 남은 것을 보여 준다.
 * 점수가 같으면 추천순(쉽고 마감이 가까운 것)이다. 경품·방법이 불명확하거나 복잡한 것은 뒤로 보내고, 한 주최사는 한 번만 넣는다.
 */
export function similarItems(item: EventItem, limit = 4): EventItem[] {
  const rewards = rewardKeys(item).filter((k) => k !== 'high');
  const places = [...platformKeys(item), ...platformGroupKeys(item)];
  const quiz = item.tags.includes('퀴즈');
  const score = (it: EventItem) =>
    (rewardKeys(it).some((k) => rewards.includes(k)) ? 3 : 0) +
    ([...platformKeys(it), ...platformGroupKeys(it)].some((k) => places.includes(k)) ? 2 : 0) +
    (quiz && hasAnswer(it) ? 2 : 0) +
    (it.category === item.category ? 1 : 0) +
    (LEVELS.some((l) => it.tags.includes(l) && item.tags.includes(l)) ? 1 : 0) -
    (missingInfo(it) || bansAutomation(it) || (it.tags.includes('복잡') && !item.tags.includes('복잡')) ? 5 : 0) -
    (it.deadline === BUILD_DATE ? 2 : 0);
  const ranked = ACTIVE_ITEMS.filter((it) => it.id !== item.id)
    .map((it) => ({ it, n: score(it) }))
    .sort((a, b) => b.n - a.n || SORTERS.best(a.it, b.it));
  const orgs = new Set<string>();
  const out: EventItem[] = [];
  for (const { it } of ranked) {
    if (it.org && orgs.has(it.org)) continue;
    orgs.add(it.org);
    out.push(it);
    if (out.length === limit) break;
  }
  return out;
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

/** 처음 수집한 날짜. 어제도 있었는데 added 만 오늘로 바뀐 것은 어제 날짜(was) → added 필드 → 빌드 때 git 기록으로 뽑은 목록 순으로 찾고, 모르면 '' */
const GENERATED_IDS = new Set(generated?.ids ?? []);
export function addedDate(it: EventItem): string {
  const was = generated?.was?.[it.id];
  if (was !== undefined) return was;
  if (it.added && /^\d{4}-\d{2}-\d{2}$/.test(it.added)) return it.added;
  return generated?.date && GENERATED_IDS.has(it.id) ? generated.date : '';
}
/** 오늘 목록에 들어온 것 — PC 목록의 「NEW」 */
export const isNewToday = (it: EventItem): boolean => addedDate(it) === BUILD_DATE;
/** 오늘 들어온 것 가운데 쉬운 것(SNS·가입·공모 빼고). PC 첫 세 쪽에 나눠 섞는다 (pages/index.astro 의 mixRows) */
export const isEasyNew = (it: EventItem): boolean => isNewToday(it) && burdenOf(it) === 0 && !forSomeOnly(it);
/**
 * 가장 최근 정리 글의 날짜. 파일 이름으로 안다. 아홉 개는 그날 첫 글(아침)이 올라올 때 한 번만 바뀌고, 오후 글이 올라와도 그대로다 (2026-12-30 사용자 결정)
 */
const lastPost = Object.keys(import.meta.glob('../content/daily/*-event-roundup*.md'))
  .map((path) => path.match(/(\d{4}-\d{2}-\d{2})-event-roundup(?:-\d+)?\.md$/)?.[1])
  .filter((d) => d !== undefined)
  .sort()
  .at(-1);
/** 지금 아홉 개의 이름표 (예: 2026-12-30-1). 「오늘의 정리」의 아홉 개가 하루에 한 번 이것과 함께 바뀐다 (lib/nine.ts) */
export const WAVE = lastPost ? `${lastPost}-1` : BUILD_DATE;

/** 난이도 4단계 (이벤트마다 하나) */
export { LEVELS, levelLabel };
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

/** 카드에 심는 분류 표시 — "lv:간단 pf:insta pf:youtube pf:form rw:gift cat:설문·퀴즈" (홈 필터가 읽는다) */
export function facetTokens(it: EventItem): string {
  return [
    // 「무로그인」은 고르는 칩이 없지만 상세의 태그와 옛 모아보기 주소에서 넘어온 것이 쓴다
    ...[...LEVELS, '무로그인'].filter((l) => it.tags.includes(l)).map((l) => `lv:${l}`),
    ...platformKeys(it).map((k) => `pf:${k}`),
    ...platformGroupKeys(it).map((k) => `pf:${k}`),
    ...rewardKeys(it).map((k) => `rw:${k}`),
    ...prizesOf(it).map((k) => `pz:${k}`),
    `cat:${it.category.replace(/\s+/g, '')}`,
    ...(isQuiz(it) ? ['st:quiz'] : []),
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
 *   2) 난이도 간단 → 쉬움 → 보통 → 복잡
 *   3) 할 일의 수가 적은 것 (댓글만 → 팔로우·댓글 → …)
 *   4) 참여 창구 (네이버폼 → 구글폼 → 유튜브 → 인스타 → 공식홈 → 그 밖)
 */
export function easeRank(it: EventItem): number {
  const level = LEVELS.findIndex((l) => it.tags.includes(l));
  // 할 일을 모르면 같은 난이도의 맨 뒤
  const count = Math.min(steps(it).length || 9, 9);
  return missingInfo(it) * 1000 + (level === -1 ? LEVELS.length : level) * 100 + count * 10 + RECOMMEND.channels.indexOf(channelOf(it));
}
/** 이름만 보고 바로 아는 경품 */
const KNOWN_REWARD =
  /네이버 ?페이|N ?pay|커피|아메리카노|라떼|스타벅스|투썸|메가|컴포즈|이디야|빽다방|상품권|올리브영|신세계|배민|배달의민족|치킨|피자|버거|맘스터치|파리바게|[배베]스킨|편의점|\bCU\b|GS25|온누리|기프티콘|쿠폰|갤럭시|에어팟|버즈|워치|맥북|아이패드|다이슨|닌텐도/i;
/** 그 지역에서만 쓰는 상품권·화폐 (「진안고원 행복상품권」 · 「남해사랑상품권」). 서울사랑상품권은 쓰는 사람이 많아 뺀다. 추천에 올리지 않고, 추천순에서도 이름을 아는 경품으로 치지 않는다 */
export const isLocalVoucher = (it: EventItem): boolean => /((?<!서울)사랑|행복|고향|지역)\s?(모바일\s?)?상품권|지역\s?화폐|동백전|여민전|탐나는\s?전/.test(it.reward);
/** 경품 문구에 적힌 가장 큰 당첨 인원. 「전원」은 아주 많은 것으로 본다 */
export const winnersOf = (it: EventItem): number =>
  /전원/.test(it.reward) ? 9999 : Math.max(0, ...[...it.reward.matchAll(/(\d[\d,]*)\s*명/g)].map((m) => Number(m[1].replace(/,/g, ''))));
/**
 * 당첨 인원을 번거로움으로 깎은 것 (응모자 수는 어디에도 없어 확률은 알 수 없다). 투표와 정답을 아는 퀴즈, 5문항까지로 적힌 설문은 그대로,
 * 몇 문항인지 모르거나 더 긴 설문은 절반으로 친다.
 */
export function easyWinners(it: EventItem): number {
  const asked = Number(it.hint.match(/(\d+)\s*(?:개\s*)?문항/)?.[1] ?? 0);
  const quick = steps(it).includes('설문') ? asked > 0 && asked <= 5 : true;
  return quick ? winnersOf(it) : Math.round(winnersOf(it) / 2);
}
/**
 * BEST 도장 점수 — 0 이면 후보가 아니다. 클수록 앞.
 * 「간단」만 후보다: 로그인이 없거나 네이버·구글 폼이라 새로 가입할 것이 없고, 서술형·8문항 이상이 아닌 것 (participation.mjs 의 levelOf).
 * 여기에 누구나 쓰는 경품을 20명 이상에게 주고 두 주 안에 마감되는 것. 100명이던 때는 후보가 3건뿐이라 다 완료하면 도장이 사라졌다 (2026-12-29 사용자 결정).
 * 점수는 easyWinners.
 */
export function topScore(it: EventItem): number {
  const ok =
    it.tags.includes('간단') && !missingInfo(it) && !bansAutomation(it) && !forSomeOnly(it) && daysBetween(BUILD_DATE, it.deadline) <= 14 &&
    KNOWN_REWARD.test(it.reward) && !isLocalVoucher(it) && winnersOf(it) >= 20;
  return ok ? easyWinners(it) : 0;
}
/** 해외 프로그램 이용권. 응모는 쉬워도 쓸 사람이 적어 추천과 추천순 목록에서 맨 뒤로 보낸다 (2026-12-31 사용자 결정) */
export const foreignKey = (it: EventItem) => Number(/라이선스|\d년 키/.test(it.reward) && !/[가-힣]/.test(it.org));
/**
 * 「추천순」의 순서 — 작을수록 앞. BEST 도장 후보가 맨 앞에, 점수가 높은 것부터 온다(음수). 그다음은 백의 자리가 묶음이고, 묶음 안에서는 점수가 높을수록 앞이다.
 *   0 간단 D-5 이내 → 1 간단 D-10 이내 → 2 쉬움 D-5 이내 → 3 쉬움 D-10 이내 → 4 더 남은 간단·쉬움 → 5~10 버거운 순서(participation.mjs 의 burdenOf) → 12~18 정보가 빠졌거나 정해진 사람만 → 20 복잡하거나 AI·자동화를 금지한 것 → 21 해외 프로그램 이용권
 * 쉬움이라도 인스타 팔로우나 새로 가입해야 하는 것은 burdenOf 를 따라 뒤로 간다. 폼·퀴즈를 다 한 사람에게 인스타가 먼저 뜨던 것을 고쳤다 (2026-12-29).
 * 간단 D-5 가 첫 화면(12~16개)을 못 채우는 날에는 다음 묶음이 저절로 이어서 채운다. 경품·방법이 빠진 것과 정해진 사람만 참여하는 것은 0~6 에 넣지 않는다.
 * 점수: 마감 D-2 이내 2 / 당첨 300명 이상 3 · 100명 이상 2 · 30명 이상 1 / 이름을 아는 경품 2 / 빠진 정보마다 -3
 * (2026-12-23 방문 기록에서 많이 눌린 것의 공통점). 날짜는 빌드한 날 기준이다.
 */
export function bestRank(it: EventItem): number {
  const top = topScore(it);
  if (top) return -top;
  const has = (t: string) => it.tags.includes(t);
  const left = daysBetween(BUILD_DATE, it.deadline);
  const n = winnersOf(it);
  const missing = missingInfo(it);
  const score = (left <= 2 ? 2 : 0) + (n >= 300 ? 3 : n >= 100 ? 2 : n >= 30 ? 1 : 0) + (KNOWN_REWARD.test(it.reward) && !isLocalVoucher(it) ? 2 : 0) - missing * 3;
  const easy = has('간단') ? 0 : has('쉬움') ? 2 : -1;
  const burden = burdenOf(it);
  const group =
    foreignKey(it) ? 21
    : has('복잡') || bansAutomation(it) ? 20
    : missing || forSomeOnly(it) ? 12 + burden
    : burden > 0 ? 4 + burden
    : left > 10 ? 4 : easy + (left <= 5 ? 0 : 1);
  return group * 100 + (30 - score);
}

export type SortKey = (typeof LIST.sorts)[number]['key'];
/**
 * 목록 정렬 함수. 홈 스크립트(src/pages/index.astro)가 카드의 data-deadline · data-best · data-ease · data-bonus · data-id 로
 * 같은 순서를 낸다 — 여기를 바꾸면 그쪽의 SORTERS 도 같이 바꾼다.
 */
export const SORTERS: Record<SortKey, (a: EventItem, b: EventItem) => number> = {
  // bestRank(점수 높은 것) → 마감 가까운 것 → 정보가 다 있는 것 → 새로 올라온 것
  best: (a, b) => bestRank(a) - bestRank(b) || a.deadline.localeCompare(b.deadline) || missingInfo(a) - missingInfo(b) || b.id - a.id,
  // 마감 날짜 → 같은 날 안에서 easeRank(정보가 빠진 것은 뒤로 → 난이도 → 할 일 수 → 참여 창구) → 가산점 큰 것 → 새로 올라온 것
  deadline: (a, b) => a.deadline.localeCompare(b.deadline) || easeRank(a) - easeRank(b) || bonusScore(b) - bonusScore(a) || b.id - a.id,
};
/** 홈 목록에 쓰는 순서 — 기본 정렬(LIST.defaultSort)로 늘어놓은 진행 중 이벤트. ACTIVE_ITEMS(마감일 → id)와는 같은 날 안의 순서가 다르다 */
export const HOME_ITEMS: EventItem[] = [...ACTIVE_ITEMS].sort(SORTERS[LIST.defaultSort]);
/**
 * PC 첫 화면의 순서 — 쉬운 것(답 있는 퀴즈·무로그인·간단 응모·설문·폼)을 간단·쉬움이 먼저, 버거운 정도가 낮은 것부터, 그 안에서는 많이 뽑는 순으로(보통인 것은 물어보는 수가 적은 것부터). 인원을 모르는 것은 뒤로 (2026-12-29 사용자 결정).
 * 이것이 끝난 뒤는 HOME_ITEMS 와 같다. 폰·태블릿은 쓰지 않는다
 */
const EASY_WIN = ACTIVE_ITEMS.filter((it) => burdenOf(it) <= 1 && !missingInfo(it) && !bansAutomation(it) && !forSomeOnly(it) && !isLocalVoucher(it))
  .sort((a, b) => Number(isEasy(b)) - Number(isEasy(a)) || burdenOf(a) - burdenOf(b) || (isEasy(a) ? 0 : askCount(a) - askCount(b)) || winnersOf(b) - winnersOf(a) || a.deadline.localeCompare(b.deadline) || b.id - a.id);
const WIN_AT = new Map(EASY_WIN.map((it, i) => [it.id, i + 1]));
/** 위 순서의 번호 (1부터). 들지 않으면 0 */
export const winRank = (it: EventItem): number => WIN_AT.get(it.id) ?? 0;
/** 첫 화면 HTML 에 담는 것: 앞부분 + PC 첫 세 쪽에 쓸 것(EXTRA). 나머지는 partials/deals-rest 가 이어 준다 */
const EASY_NEW = HOME_ITEMS.filter(isEasyNew).slice(0, 9);
const LEAD = HOME_ITEMS.slice(0, LIST.firstPaint);
export const EXTRA_ITEMS = HOME_ITEMS.filter((it) => !LEAD.includes(it) && ((winRank(it) > 0 && winRank(it) <= 45) || EASY_NEW.includes(it)));
export const FIRST_ITEMS = [...LEAD, ...EXTRA_ITEMS];

const countBy = (opts: FacetOption[], keys: (it: EventItem) => string[]) =>
  Object.fromEntries(opts.map((o) => [o.key, ACTIVE_ITEMS.filter((it) => keys(it).includes(o.key)).length])) as Record<string, number>;

export const STATS = {
  newToday: ACTIVE_ITEMS.filter(isNewToday).length,
  levels: Object.fromEntries(LEVELS.map((l) => [l, ACTIVE_ITEMS.filter((it) => it.tags.includes(l)).length])) as Record<string, number>,
  platforms: countBy(PLATFORMS, platformKeys),
  platformGroups: countBy(PLATFORM_GROUPS, platformGroupKeys),
  rewards: countBy(REWARDS, rewardKeys),
  total: ACTIVE_ITEMS.length,
  highReward: ACTIVE_ITEMS.filter((it) => it.tags.includes('고보상')).length,
  today: ACTIVE_ITEMS.filter((it) => it.deadline === BUILD_DATE).length,
  quiz: ACTIVE_ITEMS.filter((it) => it.tags.includes('퀴즈')).length,
  answers: ACTIVE_ITEMS.filter(hasAnswer).length,
  /** 가장 큰 id — 「지난 방문 이후 새 이벤트」 계산용 */
  maxId: ACTIVE_ITEMS.reduce((m, it) => Math.max(m, it.id), 0),
};
