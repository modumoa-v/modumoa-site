import { ACTIVE_ITEMS, BUILD_DATE, HOME_ITEMS, SORTERS, addDaysISO, addedDate, easyWinners, forSomeOnly, isClosed, isLocalVoucher, parseHint, winnersOf, type EventItem } from './events';
import { prizeOf, splitReward } from './prize';
import { phoneName } from './prizePic';
import { bansAutomation, isEasy, missingInfo } from './participation.mjs';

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

/**
 * 추천 세 갈래 — 쉬운 것(간단·쉬움)만. 어느 갈래든 간단한 것 먼저, 그다음 많이 뽑는 것.
 *   많이 뽑아요  쌓인 것 전체에서
 *   오늘 끝나요  오늘 마감 가운데. 자정이 지나면 내일 것이 이 자리에 온다 (말은 PicksShuffle.astro 가 고친다)
 *   새로 왔어요  오늘 올라온 것 가운데. 모자라면 그 전날 것
 * 한 번씩 돌아가며 고르고, 한 이벤트는 한 번만 나온다. 뒤의 것은 완료한 것 대신 채운다.
 * 그 지역에서만 쓰는 상품권과 어떤 사람 전용인 것은 넣지 않는다. 누구나 바로 쓰는 경품(커피·네이버페이·상품권·간식)이 아니면 인원을 2할로, 좁은 칸에서 두 줄을 넘는 이름은 9할로 친다.
 * 같은 주최사는 한 갈래에 한 번만.
 * @param rounds 갈래마다 고르는 수
 * @param skip 같은 화면에 이미 나오는 것
 * @param even 갈래마다 꼭 같은 수를 고를지. 아니면(홈) 끝나는 것과 새로 온 것 가운데 간단한 것이 없을 때 그 자리를 「많이 뽑아요」로 돌린다
 */
export function pickBest(rounds: number, skip: EventItem[] = [], even = true): Pick[] {
  const used = new Set(skip.map((it) => it.id));
  const pool = ACTIVE_ITEMS.filter((it) => !isClosed(it) && isEasy(it) && !isLocalVoucher(it) && !/전용/.test(it.reward) && !forSomeOnly(it) && !missingInfo(it) && !bansAutomation(it));
  const usable = (it: EventItem) => ['coffee', 'pay', 'voucher', 'food'].includes(prizeOf(it.reward));
  const fits = (it: EventItem) => phoneName(splitReward(shortReward(it.reward)).name).length <= 15;
  // 이름 옆에 적히는 인원이 있을 때만 센다 (상이 여럿이면 뒤의 인원이 앞에 적힌 경품의 것처럼 보인다)
  const people = (it: EventItem) => (splitReward(shortReward(it.reward)).people ? easyWinners(it) : 0);
  const score = (it: EventItem) => people(it) * (usable(it) ? 1 : 0.2) * (fits(it) ? 1 : 0.9);
  const many = (a: EventItem, b: EventItem) => score(b) - score(a) || Number(usable(b)) - Number(usable(a)) || SORTERS.best(a, b);
  const simple = (it: EventItem) => Number(it.tags.includes('간단'));
  const good = (a: EventItem, b: EventItem) => simple(b) - simple(a) || many(a, b);
  const day = (it: EventItem) => addedDate(it) ?? '';
  const later = (a: string, b: string) => (a < b ? 1 : a > b ? -1 : 0);
  const ending = [0, 1, 2].flatMap((n) => pool.filter((it) => it.deadline === addDaysISO(BUILD_DATE, n)).sort(good));
  const kinds: [string, EventItem[]][] = [
    ['많이 뽑아요', [...pool].sort(good)],
    ['끝나요', ending],
    ['새로 왔어요', [...pool].sort((a, b) => later(day(a), day(b)) || good(a, b))],
  ];
  // 홈은 되도록 「간단」으로만 채운다. 어느 갈래든 바로 쓰는 경품을 20명 이상에게 줄 때만 올린다.
  // 간단한 것이 모자랄 때만, 바로 쓰는 경품을 50명 이상에게 주는 쉬운 것을 뒤에 붙인다
  const worth = (it: EventItem) => simple(it) > 0 && usable(it) && people(it) > 0 && winnersOf(it) >= 20;
  if (!even) {
    kinds[0]![1] = kinds[0]![1].filter((it) => worth(it) || (usable(it) && people(it) >= 50));
    kinds[1]![1] = ending.filter(worth);
    kinds[2]![1] = kinds[2]![1].filter((it) => worth(it) && day(it) >= addDaysISO(BUILD_DATE, -1));
  }
  const out: Pick[] = [];
  for (let i = 0; i < rounds; i++) {
    for (let [kind, list] of kinds) {
      if (!even && !list.some((x) => !used.has(x.id))) [kind, list] = kinds[0]!;
      // 끝나는 것의 마지막 자리는 내일 것으로 둔다 (자정이 지나고 새로 빌드하기 전까지 보일 것)
      const last = kind === '끝나요' && i === rounds - 1;
      const orgs = out.filter((p) => (kind === '끝나요' ? p.label.endsWith(kind) : p.label === kind)).map((p) => p.item.org);
      const free = list.filter((x) => !used.has(x.id));
      const other = free.filter((x) => !orgs.includes(x.org));
      const it = other.find((x) => !last || x.deadline > BUILD_DATE) ?? other[0] ?? free[0];
      if (!it) continue;
      used.add(it.id);
      const left = [0, 1, 2].find((n) => it.deadline === addDaysISO(BUILD_DATE, n)) ?? 0;
      out.push({ item: it, label: kind === '끝나요' ? `${['오늘', '내일', '모레'][left]} 끝나요` : kind });
    }
  }
  // 고른 것은 간단한 것부터, 적힌 인원이 많은 순서로 보인다 (인원이 안 적힌 것은 뒤). 전날 올라온 것은 오늘 것 뒤에 그대로 둔다
  const shown = (it: EventItem) => {
    const part = splitReward(shortReward(it.reward));
    return phoneName(part.name).endsWith(' 등') ? 0 : Number(part.people.replace(/\D/g, ''));
  };
  const group = (p: Pick) => p.label + (p.label === '새로 왔어요' ? day(p.item) : '');
  const sorted = new Map<string, Pick[]>();
  for (const p of out) sorted.set(group(p), [...(sorted.get(group(p)) ?? []), p]);
  for (const list of sorted.values()) list.sort((a, b) => simple(b.item) - simple(a.item) || shown(b.item) - shown(a.item));
  return out.map((p) => sorted.get(group(p))!.shift()!);
}

/** 홈에 나오는 추천. 목록 맨 앞에 보이는 것과 겹치지 않는다 — 퀴즈 화면처럼 다른 곳에서도 같은 것을 보여 준다 */
export const homePicks = (): Pick[] => pickBest(4, HOME_ITEMS.slice(0, 8), false);
