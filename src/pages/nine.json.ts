import type { APIRoute } from 'astro';
import { NINE } from '../lib/nine';
/** 이 차수의 아홉 개. 다음 빌드가 읽어 같은 차수면 그대로 쓴다 (lib/nine.ts) */
export const GET: APIRoute = () => new Response(JSON.stringify(NINE), { headers: { 'Content-Type': 'application/json' } });
