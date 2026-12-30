import { picOf } from './prizePic';

/** 「오늘의 정리」 PC 큰 티켓의 그림 (src/assets/daily). 제목에 처음 나오는 경품에 맞는 것을 고르고, 맞는 것이 없으면 선물 상자 */
const FILES = import.meta.glob<string>('../assets/daily/*.svg', { query: '?raw', import: 'default', eager: true });
/** 그림이 따로 없는 경품은 가까운 것으로 */
const KIN: Record<string, string> = {
  icecoffee: 'coffee', coffeemachine: 'coffee', juice: 'coffee', tea: 'coffee', drink: 'coffee', mug: 'coffee', tumbler: 'coffee',
  bread: 'cake', donut: 'cake', chocolate: 'cake', delivery: 'chicken', pizza: 'burger', sandwich: 'burger', snack: 'burger',
  department: 'giftcard', coupon: 'giftcard', convenience: 'giftcard', movie: 'giftcard', ticket: 'giftcard', cash: 'pay', point: 'pay', gold: 'pay', phone: 'pay',
};

export function dailyArt(title: string): string {
  const name = picOf(title);
  const file = (n: string) => FILES[`../assets/daily/${n}.svg`];
  return file(KIN[name] ?? name) ?? file('giftbox') ?? file('icecream');
}
/** 폰 「오늘의 정리」의 가이드 그림: 글마다 하나 (src/assets/guide/글이름.svg). 아직 없는 글은 묶음의 그림을 쓴다 */
const GUIDES = import.meta.glob<string>('../assets/guide/*.svg', { query: '?raw', import: 'default', eager: true });
export const guidePic = (id: string, category: string): string => GUIDES[`../assets/guide/${id}.svg`] ?? guideArt(category);
/** 가이드 티켓의 그림은 묶음마다 하나 */
export const guideArt = (category: string): string => FILES[`../assets/daily/${{ '지원금·환급': 'wallet', '돈 관리': 'wallet', '당첨된 뒤': 'giftcard' }[category] ?? 'giftbox'}.svg`] ?? '';
