/**
 * 앱테크 퀴즈를 앱별로 나누고 줄 모양으로 다듬는 규칙.
 * 빌드할 때(quiz.astro · quiz/[app].astro)와 브라우저에서 새 정답을 합칠 때(scripts/quiz-live.ts) 같이 쓰므로
 * 이벤트 자료나 astro 모듈을 불러오지 않는다.
 */
export interface QuizSlot {
  name: string;
  question?: string;
  /** 비어 있으면 아직 정답이 올라오지 않은 자리 */
  answer: string;
  note?: string;
}
/** GET /api/quiz 가 돌려주는 모양 */
export interface QuizFeed {
  updated_at: string | null;
  items: QuizSlot[];
}

/**
 * /quiz/ 에서 항상 칸을 보여 주는 앱. name 에 match 가 들어 있으면 그 앱 칸에 들어가고, 어디에도 안 맞는 줄은 「그 밖의 퀴즈」로 간다.
 * main 은 사람들이 가장 많이 찾는 퀴즈 이름 — 그날 그 정답이 실제로 있을 때만 제목에 쓴다 (없는 날은 「토스 퀴즈」처럼 넓게 적는다).
 * color · ink 는 단추에 쓰는 앱 고유 색과 그 위의 글자색.
 */
export const APPTECH_APPS: { key: string; label: string; hint: string; main: string; color: string; ink: string; match: RegExp }[] = [
  { key: 'toss', label: '토스', hint: '행운퀴즈', main: '토스 행운퀴즈', color: '#0064ff', ink: '#fff', match: /토스|toss/i },
  { key: 'cashwalk', label: '캐시워크', hint: '돈버는퀴즈', main: '캐시워크 돈버는퀴즈', color: '#ffe000', ink: '#1f2937', match: /캐시워크|cashwalk/i },
  { key: 'shinhan', label: '신한 쏠', hint: '쏠퀴즈', main: '신한 쏠퀴즈', color: '#0b2a8f', ink: '#fff', match: /신한|쏠(?:퀴즈|야구|페이|뱅크)|\bSOL/i },
  { key: 'kb', label: 'KB', hint: 'KB Pay 오늘의 퀴즈 · 스타퀴즈', main: 'KB Pay 오늘의 퀴즈', color: '#f5a800', ink: '#1f2937', match: /KB(?!S)|국민은행|국민카드/i },
];
export const REST = { key: 'rest', label: '그 밖의 퀴즈' };

export const appOf = (q: QuizSlot) => APPTECH_APPS.find((a) => a.match.test(q.name))?.key;
/** 앱별로 나눈다 (정답이 채워진 줄만). rest 는 어느 앱에도 안 맞는 줄 */
export function groupApptech<T extends QuizSlot>(slots: T[]) {
  const answered = slots.filter((q) => q.answer.trim());
  return {
    apps: APPTECH_APPS.map(({ key, label, hint }) => ({ key, label, hint, slots: answered.filter((q) => appOf(q) === key) })),
    rest: answered.filter((q) => !appOf(q)),
  };
}

/** 이름을 견줄 때만 쓰는 꼴: 빈칸·기호와 「팀플전」을 뺀다 (같은 퀴즈가 「1등 찍기 (오전)」 「1등 찍기 팀플전 (오전)」 으로 함께 올라온 적이 있다) */
const nameKey = (q: QuizSlot) => q.name.replace(/팀플전/g, '').replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();
/**
 * 같은 퀴즈가 두 번 나오지 않게 한다. 이름이 사실상 같으면 새것을 남기고(newest: 새것이 목록의 앞에 있는지 뒤에 있는지),
 * 정답 여러 개가 순서까지 모두 같으면(「식약처 안심 음식점 표시」 와 「식품의약품안전처 안심 음식점 표시」) 같은 앱의 같은 퀴즈로 보고 하나만 남긴다.
 * 정답이 같고 한쪽 이름이 다른 쪽의 앞부분이면(「돈버는퀴즈」 와 「돈버는퀴즈 — 상품 이름」) 자세한 이름을 남긴다. 자리는 먼저 온 쪽을 지킨다.
 */
export function uniqueQuiz<T extends QuizSlot>(items: T[], newest: 'first' | 'last' = 'last'): T[] {
  const out: T[] = [];
  const many = (q: T) => (q.answer.includes(', ') ? q.answer.replace(/\s/g, '') : '');
  for (const q of items) {
    const k = nameKey(q);
    const i = out.findIndex((o) => {
      const ok = nameKey(o);
      return ok === k || (many(q) && many(q) === many(o) && appOf(q) === appOf(o)) || (o.answer.trim() === q.answer.trim() && (ok.startsWith(k) || k.startsWith(ok)));
    });
    if (i < 0) out.push(q);
    else if (k.length > nameKey(out[i]).length || (newest === 'last' && k === nameKey(out[i]))) out[i] = q;
  }
  return out;
}

