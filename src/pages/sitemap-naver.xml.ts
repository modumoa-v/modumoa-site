import type { APIRoute } from 'astro';
import { PAGE_ITEMS, isIndexable } from '../lib/events';

/**
 * 네이버에만 내는 사이트맵 — 열려 있는 이벤트 상세 전부.
 * 기본 사이트맵(astro.config.mjs)은 구글에 여는 상세만 담아 네이버가 나머지를 알 길이 없다. 구글에는 이 주소를 내지 않는다(robots.txt 에도 적지 않는다).
 */
export const GET: APIRoute = ({ site }) => {
  const urls = PAGE_ITEMS.filter(isIndexable).map((it) => `<url><loc>${new URL(`/deal/${it.id}/`, site)}</loc></url>`);
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
};
