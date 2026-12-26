/**
 * 폰 「오늘의 퀴즈 정답」 — 네 앱을 옆으로 넘긴다 (모양은 styles/phone/quiz.css).
 * 위의 앱 이름 줄에서 밑줄이 손가락을 따라 옮겨 가고, 색도 그 앱의 색으로 서서히 바뀐다. 이름을 누르면 그 앱의 칸으로 가고, 보고 있는 앱의 이름이나 문제 이름을 누르면 그 앱의 상세 화면으로 간다.
 */
const phone = matchMedia('(width < 640px)');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const swipe = document.querySelector<HTMLElement>('.quiz-swipe');
const nav = document.querySelector<HTMLElement>('.quiz-tabs[data-follow]');

if (swipe && nav) {
  const cards = [...swipe.querySelectorAll<HTMLElement>(':scope > .quiz-app')];
  const tabs = cards.map((c) => nav.querySelector<HTMLElement>(`a[href='/quiz/${c.dataset.quizGroup}/']`)!);
  const colors = tabs.map((t) => t.style.getPropertyValue('--c'));
  /** 칸마다 멈추는 자리. 끝 칸은 더 밀 곳이 없어 조금 덜 간다 */
  const stops = () => {
    const end = swipe.scrollWidth - swipe.clientWidth;
    return cards.map((c) => Math.min(c.offsetLeft - cards[0].offsetLeft, end));
  };
  let at = 0;
  const follow = () => {
    const s = stops();
    const x = swipe.scrollLeft;
    let i = 0;
    while (i < s.length - 2 && x >= s[i + 1]) i++;
    const part = s[i + 1] > s[i] ? Math.min(1, Math.max(0, (x - s[i]) / (s[i + 1] - s[i]))) : 0;
    nav.style.setProperty('--at', (i + part).toFixed(3));
    nav.style.setProperty('--bar', `color-mix(in oklab, ${colors[i]}, ${colors[i + 1]} ${Math.round(part * 100)}%)`);
    const now = Math.round(i + part);
    if (now === at) return;
    at = now;
    tabs.forEach((t, n) => t.toggleAttribute('data-on', n === at));
    // 상세에 다녀오면 보던 앱이 그대로 있게 적어 둔다
    history.replaceState({ ...history.state, quizApp: at }, '');
  };
  let wait = 0;
  swipe.addEventListener('scroll', () => {
    cancelAnimationFrame(wait);
    wait = requestAnimationFrame(follow);
  }, { passive: true });
  // 상세에서 돌아왔으면 그 앱부터 (뒤로 가기는 적어 둔 것, 켜진 이름을 눌러 왔으면 주소의 #)
  const back = Number(history.state?.quizApp ?? cards.findIndex((c) => `#${c.dataset.quizGroup}` === location.hash));
  if (phone.matches && back > 0 && back < cards.length) {
    swipe.scrollLeft = stops()[back];
    follow();
  }
  nav.addEventListener('click', (e) => {
    const i = tabs.indexOf((e.target as Element).closest('a')!);
    if (i < 0 || i === at || !phone.matches || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    swipe.scrollTo({ left: stops()[i], behavior: calm.matches ? 'auto' : 'smooth' });
  });
  swipe.addEventListener('click', (e) => {
    const name = phone.matches && (e.target as Element).closest('dt');
    if (name) name.closest('.quiz-app')!.querySelector<HTMLElement>('.quiz-more')!.click();
  });
}

// 「그 밖의 퀴즈」는 폰에서 한 줄로 접어 둔다
document.querySelector('[data-rest-fold]')?.addEventListener('click', (e) => {
  const btn = e.currentTarget as HTMLElement;
  btn.setAttribute('aria-expanded', String(btn.getAttribute('aria-expanded') !== 'true'));
});
