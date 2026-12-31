import { ACTIVE_ITEMS, BUILD_DATE, HOME_ITEMS, SORTERS, addDaysISO, addedDate, easyWinners, forSomeOnly, isClosed, isLocalVoucher, parseHint, winnersOf, type EventItem } from './events';
import { prizeOf, splitReward } from './prize';
import { phoneName } from './prizePic';
import { bansAutomation, burdenOf, isEasy, missingInfo } from './participation.mjs';

/** 추천 하나와, 고른 이유를 다섯 글자로 적은 말 */
export interface Pick {
  item: EventItem;
  label: string;
}

export const realAnswer = (it: EventItem): string => parseHint(it).answer;
/** 「주최사 · 제목」. 제목에 주최사 이름이 이미 있으면 제목만 */
export function orgAndTitle(it: EventItem): string {
  const known = it.org.split(/[()]/).map((s) => s.trim()).some((s) => s.length >= 2 && it.title.includes(s));
  return known || !it.org ? it.title : `${it.org} · ${it.title}`;
}
/**
 * 좁은 칸에 쓰는 경품 이름. 경품이 여러 가지로 길면 「○명」으로 끝나는 앞쪽 경품까지만 쓰고 「등」을 붙인다.
 * 경품 하나가 끝나는 자리를 알 수 없으면 줄이지 않는다 (「신세계백화점·이마트 상품권」을 가운데서 끊지 않게).
 */
export function shortReward(reward: string, max = 24): string {
  if (reward.length <= max) return reward;
  const ends = [...reward.matchAll(/명\)?(?=\s*[·,+/]\s*\S)/g)].map((m) => m.index + m[0].length).filter((n) => !/\([^)]*$/.test(reward.slice(0, n)));
  const cut = ends.filter((n) => n <= max).at(-1) ?? ends[0];
  return cut ? `${reward.slice(0, cut)} 등` : reward;
}

const usable = (it: EventItem) => ['coffee', 'pay', 'voucher', 'food'].includes(prizeOf(it.reward));
const fits = (it: EventItem) => phoneName(splitReward(shortReward(it.reward)).name).length <= 15;
// 이름 옆에 적히는 인원이 있을 때만 센다 (상이 여럿이면 뒤의 인원이 앞에 적힌 경품의 것처럼 보인다)
const people = (it: EventItem) => (splitReward(shortReward(it.reward)).people ? easyWinners(it) : 0);
const score = (it: EventItem) => people(it) * (usable(it) ? 1 : 0.2) * (fits(it) ? 1 : 0.9);
const simple = (it: EventItem) => Number(it.tags.includes('간단'));
const tier = (it: EventItem) => (simple(it) && usable(it) && people(it) > 0 && winnersOf(it) >= 20 ? 0 : usable(it) && people(it) >= 50 ? 1 : usable(it) && people(it) >= 20 ? 2 : people(it) >= 20 ? 3 : 4);
// 유튜브·인스타와 새로 가입해야 하는 것은 버거워하므로 뒤로 (participation.mjs 의 burdenOf. 2026-12 기록: 인스타·팔로우는 보고도 안 누르는 일이 69%, 63%, 로그인이 필요 없는 것은 42%)
const sns = (it: EventItem) => Math.max(0, burdenOf(it) - 2);
const free = (it: EventItem) => Number(it.tags.includes('무로그인'));
/** 바로 쓰는 경품을 20명 이상에게 주는 것이 아니다 */
export const weakPrize = (it: EventItem) => Number(tier(it) > 2);
// 덜 버거운 것이 먼저이고, 그 안에서 바로 쓰는 경품을 20명 이상에게 주는 것이 먼저
const place = (it: EventItem) => sns(it) * 2 + weakPrize(it);
const good = (a: EventItem, b: EventItem) => place(a) - place(b) || tier(a) - tier(b) || simple(b) - simple(a) || free(b) - free(a) || score(b) - score(a) || Number(usable(b)) - Number(usable(a)) || SORTERS.best(a, b);
/** 추천에 올리지 않는 것: 그 지역에서만 쓰는 상품권, 정해진 사람만 되는 것, 경품·방법을 모르는 것, AI·자동화를 금지한 것 */
export const allowed = (it: EventItem) => !isClosed(it) && !isLocalVoucher(it) && !/전용/.test(it.reward) && !forSomeOnly(it) && !missingInfo(it) && !bansAutomation(it);
/** 해외 프로그램 이용권. 응모는 쉬워도 쓸 사람이 적어 추천에서는 맨 뒤로 보낸다 (2026-12-31 사용자 결정) */
export const foreignKey = (it: EventItem) => Number(/라이선스|\d년 키/.test(it.reward) && !/[가-힣]/.test(it.org));
/** 버거운 정도가 낮은 것부터, 그 안에서는 추천과 같은 순서로. 추천에 못 올리는 것은 맨 뒤 */
export const easiest = (list: EventItem[]): EventItem[] => [...list].sort((a, b) => foreignKey(a) - foreignKey(b) || Number(!allowed(a)) - Number(!allowed(b)) || burdenOf(a) - burdenOf(b) || good(a, b));

