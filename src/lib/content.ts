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

/** 글 성격 뱃지 — 목록(/daily/)과 글 머리에 쓴다. 색은 Tailwind 클래스로 고정해 둔다 */
export const DAILY_BADGES = {
  '이벤트 정리': 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  '퀴즈 정답': 'bg-sky-50 text-sky-700 ring-sky-200',
  '마감 임박': 'bg-rose-50 text-rose-700 ring-rose-200',
  '혜택 팁': 'bg-amber-50 text-amber-800 ring-amber-200',
} as const;
const BADGE_DEFAULT = '이벤트 정리';
const BADGE_BY_KIND: Partial<Record<DailyPost['data']['kind'], keyof typeof DAILY_BADGES>> = {
  'closing-today': '마감 임박',
  'quiz-answers': '퀴즈 정답',
  'app-quiz': '퀴즈 정답',
};
/** frontmatter 의 category → tags 안의 같은 이름 → kind → 기본(이벤트 정리) 순으로 정한다 */
export function dailyBadge(post: DailyPost): { label: string; tone: string } {
  const known = (v?: string) => (v && v.trim() in DAILY_BADGES ? (v.trim() as keyof typeof DAILY_BADGES) : undefined);
  const custom = post.data.category?.trim();
  const label = known(custom) ?? custom ?? post.data.tags.map(known).find(Boolean) ?? (isRoundup(post) ? BADGE_DEFAULT : (BADGE_BY_KIND[post.data.kind] ?? BADGE_DEFAULT));
  return { label, tone: DAILY_BADGES[label as keyof typeof DAILY_BADGES] ?? 'bg-slate-100 text-slate-700 ring-slate-200' };
}

/** 마크다운 본문을 한 줄짜리 글로 푼다 (제목·표·그림·코드는 빼고, 목록은 문장처럼 잇는다) */
function plainText(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, ' ')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !/^(#{1,6}\s|\||!\[|<|---+$|\*\*\*+$)/.test(l))
    .map((l) => l.replace(/^>\s?/, '').replace(/^([-*+]|\d+\.)\s+/, ''))
    .join(' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*_`~]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
/** 목록에 보일 본문 도입부. 본문이 짧거나 없으면 description 을 쓴다 */
export function dailyExcerpt(post: DailyPost, max = 150): string {
  const text = plainText(post.body ?? '');
  const base = text.length >= 40 ? text : post.data.description;
  if (base.length <= max) return base;
  const cut = base.slice(0, max);
  return cut.slice(0, Math.max(cut.lastIndexOf(' '), max - 20)).replace(/[\s,·(—–-]+$/, '') + '…';
}
/** 읽는 데 걸리는 시간(분) — 본문 글자 수 기준 (1분에 약 500자) */
export const readMinutes = (post: DailyPost): number => Math.max(1, Math.round(plainText(post.body ?? '').length / 500));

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

/**
 * /quiz/ 에서 항상 칸을 보여 주는 앱. apptech 의 name 에 match 가 들어 있으면 그 앱 칸에 들어가고,
 * 어디에도 안 맞는 줄은 「그 밖의 퀴즈」로 간다. 정답이 없는 앱은 「아직 올라오지 않았습니다」로 표시된다.
 */
export const APPTECH_APPS: { key: string; label: string; hint: string; match: RegExp }[] = [
  { key: 'toss', label: '토스', hint: '행운퀴즈', match: /토스|toss/i },
  { key: 'cashwalk', label: '캐시워크', hint: '돈버는퀴즈', match: /캐시워크|cashwalk/i },
  { key: 'shinhan', label: '신한 쏠', hint: '쏠퀴즈', match: /신한|쏠(?:퀴즈|야구|페이|뱅크)|\bSOL/i },
  { key: 'kb', label: 'KB', hint: 'KB Pay 오늘의 퀴즈 · 스타퀴즈', match: /KB(?!S)|국민은행|국민카드/i },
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
