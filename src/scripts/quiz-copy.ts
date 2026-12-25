/** 퀴즈 정답 복사 — 정답이나 복사 단추를 누르면 복사하고 잠깐 체크로 바꾼다. PC 에서는 복사 단추만 듣고, 글자는 마음대로 끌어서 고르게 둔다 */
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
  // 답이 여러 개인 퀴즈: 누른 답 하나만 복사한다
  const one = (e.target as Element | null)?.closest<HTMLElement>('[data-one]');
  if (one) {
    if (!(await write(one))) return;
    one.dataset.copied = '';
    clearTimeout(timers.get(one));
    timers.set(one, window.setTimeout(() => delete one.dataset.copied, 1400));
    return;
  }
  const at = e.target as Element | null;
  if (innerWidth >= 640 && !at?.closest('[data-quiz-copy]')) return;
  const dd = at?.closest<HTMLElement>('[data-quiz-row] dd');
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
