// PC 의 카드·파킹통장: 조건은 아래 내용을 밀지 않고 위에 덮어서 열린다. 하나를 열면 다른 것은 닫고, 바깥을 누르거나 Esc 를 누르면 닫힌다.
// 폰은 티켓이 길어지는 방식 그대로다
const FOLD = '.cards-item details, .parking-table details';
const wide = matchMedia('(width >= 640px)');
const folds = [...document.querySelectorAll<HTMLDetailsElement>(FOLD)];
const close = (keep?: HTMLDetailsElement | null) => {
  for (const d of folds) if (d !== keep) d.open = false;
};
document.addEventListener('click', (e) => {
  if (wide.matches) close((e.target as Element).closest<HTMLDetailsElement>(FOLD));
});
document.addEventListener('keydown', (e) => {
  const open = e.key === 'Escape' && wide.matches && folds.find((d) => d.open);
  if (!open) return;
  close();
  open.querySelector('summary')!.focus();
});
