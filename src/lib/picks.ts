import { ACTIVE_ITEMS, BUILD_DATE, HOME_ITEMS, addDaysISO, SORTERS, channelOf, formatMonthDay, hasAnswer, isClosed, isLocalVoucher, parseHint, rewardValue, type EventItem } from './events';
import { POPULAR_IDS } from './popular';
import { prizeOf, splitReward } from './prize';
import { phoneName } from './prizePic';
import { bansAutomation, isEasy, missingInfo, steps } from './participation.mjs';

/**
 * 「오늘의 추천」 — 고른 이유가 서로 다른 세 가지를 뽑고, 이유와 참여 팁을 붙인다.
 * 이유와 팁은 이벤트 데이터에 적힌 것(로그인 여부 · 할 일 · 당첨 인원 · 금액 · 마감)만으로 만든다. 당첨 확률 같은 짐작은 쓰지 않는다.
 */
export interface Pick {
  item: EventItem;
  label: string;
  why: string;
  tip: string;
}

const winners = (it: EventItem) => Math.max(0, ...[...it.reward.matchAll(/(\d[\d,]*)\s*명/g)].map((m) => Number(m[1].replace(/,/g, ''))));
/** 당첨 인원이 한 번만 적힌 것만 「○명을 뽑습니다」라고 쓴다 (경품이 여러 가지면 합계를 잘못 말하게 된다) */
const onlyWinners = (it: EventItem) => ((it.reward.match(/\d[\d,]*\s*명/g) ?? []).length === 1 ? winners(it) : 0);
const isInvite = (it: EventItem) => /시사회|초대권|공연|관람/.test(it.title + it.reward);
export const realAnswer = (it: EventItem): string => parseHint(it).answer;
/** 「주최사 · 제목」. 제목에 주최사 이름이 이미 있으면 제목만 */
export function orgAndTitle(it: EventItem): string {
  const known = it.org.split(/[()]/).map((s) => s.trim()).some((s) => s.length >= 2 && it.title.includes(s));
  return known || !it.org ? it.title : `${it.org} · ${it.title}`;
}
/**
 * 좁은 칸에 쓰는 경품 이름. 경품이 여러 가지로 길면 「○명」으로 끝나는 앞쪽 경품까지만 쓰고 「외」를 붙인다.
 * 경품 하나가 끝나는 자리를 알 수 없으면 줄이지 않는다 (「신세계백화점·이마트 상품권」을 가운데서 끊지 않게).
 */
export function shortReward(reward: string, max = 24): string {
  if (reward.length <= max) return reward;
  const ends = [...reward.matchAll(/명\)?(?=\s*[·,+/]\s*\S)/g)].map((m) => m.index + m[0].length).filter((n) => !/\([^)]*$/.test(reward.slice(0, n)));
  const cut = ends.filter((n) => n <= max).at(-1) ?? ends[0];
  return cut ? `${reward.slice(0, cut)} 외` : reward;
}
const has = (it: EventItem, ...tags: string[]) => tags.some((t) => it.tags.includes(t));

function whyOf(it: EventItem): string {
  const list = steps(it);
  const todo = list.join('·');
  const login = has(it, '무로그인') ? '로그인 없이 ' : '';
  const how = list.length === 1 ? `${login}${todo}만 하면 됩니다` : todo ? `${login}${todo}까지 하면 됩니다` : '';
  const n = onlyWinners(it);
  // 날이 바뀌어도 틀리지 않게 「오늘」 대신 날짜로 적는다 (남은 날은 배지가 보여 준다)
  const when = `${formatMonthDay(it.deadline)}까지입니다`;
  return [how, n >= 2 ? `${n.toLocaleString('ko-KR')}명을 뽑고 ${when}` : when].filter(Boolean).join('. ') + '.';
}

function tipOf(it: EventItem): string {
  const answer = realAnswer(it);
  if (answer && answer.length <= 40) return `정답은 「${answer}」입니다. 문제가 바뀌었을 수 있으니 원문과 한 번 맞춰 보세요.`;
  if (isInvite(it)) return '당첨되면 정해진 날짜와 장소에 직접 가야 합니다. 일정부터 확인하세요.';
  if (/체험단|서평단/.test(it.title + it.reward)) return '당첨된 뒤 후기를 올려야 합니다. 후기 기한과 조건을 먼저 보세요.';
  if (has(it, '캡처')) return '구독·좋아요 화면을 캡처해 두세요. 응모할 때 함께 내야 합니다.';
  if (has(it, '폼제출', '네이버폼', '구글폼', '설문')) return '경품을 받을 연락처를 맞게 적었는지 내기 전에 한 번 더 확인하세요.';
  if (channelOf(it) === 'insta') return '비공개 계정이면 참여가 확인되지 않을 수 있습니다. 공개로 바꿔 두고 참여하세요.';
  if (channelOf(it) === 'youtube') return '당첨 안내가 댓글로 올 수 있으니 발표일에 내 댓글을 확인하세요.';
  return '참여만 하고 나오지 말고, 경품 응모란이나 연락처 칸이 따로 있는지 확인하세요.';
}

