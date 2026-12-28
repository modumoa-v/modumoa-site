import rss from '@astrojs/rss';
import type { APIRoute } from 'astro';
import { dailyPosts, dailyTime, dropGone, guidePosts, markGone } from '../lib/content';
import { SITE } from '../lib/site';
import { kstIso } from '../lib/seo';

/**
 * 글 본문 전체 (content:encoded). 네이버는 피드의 글마다 본문을 모두 넣어 달라고 안내한다.
 * https://searchadvisor.naver.com/guide/request-feed
 * 피드를 읽는 곳에서도 링크가 열리게 사이트 안 주소는 전체 주소로 바꾼다.
 */
const fullText = (html: string | undefined, site: URL, link: string) =>
  html && dropGone(markGone(html)).replace(/\b(href|src)="(\/(?!\/)|#)/g, (_, attr: string, start: string) => `${attr}="${new URL(start === '#' ? link : '/', site).href}${start === '#' ? '#' : ''}`);

/** 「오늘의 정리」 새 글과 가이드(샘플 제외)를 묶은 피드 */
export const GET: APIRoute = async (context) => {
  const daily = (await dailyPosts()).slice(0, 40).map((p) => ({
    title: p.data.title,
    description: p.data.description,
    link: `/daily/${p.id}/`,
    content: fullText(p.rendered?.html, context.site!, `/daily/${p.id}/`),
    pubDate: new Date(kstIso(p.data.date, dailyTime(p))),
  }));
  const guides = (await guidePosts())
    .filter((g) => !g.data.sample)
    .map((g) => ({
      title: g.data.title,
      description: g.data.description,
      link: `/guides/${g.id}/`,
      content: fullText(g.rendered?.html, context.site!, `/guides/${g.id}/`),
      pubDate: new Date(kstIso(g.data.updated ?? g.data.published, '07:00:00')),
    }));
  return rss({
    title: `${SITE.name} — 오늘의 정리·가이드`,
    description: SITE.description,
    site: context.site!,
    items: [...daily, ...guides].sort((a, b) => b.pubDate.getTime() - a.pubDate.getTime()),
    customData: '<language>ko-KR</language>',
  });
};
