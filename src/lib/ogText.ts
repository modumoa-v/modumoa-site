/**
 * 이벤트 상세를 카카오톡 등으로 보냈을 때 뜨는 카드의 글자. 검색용 제목·설명(deal-seo.ts)과는 따로 둔다.
 *   제목  스타벅스 5,000원 쿠폰 · 80명
 *   설명  농림식품기술기획평가원 · 1월 4일 마감 · 네이버폼
 */
import { displayTitle } from './display';
import { PLATFORMS, formatMonthDay, isOpenEnded, platformKeys, type EventItem } from './events';
import { splitReward } from './prize';
import { phoneName, phoneOrg, picOf } from './prizePic';

export interface DealShare {
  title: string;
  description: string;
  /** 그림에 크게 적는 말: 경품 이름. 경품이 무엇인지 모르면 이벤트 이름 */
  name: string;
  people: string;
  org: string;
  pic: string;
}

/** 자료에 섞여 온 수집 시각(「12-15 18:13 부산관광공사」)과 계정 이름(「@much.korea」)을 떼고 짧게 적는다 */
const orgOf = (org: string): string => phoneOrg(org.replace(/^\d{1,2}-\d{1,2} \d{1,2}:\d{2}\s+/, '').replace(/(\S)\s+@\S+$/, '$1').trim());

/** 상표 뒤에 숫자 하나만 남은 이름(「스타벅스 5」)은 자료가 잘린 것이라 숫자를 뗀다 */
const CUT_NUMBER = /^(스타벅스|메가커피|올리브영(?: 기프트카드)?|네이버페이) \d$/;

const COUNT = String.raw`(?<![\d,])(?:총\s*)?\d[\d,]*(?:\s*~\s*\d[\d,]*)?\s*명`;
const tidy = (s: string): string => s.replace(/\([^)]*(\)|$)/g, ' ').replace(/…|추첨·인원 미표기/g, ' ').replace(/\s+/g, ' ').replace(/ (?=[·,])/g, '').replace(/[\s=+·,:/]+$/, '').trim();

/** 첫 경품과 인원. 뒤에 다른 경품이 더 있으면 「등」을 붙이고, 인원은 어느 경품의 것인지 분명할 때만 적는다 */
function firstPrize(reward: string): { name: string; people: string } {
  const text = reward.replace(new RegExp(`^(?:총|일일|매일)\\s*\\d[\\d,]*\\s*명\\s*[:—–-]\\s*`), '');
  const whole = splitReward(text);
  const all = tidy(whole.name);
  // 인원이 한 번만 적힌 경품
  if (whole.people && all.length <= 26 && !/=\s*$/.test(whole.name)) {
    const mixed = /[·,/]/.test(all) && !whole.open.includes('(');
    return { name: all.replace(/ 각$/, ''), people: mixed ? '' : `${/ 각$/.test(all) ? '각 ' : ''}${whole.people}` };
  }
  // 「○○ 30명 · △△ 20명」 — 첫 인원 앞까지가 한 경품이다
  const m = text.match(new RegExp(`^(.+?)\\s*\\(?(${COUNT})(.*)$`));
  if (m && !whole.people) {
    const head = tidy(m[1]);
    const more = /[가-힣A-Za-z]{2}/.test(m[3].replace(/\([^)]*(\)|$)/g, '').replace(/추첨|증정|선착순|[\d,]+\s*명/g, ''));
    if (head.length <= 26) return more ? { name: `${head} 등`, people: '' } : { name: head, people: /=|\d\s*명/.test(m[3]) ? '' : m[2] };
  }
  if (all.length <= 26 && !/=\s*$/.test(whole.name)) return { name: all, people: whole.people };
  const cut = phoneName(all).replace(/ \d+ 등$/, ' 등');
  const more = cut.endsWith(' 등') && cut !== all;
  return { name: cut, people: more && !whole.open.includes('(') ? '' : whole.people };
}

export function dealShare(it: EventItem): DealShare {
  const first = firstPrize(it.reward);
  const name = first.name.replace(CUT_NUMBER, '$1');
  // 「추첨 선물」「4,400명 추첨」처럼 무엇을 주는지 없는 자료는 이벤트 이름을 적는다
  const known = !/구독·좋아요|폼 남음|공지에? 없음|확인 필요|교차확인|시상 없음|^품목|^\d등( 등)?$/.test(name) && !(name.length <= 5 && name.endsWith(' 등') && picOf(name) === 'giftset') && name.replace(/추첨|선물|경품|인원|미표기|증정|기념품|\d[\d,]*\s*명|[\s·]/g, '').length > 0;
  const event = displayTitle(it.title, it.org).replace(/^\([^)]*\)|\([^)]*\)$/g, ' ').replace(/[「」『』]/g, ' ').replace(/\s+/g, ' ').trim();
  const count = known ? first.people.replace(/^총\s*/, '').replace(/(\d)\s+명/, '$1명') : '';
  const org = orgOf(it.org);
  const platform = PLATFORMS.find((p) => p.key === platformKeys(it)[0])?.label;
  return {
    title: [known ? name : event, count].filter(Boolean).join(' · '),
    description: [org, isOpenEnded(it.deadline) ? '선착순' : `${formatMonthDay(it.deadline)} 마감`, platform].filter(Boolean).join(' · '),
    name: known ? name : event,
    people: count,
    org,
    pic: picOf(it.reward),
  };
}
