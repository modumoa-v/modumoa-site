import type { APIRoute } from 'astro';

/**
 * IndexNow 소유 확인 파일. 이 주소로 누구나 읽을 수 있는 공개 값이라 기본값을 코드에 둔다.
 * 바꾸려면 빌드 변수 INDEXNOW_KEY 를 넣는다 (그 값이 우선한다).
 */
const DEFAULT_KEY = 'a584d84e8e0fc071068e2a32d9fe83de';
export const GET: APIRoute = () => {
  const key = (import.meta.env.INDEXNOW_KEY as string | undefined) || DEFAULT_KEY;
  return new Response(key, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
