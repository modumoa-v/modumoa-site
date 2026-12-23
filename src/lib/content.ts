import { getCollection, type CollectionEntry } from 'astro:content';

export type DailyPost = CollectionEntry<'daily'>;
export type GuidePost = CollectionEntry<'guides'>;

/**
 * 그날의 대표 글(「○월 ○일 이벤트 정리」)인지.
 * kind: roundup 이거나, 파일명이 -event-roundup(1차) · -event-roundup-2(2차) 로 끝나면 대표 글로 본다.
 */
const ROUNDUP_RE = /-event-roundup(?:-(\d+))?$/;
export const isRoundup = (post: DailyPost): boolean => post.data.kind === 'roundup' || ROUNDUP_RE.test(post.id);
/** 그날 몇 번째 정리인지 (1차·2차…). frontmatter 의 round → 파일명 끝 숫자 → 1 순으로 찾는다. 정리 글이 아니면 0 */
export const roundOf = (post: DailyPost): number => (isRoundup(post) ? (post.data.round ?? Number(ROUNDUP_RE.exec(post.id)?.[1] ?? 1)) : 0);

/** 같은 날짜 안에서의 순서: 이벤트 정리(늦은 차수 먼저) → 오늘 마감 → 퀴즈 정답 → 그 외 */
const KIND_ORDER = ['closing-today', 'quiz-answers', 'app-quiz', 'weekly', 'note'];
const rank = (post: DailyPost): number => (isRoundup(post) ? -1 : KIND_ORDER.indexOf(post.data.kind));

/** 데일리 글 — 최신순, 같은 날은 대표 글 먼저 (draft 제외) */
export async function dailyPosts(): Promise<DailyPost[]> {
  const all = await getCollection('daily', (e) => !e.data.draft);
  return all.sort((a, b) => b.data.date.localeCompare(a.data.date) || rank(a) - rank(b) || roundOf(b) - roundOf(a) || a.id.localeCompare(b.id));
}

/** 가이드 — 최근 수정순 (draft 제외) */
export async function guidePosts(): Promise<GuidePost[]> {
  const all = await getCollection('guides', (e) => !e.data.draft);
  return all.sort((a, b) => (b.data.updated ?? b.data.published).localeCompare(a.data.updated ?? a.data.published));
}

/** 가이드 목록의 묶음 순서 */
export const GUIDE_CATEGORIES = ['이벤트 참여', '당첨된 뒤', '지원금·환급', '돈 관리'] as const;
/** 가이드 — 읽는 순서 (묶음 → order). 목록 화면의 번호표가 이 순서다 */
export async function guidesInOrder(): Promise<GuidePost[]> {
  const at = (g: GuidePost) => GUIDE_CATEGORIES.indexOf(g.data.category);
  return (await guidePosts()).sort((a, b) => at(a) - at(b) || a.data.order - b.data.order || a.id.localeCompare(b.id));
}

const KIND_LABEL: Record<DailyPost['data']['kind'], string> = {
  roundup: '이벤트 정리',
  'closing-today': '오늘 마감',
  'quiz-answers': '퀴즈 정답',
  'app-quiz': '앱테크 퀴즈',
  weekly: '주간 정리',
  note: '소식',
};
export const dailyLabel = (post: DailyPost): string => (isRoundup(post) ? `${KIND_LABEL.roundup} ${roundOf(post)}차` : KIND_LABEL[post.data.kind]);

/**
 * 종류 표시(「이벤트 정리 2차」「오늘 마감」) 바로 옆에 놓는 제목.
 * 제목 안에 같은 말이 또 들어 있으면 그 부분을 뺀다. 날짜를 따로 보여 주는 자리에서는 dropDate 로 앞의 「○월 ○일」도 뺀다.
 * 글 화면의 큰 제목과 검색·공유용 제목은 원래 제목을 그대로 쓴다.
 */
export function dailyListTitle(post: DailyPost, opts: { dropDate?: boolean } = {}): string {
  const full = post.data.title;
  let t = full;
  const label = dailyLabel(post);
  const at = t.indexOf(label);
  if (at >= 0) t = (t.slice(0, at) + ' ' + t.slice(at + label.length).replace(/^\s*[—–\-:·|]\s*/, '')).replace(/\s+/g, ' ').trim();
  if (opts.dropDate) t = t.replace(/^\d+월 \d+일\s*/, '');
  return t.length >= 4 ? t : full;
}

