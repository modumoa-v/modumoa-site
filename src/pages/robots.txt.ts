import type { APIRoute } from 'astro';

export const GET: APIRoute = ({ site }) => {
  const base = site!.toString().replace(/\/$/, '');
  const body = ['User-agent: *', 'Allow: /', 'Disallow: /partials/', 'Disallow: /data/', 'Disallow: /my/', '', `Sitemap: ${base}/sitemap-index.xml`, ''].join('\n');
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
