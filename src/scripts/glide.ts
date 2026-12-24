/** 폰 목록에서 카드가 빠지거나 돌아올 때 나머지가 부드럽게 자리를 옮긴다 (바꾸기 전과 뒤의 자리를 재어 그 차이만큼 움직인다) */
const TIME = 200;

export const isPhone = (): boolean => matchMedia('(width < 640px)').matches;

/** 목록의 줄과, 목록이 짧아지면 함께 올라오는 그 아래 것들 */
function movers(list: HTMLElement): HTMLElement[] {
  const out = [...list.children];
  for (let n: Element | null = list; n && n.id !== 'page-scroll' && n !== document.body; n = n.parentElement)
    for (let s = n.nextElementSibling; s; s = s.nextElementSibling) out.push(s);
  return out.filter((el): el is HTMLElement => el instanceof HTMLElement && el.offsetHeight > 0);
}

export function glide(list: HTMLElement, change: () => void): void {
  // 올라온 다음 카드가 이어진 손가락에 잘못 눌리지 않게 잠깐 막는다 (밀어 넘기기는 그대로 된다)
  list.style.pointerEvents = 'none';
  window.setTimeout(() => (list.style.pointerEvents = ''), 350);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return change();

  const before = new Map(movers(list).map((el) => [el, el.getBoundingClientRect().top]));
  change();
  const after = movers(list);
  // 돌아온 카드는 처음부터 제 높이로 (.cv-auto 는 자리만 잡아 두었다가 그린다)
  for (const el of after) if (!before.has(el)) el.classList.add('cv-ready');
  const spots = after.map((el) => [el, el.getBoundingClientRect()] as const);
  for (const [el, box] of spots) {
    const old = before.get(el);
    const seen = (top: number) => top < window.innerHeight && top + box.height > 0;
    if (old === undefined) {
      if (seen(box.top)) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: TIME, easing: 'ease-out' });
    } else if (Math.abs(old - box.top) >= 1 && (seen(old) || seen(box.top)))
      el.animate([{ transform: `translateY(${old - box.top}px)` }, { transform: 'none' }], { duration: TIME, easing: 'ease-out' });
  }
}
