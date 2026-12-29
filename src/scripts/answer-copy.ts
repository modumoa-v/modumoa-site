/** 폰의 이벤트 상세: 정답을 누르면 복사한다. 번호(「1)」「②」)는 빼고 답만 (lib/answers.ts) */
import { copyText } from './clipboard';
import { tell } from './toast';

const timers = new WeakMap<HTMLElement, number>();
document.addEventListener('click', async (e) => {
  const btn = (e.target as Element | null)?.closest<HTMLElement>('[data-answer]');
  if (!btn) return;
  const text = btn.dataset.answer!;
  if (!(await copyText(text, btn))) return tell('복사하지 못했습니다');
  tell(text.length > 14 ? '정답을 복사했어요' : `「${text}」 복사했어요`);
  btn.dataset.ok = '';
  clearTimeout(timers.get(btn));
  timers.set(btn, window.setTimeout(() => delete btn.dataset.ok, 1500));
});
