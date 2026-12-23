/** 퀴즈 정답 복사 (PC). 정답이나 복사 그림을 누르면 복사하고 잠깐 체크로 바꾼다. 단추가 안 보이는 폰에서는 아무것도 하지 않는다 */
async function write(cell: HTMLElement): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(cell.textContent ?? '');
    return true;
  } catch {
    // 권한이 없거나 오래된 브라우저
    const sel = getSelection();
    if (!sel) return false;
    sel.selectAllChildren(cell);
    const ok = document.execCommand('copy');
    sel.removeAllRanges();
    return ok;
  }
}
const timers = new WeakMap<HTMLElement, number>();

document.addEventListener('click', async (e) => {
  const dd = (e.target as Element | null)?.closest<HTMLElement>('[data-quiz-row] dd');
  const btn = dd?.querySelector<HTMLButtonElement>('[data-quiz-copy]');
  const answer = dd?.querySelector<HTMLElement>('[data-a]');
  if (!dd || !btn || !answer || !btn.offsetParent) return;
  // 글자를 끌어서 고르는 중이면 건드리지 않는다
  if (!btn.contains(e.target as Node) && getSelection()?.toString()) return;
  if (!(await write(answer))) return;
  btn.dataset.copied = '';
  btn.setAttribute('aria-label', '복사했습니다');
  clearTimeout(timers.get(btn));
  timers.set(
    btn,
    window.setTimeout(() => {
      delete btn.dataset.copied;
      btn.setAttribute('aria-label', '정답 복사');
    }, 1400),
  );
});
