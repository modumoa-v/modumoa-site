/**
 * 티켓 세 장(홈 「오늘의 추천」, 퀴즈 「이런 이벤트는 어떠세요?」)의 찜 — 펀치가 하트를 꾹 찍고, 뚫린 하트가 머리글 「찜·완료」로 들어간다 (640px 이상).
 * 찜 저장·건수·알림은 cards.ts 가 누르는 즉시 한다. 여기서는 그림만 움직이므로 도중에 멈추거나 없어도 찜은 그대로다.
 * Windows 「애니메이션 효과」를 끈 PC 에서도 똑같이 보인다 (본인이 고르지 않았는데 꺼져 있는 회사 PC 가 많다 — wheel.ts 참고).
 */
const HIT = 330; // 찍히는 때(ms)
const heart = (size: number, color: string) => `<svg width="${size}" height="${size}" x="${-size / 2}" y="${-size / 2}" style="color:${color};fill:${color}"><use href="#i-bookmark"/></svg>`;
// 찍는 자리(하트 가운데)가 0,0
const MACHINE = `<svg width="1" height="1" style="display:block;overflow:visible"><g data-top><rect x="-17" y="-47" width="34" height="24" rx="8" fill="#232320"/><rect x="-10" y="-42" width="20" height="4" rx="2" fill="#fffefa" opacity=".35"/></g><rect x="-29" y="-29" width="58" height="50" rx="13" fill="#e74724"/><rect x="-29" y="9" width="58" height="12" rx="6" fill="#b93216"/><g transform="translate(0 -10)">${heart(22, '#fffefa')}</g></svg>`;
const HEART = `<svg width="1" height="1" style="display:block;overflow:visible">${heart(24, '#e74724')}</svg>`;

/** 움직이는 중인 단추 → 바로 치우는 함수 */
const running = new Map<HTMLElement, () => void>();
const stopAll = () => running.forEach((stop) => stop());

function layer(html: string): HTMLElement {
  const el = document.createElement('div');
  el.setAttribute('aria-hidden', 'true');
  el.style.cssText = 'position:fixed;left:0;top:0;z-index:50;pointer-events:none;opacity:0';
  el.innerHTML = html;
  document.body.append(el);
  return el;
}

function punch(btn: HTMLElement, first: boolean): void {
  const box = [...document.querySelectorAll<HTMLElement>('header a[href="/my/"]')].find((a) => a.offsetWidth);
  const icon = btn.querySelector<SVGElement>('svg');
  const card = btn.closest<HTMLElement>('.coupon');
  if (!box || !icon || !card || !card.animate) return;
  const r = icon.getBoundingClientRect();
  const q = (box.querySelector('svg') ?? box).getBoundingClientRect();
  const x = r.left + r.width / 2;
  const y = r.top + r.height / 2;
  const bx = q.left + q.width / 2;
  const by = q.top + q.height / 2;

  const machine = layer(MACHINE);
  const flying = layer(HEART);
  const all: Animation[] = [];
  const run = (el: Element | null, frames: Keyframe[], duration: number, delay = 0, easing = 'linear') => {
    if (el) all.push(el.animate(frames, { duration, delay, easing }));
  };
  const at = (dx: number, dy: number, scale: number, opacity: number, offset: number): Keyframe => ({ transform: `translate(${x + dx}px,${y + dy}px) scale(${scale})`, opacity, offset });

  // 나타남 → 자리 → 찍힘 → 물러남
  run(machine, [at(34, -34, 0.8, 0, 0), at(0, -7, 1, 1, 0.4), at(0, -7, 1, 1, 0.54), at(0, 0, 1, 1, 0.65), at(0, 0, 1, 1, 0.78), at(34, -30, 0.8, 0, 1)], 510);
  run(machine.querySelector('[data-top]'), [{ transform: 'none' }, { transform: 'translateY(13px)' }, { transform: 'translateY(13px)' }, { transform: 'none' }], 250, HIT - 70);
  run(card, [{ transform: 'none' }, { transform: 'translateY(2px)' }, { transform: 'none' }], 190, HIT - 20, 'ease-out');
  // 찍히기 전에는 아직 빈 하트로 둔다
  const empty = { fill: 'transparent', color: '#232320' };
  run(icon, [empty, empty], HIT);

  // 뚫린 하트가 톡 튀어나와 곡선 하나로 머리글까지
  const from = [x, y - 8];
  const c1 = [x + 6, y - (y - by) * 0.75];
  const c2 = [bx + (x - bx) * 0.35, by];
  const to = [bx, by];
  const path: Keyframe[] = [at(0, 0, 1, 1, 0), at(0, -8, 1.3, 1, 0.22)];
  for (let i = 1; i <= 14; i++) {
    const p = i / 14;
    const e = p < 0.5 ? 2 * p * p : 1 - 2 * (1 - p) ** 2;
    const f = (a: number) => (1 - e) ** 3 * from[a] + 3 * (1 - e) ** 2 * e * c1[a] + 3 * (1 - e) * e * e * c2[a] + e ** 3 * to[a];
    path.push({ transform: `translate(${f(0)}px,${f(1)}px) scale(${1.3 - 0.55 * e})`, opacity: 1, offset: 0.22 + 0.78 * p });
  }
  run(flying, path, 560, HIT + 130);
  run(box, [{ transform: 'none' }, { transform: 'scale(1.09)' }, { transform: 'scale(.98)' }, { transform: 'none' }], 260, HIT + 680, 'ease-out');
  // 첫 찜이면 숫자는 하트가 들어갈 때 나타난다
  if (first) {
    run(box.querySelector('[data-my-count]'), [{ opacity: 0 }, { opacity: 0 }], HIT + 690);
    run(box.querySelector('svg'), [empty, empty], HIT + 690);
  }

  const stop = () => {
    if (running.get(btn) === stop) running.delete(btn);
    all.forEach((a) => a.cancel());
    machine.remove();
    flying.remove();
  };
  running.set(btn, stop);
  Promise.all(all.map((a) => a.finished)).then(stop, () => {});
}

document.addEventListener('click', (e) => {
  const btn = (e.target as Element | null)?.closest<HTMLElement>('.cp-save');
  if (!btn) return;
  running.get(btn)?.();
  // 저장(cards.ts)보다 먼저 받는다(맨 아래 true). 지금 눌려 있으면 찜을 빼는 것이라 움직이지 않는다. 사무용(흑백) 화면도 움직이지 않는다
  if (btn.getAttribute('aria-pressed') !== 'true' && !document.documentElement.dataset.office) punch(btn, !!document.querySelector<HTMLElement>('[data-my-count]')?.hidden);
}, true);
// 화면이 움직이면 자리가 어긋나므로 바로 치운다
window.addEventListener('scroll', stopAll, { passive: true });
window.addEventListener('resize', stopAll);
