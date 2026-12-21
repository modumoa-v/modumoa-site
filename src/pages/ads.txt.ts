import type { APIRoute } from 'astro';
import { INTEGRATIONS } from '../lib/site';

/**
 * ads.txt — 애드센스 게시자 ID(PUBLIC_ADSENSE_CLIENT=ca-pub-…)가 있을 때만 판매자 줄을 낸다.
 * 게시자 ID 는 공개 정보라, 같은 ID 를 쓰는 다른 사이트와 운영자가 같다는 것이 드러난다.
 */
export const GET: APIRoute = () => {
  const pub = INTEGRATIONS.adsenseClient.replace(/^ca-/, '');
  const body = pub ? `google.com, ${pub}, DIRECT, f08c47fec0942fa0\n` : '# 광고 게시자 ID 설정 전\n';
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
