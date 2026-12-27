/**
 * 폰 「오늘의 퀴즈 정답」 — 네 앱의 티켓을 옆으로 넘긴다 (모양은 styles/phone/quiz.css).
 * 아래 그림 넷(QuizApps.astro)의 진하기와 밑줄이 손가락을 따라간다. 그림을 누르면 그 앱으로 넘어가고, 보고 있는 앱의 그림이나 티켓(정답과 복사 단추를 뺀 자리)을 누르면 그 앱의 상세 화면으로 간다.
 */
const phone = matchMedia('(width < 640px)');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const swipe = document.querySelector<HTMLElement>('.quiz-swipe');
const nav = document.querySelector<HTMLElement>('.quiz-apps[data-follow]');

if (swipe && nav) {
  const cards = [...swipe.querySelectorAll<HTMLElement>(':scope > .quiz-app')];
  const picks = cards.map((c) => nav.querySelector<HTMLElement>(`[data-app='${c.dataset.quizGroup}']`)!);
  let at = 0;
  const follow = () => {
    const x = swipe.clientWidth ? swipe.scrollLeft / swipe.clientWidth : 0;
    swipe.toggleAttribute('data-first', x < 0.01);
    picks.forEach((p, i) => p.style.setProperty('--on', Math.max(0, 1 - Math.abs(x - i)).toFixed(3)));
    const now = Math.min(cards.length - 1, Math.max(0, Math.round(x)));
    if (now === at) return;
    at = now;
    picks.forEach((p, i) => (i === at ? p.setAttribute('aria-current', 'true') : p.removeAttribute('aria-current')));
    // 상세에 다녀오면 보던 앱이 그대로 있게 적어 둔다
    history.replaceState({ ...history.state, quizApp: at }, '');
  };
  let wait = 0;
  swipe.addEventListener('scroll', () => {
    cancelAnimationFrame(wait);
    wait = requestAnimationFrame(follow);
  }, { passive: true });
  // 상세에서 돌아왔으면 그 앱부터 (뒤로 가기는 적어 둔 것, 켜진 그림을 눌러 왔으면 주소의 #)
  follow();
  const back = Number(history.state?.quizApp ?? cards.findIndex((c) => `#${c.dataset.quizGroup}` === location.hash));
  if (phone.matches && back > 0 && back < cards.length) {
    swipe.scrollLeft = back * swipe.clientWidth;
    follow();
  }
  nav.addEventListener('click', (e) => {
    const i = picks.indexOf((e.target as Element).closest('a')!);
    if (i < 0 || i === at || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    swipe.scrollTo({ left: i * swipe.clientWidth, behavior: calm.matches ? 'auto' : 'smooth' });
  });
  swipe.addEventListener('click', (e) => {
    const row = phone.matches && (e.target as Element).closest('[data-quiz-row]');
    if (row && !(e.target as Element).closest('dd > *')) row.closest('.quiz-app')!.querySelector<HTMLElement>('.quiz-more')!.click();
  });
}

// 「그 밖의 퀴즈」는 폰에서 한 줄로 접어 둔다
document.querySelector('[data-rest-fold]')?.addEventListener('click', (e) => {
  const btn = e.currentTarget as HTMLElement;
  btn.setAttribute('aria-expanded', String(btn.getAttribute('aria-expanded') !== 'true'));
});
