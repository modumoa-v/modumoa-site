import type { APIRoute } from 'astro';
import { PAGE_ITEMS, stepText } from '../../lib/events';
import { splitReward } from '../../lib/prize';
import { keepDot, phoneName, phoneOrg, picOf } from '../../lib/prizePic';

/** 「찜·완료」 화면이 찜·완료한 이벤트의 제목과 날짜를 찾는 데 쓰는 가벼운 목록. pic 부터는 폰 티켓에 적는 짧은 말 (EventCard 와 같다) */
export const GET: APIRoute = () => {
  const lite = PAGE_ITEMS.map((it) => {
    const { id, title, org, reward, deadline, announce } = it;
    const { name, people } = splitReward(reward);
    const steps = (stepText(it) || it.category).split('·');
    return {
      id, title, org, reward, deadline, announce,
      pic: picOf(reward),
      name: keepDot(phoneName(name)),
      ...(people && { people }),
      ...(phoneOrg(org) !== org && { by: phoneOrg(org) }),
      how: steps.length > 1 ? `${steps[0]} 외 ${steps.length - 1}` : steps[0],
    };
  });
  return new Response(JSON.stringify(lite), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
};
