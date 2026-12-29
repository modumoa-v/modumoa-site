import { getCollection } from 'astro:content';
import { ACTIVE_ITEMS, ALL_ITEMS, BUILD_DATE, WAVE, isClosed, isNewToday, type EventItem } from './events';
import { burdenOf } from './participation.mjs';
import { PICKS, allowed, easiest } from './picks';

/**
 * 「오늘의 정리」의 아홉 개 — 차수마다 한 세트. PC 와 폰, 누가 언제 열어도 같은 아홉 개가 나온다.
 * 이벤트 자료는 한 차수 안에서도 자주 바뀌므로, 지금 운영에 나가 있는 세트(/nine.json)를 읽어 같은 차수면 그대로 쓴다.
 *   같은 차수: 폰은 한 번 정한 아홉 개를 다음 차수가 올라올 때까지 바꾸지 않는다. 자정이 지나 끝난 것도 그대로 둔다 (NINE_NOW, 2026-12-30 사용자 지적).
 *              PC 는 끝나거나 빠진 자리를 채운다 (NINE_LISTS)
 *   새 차수: 갈래마다 제일 쉬운 셋 (LISTS 와 participation.mjs 의 burdenOf). 같은 정도면 지난 두 차수에 없던 것이 먼저다
 * 운영 파일을 못 읽으면 지금 자료로 고른다. 폰은 이미 완료한 것도 바꾸지 않고 도장으로 보이고, PC 는 한 갈래를 다 하면 다음 것을 보인다 (components/DayStamps.astro).
 */
type Kind = 'picks' | 'closing' | 'fresh';
interface Nine {
  wave: string;
  sets: Record<Kind, number[]>;
  past: number[];
  /** 그날 앞서 나온 차수의 세트. 폰에서 지난 차수의 폴더를 열 때 쓴다 */
  before?: { wave: string; sets: Record<Kind, number[]>; more?: Record<Kind, number[]> }[];
  /** 세트 다음의 후보. 완료한 것 대신 받은 사람이 지난 차수를 열어도 그 칸이 비지 않게 함께 남긴다 */
  more?: Record<Kind, number[]>;
}
/** 이 차수의 「오늘의 정리」 글에 실린 것 */
const post = (await getCollection('daily')).find((p) => WAVE === `${p.id.slice(0, 10)}-${p.id.match(/-event-roundup(?:-(\d+))?$/)?.[1] ?? 1}` && p.id.includes('-event-roundup'));
const inPost = (post?.data.event_ids ?? []) as number[];
/** 인스타·가입처럼 버거운 것(burdenOf 5 이상)은 아홉 개에 넣지 않는다. 정말 하나도 없을 때만 (2026-12-29 사용자 결정) */
const tooHard = (it: EventItem) => burdenOf(it) >= 5;
const isFresh = (it: EventItem) => inPost.includes(it.id) || isNewToday(it);
/** 가장 쉬워요·오늘 끝나요는 목록 전체에서, 새로 왔어요는 이 차수의 글과 오늘 들어온 것에서 쉬운 것부터. 뒤에 붙인 것은 모자랄 때만 쓴다 (2026-12-29 사용자 결정) */
const LISTS: Record<Kind, EventItem[]> = {
  picks: [...new Set([...easiest(ACTIVE_ITEMS).slice(0, 60), ...PICKS.many])],
  closing: easiest(ACTIVE_ITEMS.filter((it) => it.deadline === BUILD_DATE)),
  fresh: [...new Set([...easiest(ACTIVE_ITEMS.filter(isFresh)), ...PICKS.fresh])],
};
const KINDS = Object.keys(LISTS) as Kind[];
/** 고르는 차례. 고를 것이 적은 갈래가 먼저 집고, 한 이벤트는 한 번만 나온다 */
const ORDER: Kind[] = ['closing', 'fresh', 'picks'];

async function live(): Promise<Nine | null> {
  try {
    const r = await fetch('https://modumoai.com/nine.json', { signal: AbortSignal.timeout(5000) });
    const d = r.ok ? ((await r.json()) as Nine) : null;
    const ids = (v: unknown) => Array.isArray(v) && v.every(Number.isInteger);
    return d && typeof d.wave === 'string' && ids(d.past) && KINDS.every((k) => ids(d.sets?.[k])) ? d : null;
  } catch {
    return null;
  }
}
const was = await live();
// 2026-12-30 1차는 어제 나온 것과 이미 많이 참여한 것이 섞여 다시 골랐다 (사용자 결정). 다음 차수부터는 쓰이지 않는다
if (was?.wave === '2026-12-30-1') was.sets = { picks: [2375, 3316, 3305], closing: [1325, 2373, 1321], fresh: [3575, 2781, 3095] };
const same = was?.wave === WAVE;
const past = !was ? [] : same ? was.past : [...KINDS.flatMap((k) => was.sets[k]), ...was.past].slice(0, 18);
const sameDay = (wave: string) => wave.slice(0, 10) === WAVE.slice(0, 10) && wave !== WAVE;
const before = !was ? [] : [...(was.before ?? []), ...(same ? [] : [{ wave: was.wave, sets: was.sets, more: was.more }])].filter((b) => sameDay(b.wave) && KINDS.every((k) => Array.isArray(b.sets?.[k])));

