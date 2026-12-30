import { groupApptech, monthDay, uniqueQuiz, type QuizSlot } from './apptech';
import { getCollection, type CollectionEntry } from 'astro:content';
import { PAGE_ITEMS } from './events';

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

/** 같은 날짜 안에서의 순서: 이벤트 정리(늦은 차수 먼저) → 큰 이벤트 하나 → 오늘 마감 → 퀴즈 정답 → 그 외 */
const KIND_ORDER = ['event', 'closing-today', 'quiz-answers', 'app-quiz', 'weekly', 'note'];
const rank = (post: DailyPost): number => (isRoundup(post) ? -1 : KIND_ORDER.indexOf(post.data.kind));

/** 상세 화면이 없어진 이벤트의 링크를 표시만 남기고 푼다 (누르면 404 가 되므로). 글 원본은 그대로 둔다 */
const pages = new Set(PAGE_ITEMS.map((it) => String(it.id)));
export const markGone = (html: string): string => html.replace(/<a href="(\/deal\/(\d+)\/)">/g, (all, path: string, id: string) => (pages.has(id) ? all : `<a data-gone="${path}">`));
/** 표시해 둔 링크를 글자로 바꾼다 */
export const dropGone = (html: string): string => html.replace(/<a data-gone="[^"]*">([\s\S]*?)<\/a>/g, '$1');

/** 데일리 글 — 최신순, 같은 날은 대표 글 먼저 (draft 제외) */
export async function dailyPosts(): Promise<DailyPost[]> {
  const all = await getCollection('daily', (e) => !e.data.draft);
  return all.sort((a, b) => b.data.date.localeCompare(a.data.date) || rank(a) - rank(b) || roundOf(b) - roundOf(a) || a.id.localeCompare(b.id));
}

/** 글이 나온 시각. 12월 29일부터 1차 글은 아침 6시 30분에 올린다 (아직 오지 않은 시각을 적지 않게) */
export const dailyTime = (p: DailyPost) => (p.data.date >= '2026-12-29' && roundOf(p) <= 1 ? '06:30:00' : '07:00:00');

/** 가이드 — 최근 수정순 (draft 제외) */
export async function guidePosts(): Promise<GuidePost[]> {
  const all = await getCollection('guides', (e) => !e.data.draft);
  return all.sort((a, b) => (b.data.updated ?? b.data.published).localeCompare(a.data.updated ?? a.data.published));
}

/** 목록에 쓰는 짧은 제목 — 글에 적은 short, 없으면 「 — 」 뒤와 끝의 괄호를 뺀 것. 글 안에서는 제목을 다 보여 준다 */
export const guideShort = (g: GuidePost) => g.data.short ?? g.data.title.split(' — ')[0].replace(/\s*\([^()]*\)$/, '');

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
  event: '큰 이벤트',
  note: '소식',
};
/** 2026-12-30 부터는 정리 글이 하루 한 편이라 차수를 적지 않는다. 두세 편이던 날은 구별되게 그대로 둔다 */
export const dailyLabel = (post: DailyPost): string => (isRoundup(post) && post.data.date < '2026-12-30' ? `${KIND_LABEL.roundup} ${roundOf(post)}차` : KIND_LABEL[isRoundup(post) ? 'roundup' : post.data.kind]);

/**
 * 정리 글 제목의 경품 앞에 붙은 주최사 이름을 뺀다 (「NH농협손보 네이버페이 5천 원」 → 「네이버페이 5천 원」).
 * 글에 실린 이벤트의 주최사와 같거나 그 준말일 때만. 경품에 들어 있는 이름(「GS25 상품권」)은 그대로 둔다.
 */
function prizesOnly(title: string, post: DailyPost): string {
  const ids = new Set([...(post.body ?? '').matchAll(/\/deal\/(\d+)\//g)].map((m) => Number(m[1])));
  const listed = PAGE_ITEMS.filter((it) => ids.has(it.id));
  const short = (word: string, org: string) => {
    let i = 0;
    for (const c of org) if (c === word[i]) i++;
    return word.length >= 3 && org.startsWith(word.slice(0, 3)) && i === word.length;
  };
  return title.replace(/(^|— |·)([^\s·—]+) (?=[^\s·—\d])/g, (all, head: string, word: string) =>
    listed.some((it) => short(word, it.org)) && !listed.some((it) => it.reward.includes(word)) ? head : all);
}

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
  if (isRoundup(post)) t = prizesOnly(t, post);
  return t.length >= 4 ? t : full;
}
/** 정리 글이 줄줄이 나오는 자리의 제목: 날짜와, 줄마다 되풀이되는 「무료 경품 이벤트」「쉬운 무료 이벤트」를 뺀 뒷내용만 */
export const dailyShortTitle = (post: DailyPost) => dailyListTitle(post, { dropDate: true }).replace(/^(?:무료 경품|쉬운 무료) 이벤트\s*[—–-]\s*/, '');

export interface ApptechSlot extends QuizSlot {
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
  // 글은 최신 것부터 온다. 이름이 조금 다르게 적힌 같은 퀴즈는 나중 글의 것만 남긴다
  const slots = [...byName.values()];
  return { date, slots: [...uniqueQuiz(slots.filter((q) => q.answer.trim()), 'first'), ...slots.filter((q) => !q.answer.trim())] };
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

/** 이어 보여 줄 지난 캐시워크 문제: date 앞 사흘의 것에 며칠에 나왔는지를 적는다 (scripts/sync_quiz_kv.py 의 load_carry 와 같은 규칙) */
const CARRY_DAYS = 3;
export function carriedCashwalk(posts: DailyPost[], date: string): QuizSlot[] {
  // 그날 글에 진행 목록이 있으면 거기 없는 지난 문제는 끝난 것이다
  if (apptechDays(posts, 'cashwalk').some((d) => d.date === date)) return [];
  const days = apptechDays(posts, 'cashwalk').filter((d) => d.date < date && Date.parse(date) - Date.parse(d.date) <= CARRY_DAYS * 86400_000);
  return days.flatMap((d) => d.slots.map(({ name, question, answer }) => ({ name, question, answer, note: `${monthDay(d.date)}에 나온 문제` })));
}

/** 최근 글만 전용 공유 이미지를 만든다 (글이 매일 쌓여도 빌드 시간이 늘지 않게) */
const OG_DAYS = 45;
export function hasOwnOg(post: DailyPost): boolean {
  const cutoff = new Date(Date.now() + 9 * 3600_000 - OG_DAYS * 86400_000).toISOString().slice(0, 10);
  return post.data.date >= cutoff;
}