/** 갈래마다 담아 두는 수. 앞의 셋을 보이고, 나머지는 찜·완료한 것과 지난번에 보여 준 것 대신 올라온다 */
const ROOM = { many: 9, today: 8, tomorrow: 6, fresh: 9 };

/**
 * 추천 세 갈래 — 첫 화면·퀴즈·「오늘의 정리」가 모두 여기서 고른 것을 같은 차례로 쓴다.
 *   many      가장 쉬워요: 쌓인 것 전체에서
 *   today     오늘 끝나요. 자정이 지나면 tomorrow 가 이 자리에 온다
 *   fresh     새로 왔어요: 최근 사흘에 올라온 것 가운데. 바로 쓰는 경품을 20명 이상에게 주는 것이 모자라면 닷새까지 본다
 * 쉬운 것(간단·쉬움)만, 갈래마다 차례는 worth → 바로 쓰는 경품을 50명, 20명 이상에게 주는 것 → 그 밖의 경품을 20명 이상에게 주는 것 → 나머지이고, 그 안에서는 간단한 것, 로그인이 필요 없는 것, 많이 뽑는 것 순서. 인스타·팔로우가 필요한 것은 같은 경품끼리 맨 뒤.
 *   worth     「간단」이고, 누구나 바로 쓰는 경품(커피·네이버페이·상품권·간식)을 20명 이상에게 준다
 * 한 번씩 돌아가며 고르고, 한 이벤트는 한 번만 나온다. 같은 주최사는 되도록 한 갈래에 한 번만.
 * 그 지역에서만 쓰는 상품권과 어떤 사람 전용인 것은 넣지 않는다. 바로 쓰는 경품이 아니면 인원을 2할로, 좁은 칸에서 두 줄을 넘는 이름은 9할로 친다.
 * 끝나는 것이 모자라면 쉽지 않은 것도 뒤에 붙인다 (다 완료해도 비지 않게).
 * 보는 사람에 따라 빼고 돌리는 일(찜·완료·지난번에 본 것)은 components/PicksShuffle.astro 의 window.pickTurn 한곳에서 한다.
 */
