/** 단톡방에 붙여 넣을 글 복사 — 퀴즈 화면의 「카톡 복사」, 홈의 「오늘 마감 TOP 3 카톡 복사」 (ShareCopy.astro) */
import { APPTECH_APPS } from '../lib/apptech';
import { kstToday } from './store';

async function write(text: string, back: HTMLElement): Promise<boolean> {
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

const timers = new WeakMap<HTMLElement, number>();
function bind(btn: HTMLButtonElement, text: () => string) {
  const label = btn.querySelector<HTMLElement>('[data-share-label]')!;
  const idle = label.textContent;
  btn.addEventListener('click', async () => {
    const t = text();
    if (!t) return;
    label.textContent = (await write(t, btn)) ? '복사 완료!' : '복사하지 못했습니다';
    clearTimeout(timers.get(btn));
    timers.set(btn, window.setTimeout(() => (label.textContent = idle), 2000));
  });
}

// 홈: 빌드할 때 만들어 둔 글을 그대로 쓴다
for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-share-text]')) bind(btn, () => btn.dataset.shareText ?? '');

// 퀴즈: 누르는 순간 화면에 있는 정답을 읽는다 — 빌드한 뒤 합쳐진 정답(quiz-live.ts)도 들어간다
const quiz = document.querySelector<HTMLButtonElement>('[data-share-quiz]');
const area = quiz?.closest<HTMLElement>('.quiz-body');
if (quiz && area) {
  const only = quiz.dataset.shareQuiz;
  const read = (el: ParentNode, q: string) => el.querySelector(q)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const text = (): string => {
    const lines: string[] = [];
    for (const group of area.querySelectorAll<HTMLElement>('[data-quiz-group]:not([hidden])')) {
      const app = APPTECH_APPS.find((a) => a.key === group.dataset.quizGroup)?.label ?? '';
      for (const row of group.querySelectorAll('[data-quiz-row]')) {
        const [name, sub, answer] = [read(row, '[data-t]'), read(row, '[data-s]'), read(row, '[data-a]')];
        if (answer) lines.push(`• ${app && !name.includes(app.split(' ')[0]) ? `${app} ` : ''}${name}${sub ? ` (${sub})` : ''} : ${answer}`);
      }
    }
    if (!lines.length) return '';
    const feed = document.getElementById('quiz-static');
    const date: string = feed?.dataset.date || JSON.parse(feed?.textContent || '{}').date || kstToday().iso;
    // 새벽에는 어제 정답이 보일 수 있다 — 그때는 「오늘의」라고 적지 않는다
    const what = only ? `${only} 퀴즈 정답` : date === kstToday().iso ? '오늘의 퀴즈 정답' : '퀴즈 정답';
    return `[${date.replaceAll('-', '.')} ${what}]\n${lines.join('\n')}\n\n실시간 업데이트 👉 ${document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href ?? location.href}`;
  };
  bind(quiz, text);
  // 정답이 하나도 없으면 숨기고, 새 정답이 합쳐지면 연다
  const sync = () => (quiz.hidden = !text());
  sync();
  new MutationObserver(sync).observe(area, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-quiz-n', 'data-wide'] });
}
