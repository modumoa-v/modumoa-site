import type { APIRoute } from 'astro';
import { dailyPosts } from '../../lib/content';
import { BUILD_DATE, addDaysISO } from '../../lib/events';

/**
 * 최근 닷새 글에 적은 앱테크 정답 — 퀴즈 수집(별도 저장소의 sync_quiz_kv.py)이 글 파일 대신 읽는다.
 * 글의 1차 → 2차 순서와 적은 그대로를 지킨다. 화면에 이미 나오는 내용만 담는다.
 */
export const GET: APIRoute = async () => {
  const since = addDaysISO(BUILD_DATE, -4);
  const files = (await dailyPosts())
    .filter((p) => /^\d{4}-\d{2}-\d{2}-event-roundup/.test(p.id) && p.id.slice(0, 10) >= since && p.data.apptech.length > 0)
    .sort((a, b) => a.id.length - b.id.length || a.id.localeCompare(b.id))
    .map((p) => ({ name: p.id, apptech: p.data.apptech }));
  return new Response(JSON.stringify({ files }), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
};