function choose(): Record<keyof typeof ROOM, EventItem[]> {
  const pool = ACTIVE_ITEMS.filter((it) => isEasy(it) && allowed(it));
  const day = (it: EventItem) => addedDate(it) ?? '';
  const tomorrow = addDaysISO(BUILD_DATE, 1);
  const stage = (it: EventItem) => (tier(it) > 2 ? 2 : Number(day(it) < addDaysISO(BUILD_DATE, -2)));
  const from: Record<keyof typeof ROOM, EventItem[]> = {
    many: [...pool].sort(good),
    today: pool.filter((it) => it.deadline === BUILD_DATE).sort(good),
    tomorrow: pool.filter((it) => it.deadline === tomorrow).sort(good),
    fresh: pool.filter((it) => day(it) >= addDaysISO(BUILD_DATE, tier(it) > 2 ? -2 : -4)).sort((a, b) => place(a) - place(b) || stage(a) - stage(b) || tier(a) - tier(b) || day(b).localeCompare(day(a)) || good(a, b)),
  };
  const used = new Set<number>();
  const out: Record<keyof typeof ROOM, EventItem[]> = { many: [], today: [], tomorrow: [], fresh: [] };
  const take = (kind: keyof typeof ROOM) => {
    if (out[kind].length >= ROOM[kind]) return;
    const left = from[kind].filter((it) => !used.has(it.id));
    const next = left.find((it) => !out[kind].some((x) => x.org === it.org)) ?? left[0];
    if (!next) return;
    used.add(next.id);
    out[kind].push(next);
  };
  for (let i = 0; i < 9; i++) (['many', 'today', 'fresh'] as const).forEach(take);
  for (let i = 0; i < 9; i++) take('tomorrow');
  // 고른 것은 간단한 것부터, 적힌 인원이 많은 순서로 보인다 (인원이 안 적힌 것은 뒤)
  const shown = (it: EventItem) => {
    const part = splitReward(shortReward(it.reward));
    return phoneName(part.name).endsWith(' 등') ? 0 : Number(part.people.replace(/\D/g, ''));
  };
  for (const list of Object.values(out)) list.sort((a, b) => place(a) - place(b) || (list === out.fresh ? stage(a) - stage(b) : 0) || tier(a) - tier(b) || simple(b) - simple(a) || free(b) - free(a) || shown(b) - shown(a));
  for (const [kind, date] of [['today', BUILD_DATE], ['tomorrow', tomorrow]] as const) {
    const rest = ACTIVE_ITEMS.filter((it) => it.deadline === date && !isClosed(it) && !isLocalVoucher(it) && !forSomeOnly(it) && !used.has(it.id)).sort((a, b) => foreignKey(a) - foreignKey(b) || sns(a) - sns(b) || SORTERS.best(a, b));
    for (const it of rest.slice(0, ROOM[kind] - out[kind].length)) {
      used.add(it.id);
      out[kind].push(it);
    }
  }
  return out;
}

const chosen = choose();
/** 갈래별 추천. closing 은 오늘 끝나는 것 뒤에 내일 끝나는 것 */
export const PICKS = { many: chosen.many, closing: [...chosen.today, ...chosen.tomorrow], fresh: chosen.fresh };

/** 첫 화면·퀴즈의 추천: 세 갈래에서 한 건씩 번갈아. 첫 화면 목록 맨 앞에 보이는 것은 뒤로 보내 같은 것이 위아래로 겹치지 않게 한다 */
export function homePicks(): Pick[] {
  const label = { many: '가장 쉬워요', closing: '오늘 끝나요', fresh: '새로 왔어요' };
  const top = new Set(HOME_ITEMS.slice(0, 8));
  // 끝나는 것은 날짜가 먼저다 (오늘 것 뒤에 내일 것)
  const back = (list: EventItem[]) => [...list].sort((a, b) => Number(top.has(a)) - Number(top.has(b)));
  const lists = { many: back(PICKS.many), closing: [...back(chosen.today), ...back(chosen.tomorrow)], fresh: back(PICKS.fresh) };
  const out: Pick[] = [];
  for (let i = 0; i < lists.closing.length; i++) {
    for (const kind of ['many', 'closing', 'fresh'] as const) {
      const item = lists[kind][i];
      if (item) out.push({ item, label: kind === 'closing' && item.deadline > BUILD_DATE ? '내일 끝나요' : label[kind] });
    }
  }
  return out;
}
