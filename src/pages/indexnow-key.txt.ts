import type { APIRoute } from 'astro';

/** IndexNow 소유 확인 파일. INDEXNOW_KEY 가 없으면 빈 안내만 낸다. (키는 공개되어도 되는 값이다) */
export const GET: APIRoute = () => {
  const key = (import.meta.env.INDEXNOW_KEY as string | undefined) || '';
  return new Response(key || 'not-configured', { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
