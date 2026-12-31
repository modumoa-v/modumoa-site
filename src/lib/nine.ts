import { getCollection } from 'astro:content';
import { ACTIVE_ITEMS, ALL_ITEMS, BUILD_DATE, WAVE, addDaysISO, addedDate, foreignKey, isClosed, type EventItem } from './events';
import { burdenOf } from './participation.mjs';
import { PICKS, allowed, easiest, weakPrize } from './picks';

/**
 * 「오늘의 정리」의 아홉 개 — 하루에 한 세트. PC 와 폰, 누가 언제 열어도 같은 아홉 개가 나온다. 아침 글이 올라올 때 바뀐다 (events.ts 의 WAVE).
 * 이벤트 자료는 하루에도 여러 번 바뀌므로, 지금 운영에 나가 있는 세트(/nine.json)를 읽어 같은 날 것이면 그대로 쓴다.
 *   같은 날: 폰은 한 번 정한 아홉 개를 다음 아침 글이 올라올 때까지 바꾸지 않는다. 자정이 지나 끝난 것도 그대로 둔다 (NINE_NOW, 2026-12-30 사용자 지적).
 *            PC 는 끝나거나 빠진 자리를 채운다 (NINE_LISTS)
 *   새 날:   갈래마다 제일 쉬운 셋 (listsOn 과 participation.mjs 의 burdenOf). 같은 정도면 지난 두 번에 없던 것 → 바로 쓰는 경품을 20명 이상에게 주는 것 → 최근 7일에 참여한 사람이 적은 것 순서다.
 *            늘 아홉 개를 채운다. 쉬운 것이 모자라면 어제 나온 것도 다시 나온다 (2026-12-30 사용자 결정)
 *   글보다 먼저: 자정이 지나 아침 글이 오르기 전의 빌드는 그날 쓸 아홉 개를 미리 골라 /nine.json 의 next 에 적는다. 아침 글을 쓰는 쪽이 이것을 읽어 같은 아홉 개를 소개하고(DATA.md), 글이 오르면 그대로 쓴다
 * 운영 파일을 못 읽으면 지금 자료로 고른다. 폰은 이미 완료한 것도 바꾸지 않고 도장으로 보이고, PC 는 한 갈래를 다 하면 다음 것을 보인다 (components/DayStamps.astro).
 */
type Kind = 'picks' | 'closing' | 'fresh';
interface Nine {
  wave: string;
  sets: Record<Kind, number[]>;
  past: number[];
  /** 아침 글이 오르기 전에 미리 고른 그날의 아홉 개 */
  next?: { date: string; sets: Record<Kind, number[]> };
}
/** 그날 아침 글에 실린 것 */
const post = (await getCollection('daily')).find((p) => WAVE === `${p.id.slice(0, 10)}-${p.id.match(/-event-roundup(?:-(\d+))?$/)?.[1] ?? 1}` && p.id.includes('-event-roundup'));
const inPost = (post?.data.event_ids ?? []) as number[];
/** 인스타·가입처럼 버거운 것(burdenOf 5 이상)은 아홉 개에 넣지 않는다. 정말 하나도 없을 때만 (2026-12-29 사용자 결정) */
const tooHard = (it: EventItem) => burdenOf(it) >= 5;
const NOW = WAVE.slice(0, 10);
const freshOn = (day: string) => (it: EventItem) => (day === NOW && inPost.includes(it.id)) || addedDate(it) >= addDaysISO(day, -1);
/** 가장 쉬워요·오늘 끝나요는 목록 전체에서, 새로 왔어요는 아침 글에 실린 것과 어제부터 들어온 것에서 쉬운 것부터. 뒤에 붙인 것은 모자랄 때만 쓴다 (2026-12-29 사용자 결정) */
const listsOn = (day: string): Record<Kind, EventItem[]> => ({
  picks: [...new Set([...easiest(ACTIVE_ITEMS).slice(0, 60), ...PICKS.many])],
  closing: easiest(ACTIVE_ITEMS.filter((it) => it.deadline === BUILD_DATE)),
  fresh: [...new Set([...easiest(ACTIVE_ITEMS.filter(freshOn(day))), ...PICKS.fresh, ...easiest(ACTIVE_ITEMS.filter((it) => addedDate(it) >= addDaysISO(day, -4)))])],
});
const KINDS: Kind[] = ['picks', 'closing', 'fresh'];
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
/** 최근 7일에 참여한 사람이 많은 순서의 이벤트 번호 (worker/index.js 의 /api/popular). 못 읽으면 이 기준만 빼고 고른다 */
const joined = await fetch('https://modumoai.com/api/popular', { signal: AbortSignal.timeout(5000) })
  .then(async (r) => ((await r.json()) as { joined?: number[] }).joined)
  .then((ids) => (Array.isArray(ids) ? ids : []), () => []);
