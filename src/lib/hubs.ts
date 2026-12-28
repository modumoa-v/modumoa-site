import { ACTIVE_ITEMS, BUILD_DATE, addDaysISO, isQuiz, type EventItem } from './events';

/**
 * 태그를 누르면 가는 곳 — 그 조건이 골라진 첫 화면. 필터 이름은 src/pages/index.astro 의 URL_KEY.
 * 예전의 모아보기 화면(/events/<이름>/)은 없앴고, 옛 주소는 public/_redirects 가 같은 조건의 첫 화면으로 넘긴다.
 */
export interface Topic {
  label: string;
  /** 첫 화면 주소의 조건 */
  home: string;
  filter: (it: EventItem) => boolean;
}
const has = (tag: string) => (it: EventItem) => it.tags.includes(tag);
const topic = (label: string, home: string, tag = label): Topic => ({ label, home, filter: has(tag) });

/** 태그 → 첫 화면의 조건. 상세 화면에는 앞에 있는 것부터 적는다 */
export const TOPICS: Record<string, Topic> = {
  기프티콘: topic('기프티콘', 'rw=gift'),
  네이버페이: topic('네이버페이', 'rw=npay'),
  상품권: topic('상품권', 'rw=voucher'),
  고보상: topic('고보상', 'rw=high'),
  간단: topic('간단 참여', 'lv=간단', '간단'),
  무로그인: topic('무로그인', 'lv=무로그인'),
  퀴즈: { label: '퀴즈', home: 'f=quiz', filter: isQuiz },
  설문: topic('설문조사', 'q=설문', '설문'),
  투표: { label: '투표', home: 'q=투표', filter: (it) => it.category === '투표' || it.tags.includes('투표') },
  공모: { label: '공모전', home: 'cat=공모전', filter: (it) => it.category === '공모전' || it.tags.includes('공모') },
  인스타: topic('인스타그램', 'pf=insta', '인스타'),
  유튜브: topic('유튜브', 'pf=youtube'),
};
export const topicHref = (t: Topic): string => `/?${t.home}#filters`;
export const topicCount = (t: Topic): number => ACTIVE_ITEMS.filter(t.filter).length;

/** 상세 화면에 적는 태그 — 눌러서 갈 곳이 있고 참여 방법 문구에 없는 것만 셋까지 */
export const topicTags = (it: EventItem, method: string): string[] => {
  const text = method.replace(/\s/g, '');
  return Object.keys(TOPICS).filter((t) => it.tags.includes(t) && !text.includes(t)).slice(0, 3);
};

/** 이벤트 하나를 대표하는 조건 (경로 줄과 「비슷한 이벤트」의 전체 보기) */
const PRIMARY_ORDER = ['퀴즈', '간단', '설문', '공모', '투표', '네이버페이', '무로그인', '인스타', '유튜브', '기프티콘'];
export const primaryTopic = (it: EventItem): Topic | undefined => PRIMARY_ORDER.map((t) => TOPICS[t]).find((t) => t.filter(it));

/** 이번 주 일요일까지 마감되는 건수 */
const [y, m, d] = BUILD_DATE.split('-').map(Number);
const WEEK_END = addDaysISO(BUILD_DATE, (7 - new Date(Date.UTC(y, m - 1, d)).getUTCDay()) % 7);
export const WEEK_COUNT = ACTIVE_ITEMS.filter((it) => it.deadline >= BUILD_DATE && it.deadline <= WEEK_END).length;
