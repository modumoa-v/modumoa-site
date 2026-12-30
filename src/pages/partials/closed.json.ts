import type { APIRoute } from 'astro';
import { CARD_PLATFORM_TAGS, PAGE_ITEMS, formatDateShort, isClosed, shortSteps } from '../../lib/events';
import { displayTitle } from '../../lib/display';
import { prizeOf, splitReward } from '../../lib/prize';
import { wideName } from '../../lib/prizePic';

/** 메인 검색이 찾는 끝난 이벤트 (마감 뒤 30일까지). 검색할 때 한 번만 받는다 (pages/index.astro) */
export const GET: APIRoute = () =>
  new Response(
    JSON.stringify(
      PAGE_ITEMS.filter((it) => isClosed(it) && !it.same)
        .sort((a, b) => b.deadline.localeCompare(a.deadline) || b.id - a.id)
        .map((it) => {
          const { name, people } = splitReward(it.reward);
          return [it.id, it.org, displayTitle(it.title, it.org), wideName(name), people, it.deadline, formatDateShort(it.deadline), prizeOf(it.reward), shortSteps(it), CARD_PLATFORM_TAGS.find((t) => it.tags.includes(t)) ?? '홈페이지'];
        }),
    ),
    { headers: { 'content-type': 'application/json; charset=utf-8' } },
  );