const crowd = new Map(joined.map((id, i) => [id, joined.length - i]));
const same = was?.wave === WAVE;
const flat = (sets: Nine['sets']) => KINDS.flatMap((k) => sets[k]);
const past = !was ? [] : same ? was.past : [...flat(was.sets), ...was.past].slice(0, 18);
/** 이미 정해진 오늘의 아홉 개. 새 글이 막 올랐으면 미리 골라 둔 것 */
const kept = same ? was!.sets : was?.next?.date === NOW && KINDS.every((k) => Array.isArray(was.next!.sets?.[k])) ? was.next.sets : null;

const byId = new Map(ACTIVE_ITEMS.map((it) => [it.id, it]));
const ROOM = 12; // 갈래마다 남기는 수. 넷째부터는 PC 에서 완료한 것 대신 채운다
/** 갈래마다 셋을 고르고 그 뒤에 후보를 붙인다. set 은 이미 정해진 것, shown 은 지난 두 번에 나온 것 */
function choose(day: string, set0: Nine['sets'] | null, shown: number[]): Record<Kind, EventItem[]> {
  const out = {} as Record<Kind, EventItem[]>;
  const lists = listsOn(day);
  const isFresh = freshOn(day);
  const used = new Set(set0 ? flat(set0) : []);
  for (const kind of ORDER) {
    // 끝나는 것은 오늘 끝나는 것만 세트에 든다 (내일 것은 자정이 지난 뒤에)
    const fits = (it: EventItem) => !isClosed(it) && it.deadline >= BUILD_DATE && (kind !== 'closing' || it.deadline === BUILD_DATE);
    const set = (set0?.[kind] ?? []).map((id) => byId.get(id)).filter((it): it is EventItem => !!it && fits(it) && !tooHard(it));
    const seen = (it: EventItem) => Number(shown.includes(it.id));
    // 새로 왔어요는 새로 온 쉬운 것이 먼저고, 모자라면 며칠 된 쉬운 것이 새로 온 어려운 것보다 앞이다. 추천에 못 올리는 것과 버거운 것은 맨 뒤
    const own = (it: EventItem) => (foreignKey(it) ? 5 : tooHard(it) ? 4 : !allowed(it) ? 3 : burdenOf(it) > 2 ? 2 : Number(kind === 'fresh' && !isFresh(it)));
    const order = lists[kind].filter((it) => fits(it) && !used.has(it.id)).sort((a, b) => own(a) - own(b) || burdenOf(a) - burdenOf(b) || seen(a) - seen(b) || weakPrize(a) - weakPrize(b) || (crowd.get(a.id) ?? 0) - (crowd.get(b.id) ?? 0));
    while (set.length < 3) {
      const left = order.filter((it) => !set.includes(it));
      // 같은 주최사는 되도록 한 갈래에 한 번만 (버거운 정도와 나온 적이 같을 때)
      const next = left.find((it) => burdenOf(it) === burdenOf(left[0]!) && own(it) === own(left[0]!) && seen(it) === seen(left[0]!) && !set.some((x) => x.org === it.org)) ?? left[0];
      if (!next) break;
      set.push(next);
    }
    for (const it of set) used.add(it.id);
    out[kind] = [...set, ...order.filter((it) => !set.includes(it))].slice(0, ROOM);
  }
  return out;
}
/** 갈래마다 맨 앞의 셋이 오늘의 세트이고, 뒤는 완료한 것 대신 채울 것이다 */
export const NINE_LISTS = choose(NOW, kept, past);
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
/** 폰: 오늘의 아홉 개. 처음 정한 그대로이고, 이벤트가 자료에서 아예 없어졌을 때만 그날 안에서 채운다 */
export const NINE_NOW = Object.fromEntries(
  KINDS.map((k) => {
    const set = (kept?.[k] ?? []).map((id) => every.get(id)).filter((it): it is EventItem => !!it);
    const more = same && BUILD_DATE !== NOW ? [] : NINE_LISTS[k].slice(0, 3).filter((it) => !set.includes(it) && (k !== 'closing' || it.deadline === BUILD_DATE));
    return [k, [...set, ...more].slice(0, 3)];
  }),
) as Record<Kind, EventItem[]>;
const idsOf = (lists: Record<Kind, EventItem[]>) => Object.fromEntries(KINDS.map((k) => [k, lists[k].slice(0, 3).map((it) => it.id)])) as Nine['sets'];
const sets = idsOf(NINE_NOW);
export const NINE: Nine = {
  wave: WAVE,
  sets,
  past,
  ...(BUILD_DATE > NOW && { next: { date: BUILD_DATE, sets: idsOf(choose(BUILD_DATE, null, [...flat(sets), ...past].slice(0, 18))) } }),
};