/** 진행 중이고 경품·방법이 분명한 것 가운데 세 가지를 고른다. 고를 것이 모자라면 있는 만큼만 */
export function pickThree(items: EventItem[]): Pick[] {
  const pool = items.filter((it) => !isClosed(it) && !isLocalVoucher(it) && !missingInfo(it) && !bansAutomation(it) && !has(it, '복잡')).sort(SORTERS.best);
  const out: Pick[] = [];
  const take = (label: string, it: EventItem | undefined) => {
    if (it) out.push({ item: it, label, why: whyOf(it), tip: tipOf(it) });
  };
  const rest = () => pool.filter((it) => !out.some((p) => p.item.id === it.id || p.item.org === it.org || (isInvite(p.item) && isInvite(it))));
  const top = (list: EventItem[], score: (it: EventItem) => number) => [...list].filter((it) => score(it) > 0).sort((a, b) => score(b) - score(a))[0];
  take('가장 간단한 것', rest().find((it) => isEasy(it)) ?? rest()[0]);
  take('많이 뽑는 것', top(rest().filter((it) => !hasAnswer(it) || isEasy(it)), (it) => (winners(it) >= 30 ? winners(it) : 0)));
  take('경품이 큰 것', top(rest(), (it) => rewardValue(it.reward)));
  for (const it of rest()) {
    if (out.length >= 3) break;
    take('함께 볼 만한 것', it);
  }
  return out;
}

/**
 * 홈의 추천 — 다섯 항목에서 두 건씩, 마감이 가까운 것은 오늘·내일·모레 한 건씩. 첫 바퀴(항목마다 한 건) 다음에 둘째 바퀴가 온다.
 * 순서를 섞어 세 건씩 보여 준다 (components/PicksShuffle.astro).
 * 그 지역에서만 쓰는 상품권은 넣지 않는다. 당첨 인원이 적힌 것만, 많이 뽑는 것부터 쓴다. 주최사끼리, 그리고 목록 앞쪽(skip)과도 겹치지 않는다.
 * @param popular 여러 사람이 본 이벤트 번호, 원문까지 간 비율이 높은 순 (src/lib/popular.ts)
 */
export function pickHome(items: EventItem[], skip: EventItem[], popular: number[]): Pick[] {
  const hidden = new Set(skip.map((it) => it.id));
  const pool = items.filter((it) => !hidden.has(it.id) && !isClosed(it) && !isLocalVoucher(it) && !missingInfo(it) && !bansAutomation(it) && !has(it, '복잡')).sort(SORTERS.best);
  const out: Pick[] = [];
  const seen = new Map(popular.map((id, i) => [id, i]));
  /** 티켓에 적히는 당첨 인원 */
  const people = (it: EventItem) => Number(splitReward(shortReward(it.reward)).people.match(/\d[\d,]*/)?.[0].replace(/,/g, '') ?? 0);
  const first = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  const kinds: [string, (list: EventItem[], round: number) => EventItem[]][] = [
    ['자주 봤어요', (l) => l.filter((it) => seen.has(it.id)).sort((a, b) => seen.get(a.id)! - seen.get(b.id)!)],
    // 정말 그날 끝나는 것만. 자정이 지나면 PicksShuffle.astro 가 말을 고친다
    ['끝나요', (l, round) => l.filter((it) => isEasy(it) && it.deadline === addDaysISO(BUILD_DATE, round))],
    ['많이 뽑아요', (l) => l.filter((it) => isEasy(it)).sort((a, b) => people(b) - people(a))],
    ['새로 왔어요', (l) => l.filter((it) => isEasy(it)).sort((a, b) => first(b.added ?? '', a.added ?? ''))],
    ['가입 없어요', (l) => l.filter((it) => has(it, '무로그인'))],
  ];
  for (let round = 0; round < 3; round++) {
    for (const [kind, choose] of kinds) {
      const ending = kind === '끝나요';
      if (round === 2 && !ending) continue;
      const label = ending ? `${['오늘', '내일', '모레'][round]} 끝나요` : kind;
      const rest = pool.filter((it) => !out.some((p) => p.item.id === it.id || p.item.org === it.org));
      // 기프티콘·네이버페이·모바일 상품권처럼 누구나 바로 쓰는 경품에서 먼저 고른다. 많이 뽑는 것이 없는 항목만 기준을 낮춘다
      const usable = rest.filter((x) => ['coffee', 'pay', 'voucher', 'food'].includes(prizeOf(x.reward)));
      // 폰의 좁은 칸에서 두 줄 안에 들어가는 이름부터 (이름이 길면 칸 높이가 달라진다)
      const fits = (l: EventItem[]) => l.filter((x) => phoneName(splitReward(shortReward(x.reward)).name).length <= 15);
      // 「끝나요」는 누구나 쓰는 경품이 없는 날이면 그 자리를 건너뛴다
      const it = (ending ? [fits(usable), usable] : [fits(usable), fits(rest), usable, rest]).flatMap((list) => [50, 30, 10].map((min) => choose(list.filter((x) => people(x) >= min), round)[0])).find(Boolean);
      if (it) out.push({ item: it, label, why: whyOf(it), tip: tipOf(it) });
    }
  }
  return out;
}

/** 홈에 나오는 것과 똑같은 추천 — 퀴즈 화면처럼 다른 곳에서도 같은 것을 보여 준다 */
export const homePicks = (): Pick[] => pickHome(ACTIVE_ITEMS, HOME_ITEMS.slice(0, 8), POPULAR_IDS);
