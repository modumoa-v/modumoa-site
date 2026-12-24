/** 글자를 복사한다. 되면 true. back: 대신하는 방법을 쓴 뒤 다시 초점을 둘 단추 */
export async function copyText(text: string, back: HTMLElement): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // 권한이 없거나 오래된 브라우저 (메신저 안의 화면 포함)
    const t = document.createElement('textarea');
    t.value = text;
    t.readOnly = true;
    t.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px';
    document.body.append(t);
    t.select();
    t.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    t.remove();
    back.focus({ preventScroll: true });
    return ok;
  }
}