/** 2026-12-23 → 12월 23일 */
export const monthDay = (iso: string) => `${Number(iso.slice(5, 7))}월 ${Number(iso.slice(8, 10))}일`;
/** 메모 앞의 날짜가 화면의 기준 날짜와 같으면 뗀다 ("12월 22일 10:00" → "10:00"). "12월 22일자" 처럼 붙어 있는 말은 건드리지 않는다 */
export function noteOf(q: QuizSlot, date: string): string {
  const note = (q.note ?? '').trim();
  const day = date ? monthDay(date) : '';
  return day && note.startsWith(day) && /^(?:$|[\s·])/.test(note.slice(day.length)) ? note.slice(day.length).replace(/^\s*·?\s*/, '') : note;
}

/** 아직 확인된 정답이 아니라 미리 짚은 답인지 (토스 1등 찍기의 메모 「투표 1위 예상」) */
export const isGuess = (q: { note?: string }): boolean => /예상/.test(q.note ?? '');
/** 검색에 내보내는 「○○ 정답은?」의 답. 예상한 답은 정답이라고 적지 않는다 */
export const answerText = (q: { answer: string; note?: string }): string => (isGuess(q) ? `아직 확인된 정답은 없고, 예상한 답은 "${q.answer}"입니다.` : `정답은 "${q.answer}"입니다.`);

export interface QuizRow {
  title: string;
  sub: string;
  question: string;
  answer: string;
  /** 문제를 폰에서만 보여 주는 줄 (전체 화면에 정답이 하나뿐일 때) */
  solo?: boolean;
}
/** 지난 며칠에서 이어 온 문제의 메모 「12월 22일에 나온 문제」 (scripts/sync_quiz_kv.py 의 CARRY_NOTE) */
const CARRIED = /^(\d+월 \d+일)에 나온 문제$/;
export const dayOfOld = (q: QuizSlot) => CARRIED.exec((q.note ?? '').trim())?.[1];
/** 위에 보여 줄 문제: 지난 며칠에서 이어 온 것은 뺀다 (앱별 화면의 그 날짜에 있다). 오늘 것이 하나도 없으면 있는 것을 최근 날짜부터 보여 준다 */
export const todayOnly = <T extends QuizSlot>(slots: T[]): T[] => (slots.some((q) => !dayOfOld(q)) ? slots.filter((q) => !dayOfOld(q)) : slots);
/** 이어 온 문제를 전체 화면에 몇 개까지 보여 주는지. 나머지는 「모두 보기」로 앱별 화면에 잇는다 */
const PAST_SHOWN = 5;
/** 전체 화면에서 한 앱에 보여 줄 문제. 캐시워크는 며칠 전 문제도 앱에 그대로 있으므로, 오늘 것 아래에 이어 온 것을 덧붙인다. 다른 앱은 날마다 문제가 바뀌어 오늘 것만 보여 준다 */
export function shownOf<T extends QuizSlot>(key: string, slots: T[]): T[] {
  const now = todayOnly(slots);
  return key === 'cashwalk' && now.length < slots.length ? [...now, ...slots.filter((q) => dayOfOld(q)).slice(0, PAST_SHOWN)] : now;
}
/** 전체 화면의 줄: 앱 이름은 묶음 제목에 있으므로 뗀다 (「KB Pay」 는 붙여 쓰는 이름이라 그대로 둔다). 문제와 메모는 앱별 화면에서 보여 주고, 지난 문제의 날짜와 「예상」만 적는다 */
export function briefRow(q: QuizSlot, label = ''): QuizRow {
  const title = label && label !== 'KB' && q.name.startsWith(`${label} `) ? q.name.slice(label.length + 1) : q.name;
  const day = dayOfOld(q);
  return { title, sub: day ? `${day} 문제` : isGuess(q) ? '예상' : '', question: '', answer: q.answer };
}
/** 전체 화면에서 한 앱의 줄. 정답이 하나뿐이면 폰의 큰 티켓에 문제도 적는다 */
export const briefRows = (slots: QuizSlot[], label: string): QuizRow[] =>
  slots.map((q) => (slots.length === 1 && q.question ? { ...briefRow(q, label), question: q.question, solo: true } : briefRow(q, label)));
