import { ACTIVE_ITEMS, ALL_ITEMS, BUILD_DATE, WAVE, isClosed, type EventItem } from './events';
import { PICKS } from './picks';

/**
 * 「오늘의 정리」의 아홉 개 — 차수마다 한 세트. PC 와 폰, 누가 언제 열어도 같은 아홉 개가 나온다.
 * 이벤트 자료는 한 차수 안에서도 자주 바뀌므로, 지금 운영에 나가 있는 세트(/nine.json)를 읽어 같은 차수면 그대로 쓴다.
 *   같은 차수: 그대로. 끝나거나 빠진 자리만 채운다
 *   새 차수: 지난 두 차수의 세트에 있던 것을 빼고 새로 고른다 (모자라면 다시 쓴다)
 * 운영 파일을 못 읽으면 지금 자료로 고른다. 사람마다 다른 것(이미 완료한 것 대신 다음 것)은 components/DayStamps.astro 가 한다.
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
const LISTS: Record<Kind, EventItem[]> = { picks: PICKS.many, closing: PICKS.closing, fresh: PICKS.fresh };
const KINDS = Object.keys(LISTS) as Kind[];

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
const same = was?.wave === WAVE;
const past = !was ? [] : same ? was.past : [...KINDS.flatMap((k) => was.sets[k]), ...was.past].slice(0, 18);
const sameDay = (wave: string) => wave.slice(0, 10) === WAVE.slice(0, 10) && wave !== WAVE;
const before = !was ? [] : [...(was.before ?? []), ...(same ? [] : [{ wave: was.wave, sets: was.sets, more: was.more }])].filter((b) => sameDay(b.wave) && KINDS.every((k) => Array.isArray(b.sets?.[k])));

/** 갈래마다 맨 앞의 셋이 이 차수의 세트이고, 뒤는 완료한 것 대신 채울 것이다 */
export const NINE_LISTS = {} as Record<Kind, EventItem[]>;
const byId = new Map(ACTIVE_ITEMS.map((it) => [it.id, it]));
const kept = new Set(same ? KINDS.flatMap((k) => was!.sets[k]) : []);
for (const kind of KINDS) {
  // 끝나는 것은 오늘 끝나는 것만 세트에 든다 (내일 것은 자정이 지난 뒤에)
  const fits = (it: EventItem) => !isClosed(it) && it.deadline >= BUILD_DATE && (kind !== 'closing' || it.deadline === BUILD_DATE);
  const set = (same ? was!.sets[kind] : []).map((id) => byId.get(id)).filter((it): it is EventItem => !!it && fits(it));
  const free = LISTS[kind].filter((it) => !kept.has(it.id));
  const order = [...free.filter((it) => !past.includes(it.id)), ...free.filter((it) => past.includes(it.id))];
  for (const it of order) if (set.length < 3 && fits(it)) set.push(it);
  NINE_LISTS[kind] = [...set, ...order.filter((it) => !set.includes(it))];
}
export const NINE: Nine = {
  wave: WAVE,
  sets: Object.fromEntries(KINDS.map((k) => [k, NINE_LISTS[k].slice(0, 3).filter((it) => k !== 'closing' || it.deadline === BUILD_DATE).map((it) => it.id)])) as Nine['sets'],
  past,
  before,
  more: Object.fromEntries(KINDS.map((k) => [k, NINE_LISTS[k].slice(3).map((it) => it.id)])) as Nine['sets'],
};
/** 폰: 그날 지난 차수. 앞의 셋이 세트이고 뒤는 완료한 것 대신 받았을 후보다 */
const every = new Map(ALL_ITEMS.map((it) => [it.id, it]));
export const NINE_BEFORE = before.map(({ wave, sets, more }) => ({
  wave,
  lists: Object.fromEntries(KINDS.map((k) => [k, [...new Set([...sets[k], ...(more?.[k] ?? NINE_LISTS[k].map((it) => it.id))])].map((id) => every.get(id)).filter((it): it is EventItem => !!it)])) as Record<Kind, EventItem[]>,
}));
