import type { EventItem } from './events';

/**
 * 경품 종류 — PC 이벤트 줄의 그림·색과 메인 왼쪽의 「경품별 보기」에 쓴다.
 * 경품 문구에서 가장 먼저 나오는 낱말로 정한다 (「커피 기프티콘」은 커피, 「신세계 상품권」은 상품권).
 */
export const PRIZES = [
  { key: 'coffee', label: '커피·음료' },
  { key: 'pay', label: '네이버페이·현금' },
  { key: 'voucher', label: '상품권·기프티콘' },
  { key: 'food', label: '패스트푸드·간식' },
  { key: 'tech', label: '가전·디지털' },
  { key: 'other', label: '기타 경품' },
] as const;
export type PrizeKey = (typeof PRIZES)[number]['key'];

const WORDS: [PrizeKey, RegExp][] = [
  ['coffee', /커피|아메리카노|라떼|스타벅스|스벅|투썸|메가MGC|컴포즈|빽다방|이디야|음료|카페(?!모카롤)/],
  ['pay', /네이버\s?페이|N\s?페이|NPay|카카오페이|페이\s?포인트|포인트|현금|상금/i],
  ['voucher', /상품권|기프티콘|기프트\s?카드|기프트콘|온누리|모바일\s?쿠폰|금액권|올리브영|편의점|CU|GS25|배달의민족|배민/],
  ['food', /치킨|돈까스|돈가스|피자|버거|케이크|베이커리|파리바게|뚜레쥬르|아이스크림|배스킨|도넛|도너츠|한우|떡볶이|과자|간식|토스트|맥도날드|롯데리아|맘스터치|홍루이젠|그릭|(?<!네)스프(?!레소)|빵|쌀|식사권|BBQ|BHC|교촌|굽네|김치|과일|세트\s?메뉴/i],
  ['tech', /워치|버즈|에어팟|아이패드|아이폰|맥북|노트북|갤럭시|태블릿|키보드|마우스|다이슨|닌텐도|스피커|카메라|SSD|청소기|공기청정|이어폰|헤드폰|모니터|TV|드라이기|에어랩/i],
];

export function prizeOf(reward: string): PrizeKey {
  let best: PrizeKey = 'other';
  let at = Infinity;
  for (const [key, re] of WORDS) {
    const i = reward.search(re);
    if (i >= 0 && i < at) [best, at] = [key, i];
  }
  return best;
}
/** 문구에 나오는 경품 종류 전부 — 경품별로 고를 때는 둘째 경품도 찾게 한다 */
export function prizesOf(it: EventItem): PrizeKey[] {
  const all = WORDS.filter(([, re]) => re.test(it.reward)).map(([k]) => k);
  return all.length ? all : ['other'];
}

/** 「커피쿠폰 5,000원 (100명)」 → 이름과 인원. 인원이 끝에 한 번만 적힌 것만 나눈다 */
export function splitReward(reward: string): { name: string; people: string; open: string; close: string } {
  const m = reward.match(/^(.*?)(\s*(?:[×x]\s*)?\(?)((?:총\s*)?\d[\d,]*(?:\s*~\s*\d[\d,]*)?\s*명)(\)?)$/);
  if (!m || !m[1].trim() || /\d\s*명|\d\s*등|참가상/.test(m[1]) || m[2].includes('(') !== Boolean(m[4])) return { name: reward, people: '', open: '', close: '' };
  return { name: m[1], people: m[3], open: m[2], close: m[4] };
}
