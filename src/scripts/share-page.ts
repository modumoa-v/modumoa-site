/**
 * 「공유」 단추 (Breadcrumb.astro · Header.astro). 폰은 공유 창을 띄우고, 공유 창이 없으면(PC · 메신저 안의 화면) 주소를 복사한다.
 * 주소만 보낸다 — 받는 쪽 메신저가 그 화면의 그림·제목·설명으로 카드를 만든다.
 */
import { copyText } from './clipboard';

let timer = 0;
function tell(text: string) {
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

document.addEventListener('click', async (e) => {
  const btn = (e.target as Element | null)?.closest<HTMLElement>('[data-share-page]');
  if (!btn) return;
  const url = document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href ?? location.origin + location.pathname;
  // PC 브라우저에도 공유 창이 있지만 카톡이 없으므로 손가락 화면에서만 띄운다
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try {
      await navigator.share({ url });
      return;
    } catch (err) {
      if ((err as Error).name === 'AbortError') return; // 고르지 않고 닫음
    }
  }
  tell((await copyText(url, btn)) ? '주소를 복사했어요. 붙여 넣어 보내세요' : '복사하지 못했습니다');
});
