/**
 * 폰: 소제목(h2)을 누르면 그 아래 내용이 펼쳐진다. 접힌 모양은 styles/phone/lists.css 의 [data-folds] 가 맡으므로
 * 화면이 뜬 뒤에 접히며 밀리는 일이 없다. PC 와 스크립트를 쓸 수 없는 폰에서는 모두 펼쳐져 있다.
 */
const phone = matchMedia('(width < 640px)');
const steps = [...document.querySelectorAll<HTMLElement>('[data-folds] .article-steps > li')];
const heads = [...document.querySelectorAll<HTMLElement>('[data-folds] h2:not([data-keep])')];

function toggle(head: HTMLElement, on: boolean): void {
  head.toggleAttribute('data-open', on);
  head.querySelector('.fold-btn')?.setAttribute('aria-expanded', String(on));
  for (let el = head.nextElementSibling; el && el.tagName !== 'H2'; el = el.nextElementSibling) if (!el.hasAttribute('data-keep')) el.toggleAttribute('data-open', on);
}
/** 폰 폭에서만 소제목을 단추로 감싼다. 돌려서 넓어지면 되돌린다 — PC 모양은 소제목 안의 그림과 글이 바로 놓인 것을 전제로 한다 */
function setup(): void {
  for (const head of heads) {
    const old = head.querySelector('.fold-btn');
    if (!phone.matches) old?.replaceWith(...old.childNodes);
    else if (!old) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'fold-btn';
      btn.setAttribute('aria-expanded', String(head.hasAttribute('data-open')));
      btn.append(...head.childNodes);
      btn.addEventListener('click', () => toggle(head, !head.hasAttribute('data-open')));
      head.append(btn);
    }
  }
  // 할 일 차례: 할 일을 누르면 그 설명이 펼쳐진다
  for (const li of steps) {
    const name = li.querySelector('strong')!;
    const old = name.querySelector('.fold-btn');
    if (!phone.matches) old?.replaceWith(...old.childNodes);
    else if (!old) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'fold-btn';
      btn.setAttribute('aria-expanded', String(li.hasAttribute('data-open')));
      btn.append(...name.childNodes);
      btn.addEventListener('click', () => btn.setAttribute('aria-expanded', String(li.toggleAttribute('data-open'))));
      name.append(btn);
    }
  }
}
/** 소제목 주소(#…)로 들어오면 그 칸을 펼친다 */
function openHash(): void {
  let id = '';
  try {
    id = decodeURIComponent(location.hash.slice(1));
  } catch {
    return; // 깨진 주소
  }
  const to = id && phone.matches ? document.getElementById(id) : null;
  // 소제목이거나, 접힌 칸 안에 있는 것
  const head = to && heads.find((h) => {
    if (h === to) return true;
    for (let el = h.nextElementSibling; el && el.tagName !== 'H2'; el = el.nextElementSibling) if (el.contains(to)) return true;
    return false;
  });
  if (!to || !head) return;
  toggle(head, true);
  to.scrollIntoView();
}
setup();
openHash();
phone.addEventListener('change', () => {
  setup();
  openHash(); // 돌려서 폰 폭이 되면 보고 있던 칸을 접지 않는다
});
window.addEventListener('hashchange', openHash);

export {};
