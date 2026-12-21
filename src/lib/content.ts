import { getCollection, type CollectionEntry } from 'astro:content';

export type DailyPost = CollectionEntry<'daily'>;
export type GuidePost = CollectionEntry<'guides'>;

/** 데일리 글 — 최신순 (draft 제외) */
export async function dailyPosts(): Promise<DailyPost[]> {
  const all = await getCollection('daily', (e) => !e.data.draft);
  return all.sort((a, b) => b.data.date.localeCompare(a.data.date) || a.id.localeCompare(b.id));
}

/** 가이드 — 최근 수정순 (draft 제외) */
export async function guidePosts(): Promise<GuidePost[]> {
  const all = await getCollection('guides', (e) => !e.data.draft);
  return all.sort((a, b) => (b.data.updated ?? b.data.published).localeCompare(a.data.updated ?? a.data.published));
}

export const DAILY_KIND_LABEL: Record<DailyPost['data']['kind'], string> = {
  'closing-today': '오늘 마감',
  'quiz-answers': '퀴즈 정답',
  weekly: '주간 정리',
  note: '소식',
};

/** 최근 글만 전용 공유 이미지를 만든다 (글이 매일 쌓여도 빌드 시간이 늘지 않게) */
const OG_DAYS = 45;
export function hasOwnOg(post: DailyPost): boolean {
  const cutoff = new Date(Date.now() + 9 * 3600_000 - OG_DAYS * 86400_000).toISOString().slice(0, 10);
  return post.data.date >= cutoff;
}
export const dailyOgPath = (post: DailyPost): string => (hasOwnOg(post) ? `/og/daily/${post.id}.png` : '/og/page/daily.png');
