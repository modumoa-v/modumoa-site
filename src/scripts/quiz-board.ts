/**
 * PC 퀴즈 티켓판: 캐시워크에서 이름을 고르면 위 티켓의 정답만 바꾸고, 새 정답이 오면(scripts/quiz-live.ts 의 quiz:items) 같은 모양으로 다시 그린다.
 * 정답 복사는 scripts/quiz-copy.ts 가 맡는다.
 */
import type { QuizSlot } from '../lib/apptech';
import { boardHtml, heroHtml } from '../lib/quizBoard';
import { phoneGroups } from '../lib/quizPhone';
import { kstToday } from './store';

const root = document.querySelector<HTMLElement>('.qb');
const base = document.getElementById('quiz-static')?.textContent;
if (root && base) {
  let { items, date } = JSON.parse(base) as { items: QuizSlot[]; date: string };
  let day = '';
  const local = (pic: string) => Boolean(document.getElementById(`g-${pic}`));
  const picked = () => root.querySelector('[data-qb][aria-pressed="true"]')?.textContent ?? '';
  const draw = () => {
    day = kstToday().iso;
    root.innerHTML = boardHtml(items, date, date === day, local, picked());
  };
  // 어제 만든 화면이면 「아직 없어요」가 어제 것으로 남지 않게 다시 그린다
  if (root.querySelector('[data-wait]') && date !== kstToday().iso) draw();
  document.addEventListener('quiz:items', (e) => {
    ({ items, date } = (e as CustomEvent<{ items: QuizSlot[]; date: string }>).detail);
    draw();
  });
  // 자정을 넘겨 다시 본 화면
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && day && day !== kstToday().iso) draw();
  });
  root.addEventListener('click', (e) => {
    const btn = (e.target as Element).closest<HTMLElement>('[data-qb]');
    if (!btn) return;
    for (const el of root.querySelectorAll('[data-qb]')) el.setAttribute('aria-pressed', String(el === btn));
    const row = phoneGroups(items, date).find((g) => g.key === 'cashwalk')!.rows[Number(btn.dataset.qb)];
    root.querySelector('.qb-hero')!.outerHTML = heroHtml(row, local);
  });
  // 이름을 고르기 직전에 나머지 그림을 받아 두어, 누를 때 그림이 늦게 뜨지 않게 한다
  root.addEventListener('pointerover', () => void fetch('/quiz-pics.svg').catch(() => {}), { once: true });
}
