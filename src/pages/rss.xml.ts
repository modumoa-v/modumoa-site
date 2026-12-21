import rss from '@astrojs/rss';
import type { APIRoute } from 'astro';
import { dailyPosts, guidePosts } from '../lib/content';
import { SITE } from '../lib/site';
import { kstIso } from '../lib/seo';

/** 「오늘의 정리」 새 글과 가이드(샘플 제외)를 묶은 피드 */
export const GET: APIRoute = async (context) => {
  const daily = (await dailyPosts()).slice(0, 40).map((p) => ({
    title: p.data.title,
    description: p.data.description,
    link: `/daily/${p.id}/`,
    pubDate: new Date(kstIso(p.data.date, '07:00:00')),
  }));
  const guides = (await guidePosts())
    .filter((g) => !g.data.sample)
    .map((g) => ({
      title: g.data.title,
      description: g.data.description,
      link: `/guides/${g.id}/`,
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