/** 갈래마다 맨 앞의 셋이 이 차수의 세트이고, 뒤는 완료한 것 대신 채울 것이다 */
export const NINE_LISTS = {} as Record<Kind, EventItem[]>;
const byId = new Map(ACTIVE_ITEMS.map((it) => [it.id, it]));
const used = new Set(same ? KINDS.flatMap((k) => was!.sets[k]) : []);
const ROOM = 12; // 갈래마다 남기는 수. 넷째부터는 PC 에서 완료한 것 대신 채운다
for (const kind of ORDER) {
  // 끝나는 것은 오늘 끝나는 것만 세트에 든다 (내일 것은 자정이 지난 뒤에)
  const fits = (it: EventItem) => !isClosed(it) && it.deadline >= BUILD_DATE && (kind !== 'closing' || it.deadline === BUILD_DATE);
  const set = (same ? was!.sets[kind] : []).map((id) => byId.get(id)).filter((it): it is EventItem => !!it && fits(it) && !tooHard(it));
  const seen = (it: EventItem) => Number(past.includes(it.id));
  // 새로 왔어요는 새로 온 것끼리 먼저, 버거운 것은 맨 뒤. 같은 정도로 쉬우면 지난 두 차수에 없던 것이 먼저다
  const own = (it: EventItem) => (tooHard(it) ? 2 : Number(kind === 'fresh' && !isFresh(it)));
  const order = LISTS[kind].filter((it) => fits(it) && !used.has(it.id)).sort((a, b) => own(a) - own(b) || Number(!allowed(a)) - Number(!allowed(b)) || burdenOf(a) - burdenOf(b) || seen(a) - seen(b));
  while (set.length < 3) {
    const left = order.filter((it) => !set.includes(it));
    // 같은 주최사는 되도록 한 갈래에 한 번만 (버거운 정도가 같을 때)
    const next = left.find((it) => burdenOf(it) === burdenOf(left[0]!) && own(it) === own(left[0]!) && !set.some((x) => x.org === it.org)) ?? left[0];
    if (!next) break;
    set.push(next);
  }
  for (const it of set) used.add(it.id);
  NINE_LISTS[kind] = [...set, ...order.filter((it) => !set.includes(it))].slice(0, ROOM);
}
// 남은 후보도 갈래끼리 겹치지 않게
const firsts = new Set(KINDS.flatMap((k) => NINE_LISTS[k].slice(0, 3)));
const after = new Set<EventItem>();
for (const kind of ORDER) {
  const rest = NINE_LISTS[kind].slice(3).filter((it) => !firsts.has(it) && !after.has(it));
  for (const it of rest) after.add(it);
  // 끝나는 것 뒤에는 자정이 지난 뒤에 쓸 내일 것을 붙인다
  const later = kind === 'closing' ? PICKS.closing.filter((it) => it.deadline > BUILD_DATE && !firsts.has(it) && !after.has(it)) : [];
  NINE_LISTS[kind] = [...NINE_LISTS[kind].slice(0, 3), ...rest, ...later];
}
const every = new Map(ALL_ITEMS.map((it) => [it.id, it]));
/** 폰: 이 차수의 아홉 개. 처음 정한 그대로이고, 이벤트가 자료에서 아예 없어졌을 때만 그날 안에서 채운다 */
export const NINE_NOW = Object.fromEntries(
  KINDS.map((k) => {
    const set = (same ? was!.sets[k] : []).map((id) => every.get(id)).filter((it): it is EventItem => !!it);
    const more = same && BUILD_DATE !== WAVE.slice(0, 10) ? [] : NINE_LISTS[k].slice(0, 3).filter((it) => !set.includes(it) && (k !== 'closing' || it.deadline === BUILD_DATE));
    return [k, [...set, ...more].slice(0, 3)];
  }),
) as Record<Kind, EventItem[]>;
export const NINE: Nine = {
  wave: WAVE,
  sets: Object.fromEntries(KINDS.map((k) => [k, NINE_NOW[k].map((it) => it.id)])) as Nine['sets'],
  past,
  before,
  more: Object.fromEntries(KINDS.map((k) => [k, NINE_LISTS[k].slice(3).map((it) => it.id)])) as Nine['sets'],
};
/** 폰: 그날 지난 차수. 앞의 셋이 세트이고 뒤는 완료한 것 대신 받았을 후보다 */
export const NINE_BEFORE = before.map(({ wave, sets, more }) => ({
  wave,
  lists: Object.fromEntries(KINDS.map((k) => [k, [...new Set([...sets[k], ...(more?.[k] ?? NINE_LISTS[k].map((it) => it.id))])].map((id) => every.get(id)).filter((it): it is EventItem => !!it)])) as Record<Kind, EventItem[]>,
}));