/** 앱별 화면의 줄: 이름은 전체 화면과 똑같이 적고 회차와 문제를 덧붙인다 (「그 밖의 퀴즈」는 따로 들어갈 화면이 없어 전체 화면에서도 이 줄을 쓴다) */
export const fullRow = (q: QuizSlot, date: string, label = ''): QuizRow => ({ ...briefRow(q, label), sub: noteOf(q, date), question: q.question ?? '' });

/**
 * 한 묶음의 줄이 모두 같은 말(「돈버는퀴즈 — 」)로 시작하면 줄에서는 떼고 묶음 제목에 한 번만 적는다.
 * 종류가 섞인 묶음(토스: 1등 찍기 · 행운퀴즈)은 구별해야 하니 그대로 둔다.
 */
export function groupRows(label: string, rows: QuizRow[]): { label: string; rows: QuizRow[] } {
  // 문제 칸에 이름만 다시 적은 것(「모나리자 화장지 퀴즈」)은 보여 주지 않는다
  const bare = (v: string) => v.replace(/퀴즈/g, '').replace(/[^\p{L}\p{N}]/gu, '');
  rows = rows.map((r) => (r.question && bare(r.title).endsWith(bare(r.question)) ? { ...r, question: '' } : r));
  const head = rows.find((r) => r.title.includes(' — '))?.title.split(' — ')[0];
  // 상품 이름 없이 「돈버는퀴즈」만 적힌 줄이 하나라도 섞이면 모든 줄에 그 말이 붙으므로 뺀다
  if (head === '돈버는퀴즈' && rows.some((r) => r.title.startsWith(`${head} — `))) rows = rows.filter((r) => r.title !== head);
  if (!head || !rows.every((r) => r.title.startsWith(`${head} — `))) return { label: `${label} 퀴즈`, rows };
  return { label: head.startsWith(label) ? head : `${label} ${head}`, rows: rows.map((r) => ({ ...r, title: r.title.slice(head.length + 3) })) };
}

/** 제목에 쓰는 이름: 그날 대표 퀴즈 정답이 있을 때만 대표 이름을 쓴다 */
export function quizName(app: { label: string; main: string }, slots: QuizSlot[]): string {
  return slots.some((q) => q.name.includes(app.main)) ? app.main : `${app.label} 퀴즈`;
}
export const basisText = (date: string, today: string) =>
  date === today ? '' : `${monthDay(date)} 정답입니다. 오늘 것은 아직 없습니다.`;

/** 이름이나 메모에 적힌 나온 시각 (「오전 10시 공개」 「오후 회차」 「13:00」). 없으면 0 */
const hourOf = (q: QuizSlot): number => {
  const [, half, h] = /(오전|오후)?\s*(\d{1,2})(?:시|:\d{2})/.exec(`${q.name} ${q.note ?? ''}`) ?? [];
  if (h) return Number(h) + (half === '오후' && Number(h) < 12 ? 12 : 0);
  return /오후/.test(`${q.name} ${q.note ?? ''}`) ? 12 : 0;
};
/** 한 앱의 오늘 정답 가운데 가장 늦게 나온 것. 시각이 같거나 없으면 앞의 것 */
export const newestOf = <T extends QuizSlot>(slots: T[]): T[] => {
  const now = todayOnly(slots.filter((q) => q.answer.trim()));
  return now.length ? [now.reduce((a, b) => (hourOf(b) > hourOf(a) ? b : a))] : [];
};

/** 「오늘의 정리」의 퀴즈 줄: 앱마다 하나씩, 모자라면 이어서. 누르면 그 앱의 퀴즈 화면으로 간다 (앱별 화면이 없는 퀴즈는 전체 화면) */
export function entryRows(slots: QuizSlot[], n: number): { name: string; href: string; answer: string }[] {
  const now = todayOnly(slots.filter((q) => q.answer.trim()));
  const firsts = APPTECH_APPS.map((a) => now.find((q) => appOf(q) === a.key)).filter((q) => q !== undefined);
  return [...new Set([...firsts, ...now])].slice(0, n).map((q) => {
    const key = appOf(q);
    // 하루에 여러 문제인 것은 어느 문제인지까지 적는다: 「캐시워크 상품 이름」 「이모지 퀴즈 오전 8시」
    return { name: q.name.replace('돈버는퀴즈 — ', '').replace(' — ', ' ') + (isGuess(q) ? ' 예상' : ''), href: key ? `/quiz/${key}/` : '/quiz/', answer: q.answer };
  });
}