export interface ApptechSlot {
  name: string;
  question?: string;
  /** 비어 있으면 아직 정답이 올라오지 않은 자리 */
  answer: string;
  note?: string;
  /** 이 자리가 적힌 글 */
  postId: string;
}
/**
 * 가장 최근 날짜의 앱테크·오늘의 퀴즈 자리(frontmatter 의 apptech)를 모은다 — /quiz/ 용.
 * 같은 날 여러 글에 같은 이름이 있으면 정답이 채워진 쪽을 쓴다. 자리가 하나도 없으면 null.
 */
export function latestApptech(posts: DailyPost[]): { date: string; slots: ApptechSlot[] } | null {
  const date = posts.find((p) => p.data.apptech.length > 0)?.data.date;
  if (!date) return null;
  const byName = new Map<string, ApptechSlot>();
  for (const p of posts.filter((x) => x.data.date === date)) {
    for (const q of p.data.apptech) {
      const prev = byName.get(q.name);
      if (!prev || (!prev.answer.trim() && q.answer.trim())) byName.set(q.name, { ...q, postId: p.id });
    }
  }
  return { date, slots: [...byName.values()] };
}

/** 앱 하나의 정답을 날짜별로 (최신 날짜부터) — /quiz/<앱>/ 용. 같은 날 같은 이름은 정답이 있는 것 하나만 남긴다 */
export function apptechDays(posts: DailyPost[], key: string, max = 7): { date: string; slots: ApptechSlot[] }[] {
  const dates = [...new Set(posts.map((p) => p.data.date))].sort().reverse();
  const out: { date: string; slots: ApptechSlot[] }[] = [];
  for (const date of dates) {
    const day = latestApptech(posts.filter((p) => p.data.date === date));
    const slots = day ? (groupApptech(day.slots).apps.find((a) => a.key === key)?.slots ?? []) : [];
    if (slots.length) out.push({ date, slots });
    if (out.length >= max) break;
  }
  return out;
}

/**
 * /quiz/ 에서 항상 칸을 보여 주는 앱. apptech 의 name 에 match 가 들어 있으면 그 앱 칸에 들어가고,
 * 어디에도 안 맞는 줄은 「그 밖의 퀴즈」로 간다. 정답이 없는 앱은 「아직 올라오지 않았습니다」로 표시된다.
 */
/** main 은 사람들이 가장 많이 찾는 퀴즈 이름 — 그날 그 정답이 실제로 있을 때만 화면 제목에 쓴다 (없는 날은 「토스 퀴즈」처럼 넓게 적는다) */
export const APPTECH_APPS: { key: string; label: string; hint: string; main: string; match: RegExp }[] = [
  { key: 'toss', label: '토스', hint: '행운퀴즈', main: '토스 행운퀴즈', match: /토스|toss/i },
  { key: 'cashwalk', label: '캐시워크', hint: '돈버는퀴즈', main: '캐시워크 돈버는퀴즈', match: /캐시워크|cashwalk/i },
  { key: 'shinhan', label: '신한 쏠', hint: '쏠퀴즈', main: '신한 쏠퀴즈', match: /신한|쏠(?:퀴즈|야구|페이|뱅크)|\bSOL/i },
  { key: 'kb', label: 'KB', hint: 'KB Pay 오늘의 퀴즈 · 스타퀴즈', main: 'KB Pay 오늘의 퀴즈', match: /KB(?!S)|국민은행|국민카드/i },
];
/** 앱테크 자리를 앱별로 나눈다 (정답이 채워진 줄만). rest 는 어느 앱에도 안 맞는 줄 */
export function groupApptech(slots: ApptechSlot[]): { apps: { key: string; label: string; hint: string; slots: ApptechSlot[] }[]; rest: ApptechSlot[] } {
  const answered = slots.filter((q) => q.answer.trim());
  const appOf = (q: ApptechSlot) => APPTECH_APPS.find((a) => a.match.test(q.name))?.key;
  return {
    apps: APPTECH_APPS.map(({ key, label, hint }) => ({ key, label, hint, slots: answered.filter((q) => appOf(q) === key) })),
    rest: answered.filter((q) => !appOf(q)),
  };
}

/** 최근 글만 전용 공유 이미지를 만든다 (글이 매일 쌓여도 빌드 시간이 늘지 않게) */
const OG_DAYS = 45;
export function hasOwnOg(post: DailyPost): boolean {
  const cutoff = new Date(Date.now() + 9 * 3600_000 - OG_DAYS * 86400_000).toISOString().slice(0, 10);
  return post.data.date >= cutoff;
}
export const dailyOgPath = (post: DailyPost): string => (hasOwnOg(post) ? `/og/daily/${post.id}.png` : '/og/page/daily.png');
