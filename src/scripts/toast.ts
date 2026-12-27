/** 화면 아래에 잠깐 뜨는 한마디 (모양은 global.css 의 .mark-toast) */
let timer = 0;
export function tell(text: string) {
  let box = document.getElementById('share-note');
  if (!box) {
    box = document.createElement('div');
    box.id = 'share-note';
    box.className = 'mark-toast';
    box.style.paddingInline = '1.125rem';
    box.style.minHeight = '2.75rem';
    box.setAttribute('role', 'status');
    document.body.append(box);
  }
  box.textContent = text;
  const el = box;
  requestAnimationFrame(() => el.setAttribute('data-show', ''));
  clearTimeout(timer);
  timer = window.setTimeout(() => el.removeAttribute('data-show'), 2000);
}
