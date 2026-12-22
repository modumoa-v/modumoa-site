import { SORTERS, channelOf, formatMonthDay, hasAnswer, isClosed, parseHint, rewardValue, type EventItem } from './events';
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
/** 정답 자리에 적힌 것이 실제 답인지 — 「정답 정보 확보」 같은 안내 문구는 답이 아니다 */
export const realAnswer = (it: EventItem): string => {
  const { answer } = parseHint(it);
  return /정보\s*확보|확인\s*(?:중|필요)|추후|미정/.test(answer) ? '' : answer;
};
/** 「주최사 · 제목」. 제목에 주최사 이름이 이미 있으면 제목만 */
export function orgAndTitle(it: EventItem): string {
  const known = it.org.split(/[()]/).map((s) => s.trim()).some((s) => s.length >= 2 && it.title.includes(s));
  return known || !it.org ? it.title : `${it.org} · ${it.title}`;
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
  const pool = items.filter((it) => !isClosed(it) && !missingInfo(it) && !bansAutomation(it) && !has(it, '복잡')).sort(SORTERS.best);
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
 * 홈 목록 위의 추천 세 줄. 목록이 이미 「쉽고 마감이 가까운 것」부터 나오므로, 목록 앞쪽(skip)에 없는 것 가운데
 * 고를 이유가 다른 것 — 많이 뽑는 것 · 경품이 큰 것 · 정답을 아는 퀴즈 — 을 하나씩 뽑는다.
 */
export function pickHome(items: EventItem[], skip: EventItem[]): Pick[] {
  const hidden = new Set(skip.map((it) => it.id));
  const pool = items.filter((it) => !hidden.has(it.id) && !isClosed(it) && !missingInfo(it) && !bansAutomation(it) && !has(it, '복잡')).sort(SORTERS.best);
  const out: Pick[] = [];
  const rest = () => pool.filter((it) => !out.some((p) => p.item.id === it.id || p.item.org === it.org));
  const top = (score: (it: EventItem) => number) => rest().filter((it) => score(it) > 0).sort((a, b) => score(b) - score(a))[0];
  const take = (label: string, it: EventItem | undefined) => {
    if (it) out.push({ item: it, label, why: whyOf(it), tip: tipOf(it) });
  };
  take('많이 뽑아요', top((it) => (onlyWinners(it) >= 30 ? onlyWinners(it) : 0)));
  take('경품이 커요', top((it) => rewardValue(it.reward)));
  take('정답 있어요', rest().find((it) => realAnswer(it) !== ''));
  return out;
}
