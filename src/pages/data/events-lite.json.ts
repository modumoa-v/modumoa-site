import type { APIRoute } from 'astro';
import { PAGE_ITEMS } from '../../lib/events';

/** 「찜·완료」 화면이 찜·완료한 이벤트의 제목과 날짜를 찾는 데 쓰는 가벼운 목록 */
export const GET: APIRoute = () => {
  const lite = PAGE_ITEMS.map(({ id, title, org, reward, deadline, announce }) => ({ id, title, org, reward, deadline, announce }));
  return new Response(JSON.stringify(lite), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
};
