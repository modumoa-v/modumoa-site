import type { APIRoute } from 'astro';
import { picSprite } from '../lib/prizePic';
import { QUIZ_PICS } from '../lib/quizPic';
/** 퀴즈 정답 그림을 한데 모은 파일. 화면에는 빌드할 때 있던 정답의 그림만 넣어 두고, 그 뒤에 올라온 정답의 그림은 여기서 부른다 (scripts/quiz-live.ts) */
export const GET: APIRoute = () => new Response(`<svg xmlns="http://www.w3.org/2000/svg">${picSprite(QUIZ_PICS)}</svg>`, { headers: { 'Content-Type': 'image/svg+xml' } });
