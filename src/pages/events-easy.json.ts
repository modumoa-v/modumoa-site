import type { APIRoute } from 'astro';
import { ACTIVE_ITEMS, UPDATED_AT, closeTime, forSomeOnly, isOpenEnded, parseHint, rulesOf } from '../lib/events';
import { LEVELS, bansAutomation, burdenOf } from '../lib/participation.mjs';

/** AI 도구가 읽는 쉬운 이벤트 목록: 간단·쉬움, 무로그인, 네이버폼·구글폼, 정답이 있는 퀴즈. 주최사가 AI·자동화 참여를 금지한 것과 정해진 사람만 되는 것은 뺀다 */
export const GET: APIRoute = ({ site }) => {
  const items = ACTIVE_ITEMS.filter((it) => burdenOf(it) <= 1 && !bansAutomation(it) && !forSomeOnly(it)).map((it) => {
    const { method, answer } = parseHint(it);
    return {
      id: it.id, title: it.title, org: it.org, reward: it.reward,
      deadline: isOpenEnded(it.deadline) ? null : it.deadline,
      // 마감 날에 일찍 끝나는 것만 (한국 시간). 없으면 그날 밤까지
      deadline_time: closeTime(it) || null,
      announce: it.announce || null,
      level: LEVELS.find((l) => it.tags.includes(l)),
      login: !it.tags.includes('무로그인'),
      how: method,
      limits: rulesOf(it),
      answer: answer || null,
      page: new URL(`/deal/${it.id}/`, site).href,
      source: it.url,
    };
  });
  return new Response(JSON.stringify({ updated_at: UPDATED_AT, total: items.length, items }), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
};
