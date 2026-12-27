import type { APIRoute } from 'astro';
import { dailyPosts, latestApptech } from '../lib/content';
/** 지난 일주일의 퀴즈 정답. 폰 퀴즈 화면에서 돋보기를 눌렀을 때만 부른다 (scripts/quiz-phone.ts) */
export const GET: APIRoute = async () => {
  const posts = await dailyPosts();
  const dates = [...new Set(posts.map((p) => p.data.date))].sort().reverse().slice(0, 8);
  const days = dates.flatMap((date) => {
    const day = latestApptech(posts.filter((p) => p.data.date === date));
    return day ? [{ date, items: day.slots.filter((q) => q.answer.trim()).map(({ name, question, answer, note }) => ({ name, question, answer, note })) }] : [];
  });
  return new Response(JSON.stringify(days), { headers: { 'Content-Type': 'application/json' } });
};
