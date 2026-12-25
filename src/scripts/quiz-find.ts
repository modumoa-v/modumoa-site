/**
 * 앱별 퀴즈 화면에서 찾기. 화면에 있는 줄(오늘 · 지난 날짜)을 그대로 훑으므로 새로 받아 온 정답도 함께 찾힌다.
 * 앱에 나온 문제를 통째로 붙여 넣어도 되게, 낱말이 다 맞는 줄이 없으면 많이 겹치는 줄을 보여 준다.
 */
const form = document.querySelector<HTMLFormElement>('[data-quiz-find]');
const input = form?.querySelector('input');
const found = document.querySelector<HTMLElement>('[data-quiz-found]');
const page = document.querySelector<HTMLElement>('.quiz-one');
const MAX = 20;
/** 견줄 때는 빈칸과 기호를 뺀다 */
const flat = (v: string) => v.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
/** 빈칸 자리(「OOO」 「ㅇㅇ」)는 찾는 말이 아니다 */
const words = (v: string) => v.split(/\s+/).map(flat).filter((w) => w && !(w.length > 1 && /^[oㅇ0]+$/.test(w)));
const text = (row: HTMLElement, key: string) => row.querySelector(`[data-${key}]`)?.textContent?.trim() ?? '';

function search(q: string) {
  const ask = words(q);
  const seen = new Set<string>();
  const hits: { row: HTMLElement; day: string; score: number }[] = [];
  for (const row of page!.querySelectorAll<HTMLElement>('.quiz-app:not(.quiz-found *) [data-quiz-row]')) {
    const all = flat(`${text(row, 't')} ${text(row, 'q')} ${text(row, 'a')}`);
    const hit = ask.filter((w) => all.includes(w)).length;
    if (!hit) continue;
    // 날짜마다 되풀이해 나온 같은 문제는 가장 최근 것 하나만
    const key = `${flat(text(row, 't'))}=${flat(text(row, 'a'))}`;
    if (seen.has(key)) continue;
    seen.add(key);
    hits.push({ row, day: row.closest<HTMLElement>('[data-day]')?.dataset.day ?? '오늘', score: hit / ask.length });
  }
  const exact = hits.filter((h) => h.score === 1);
  return (exact.length || ask.length < 3 ? exact : hits.filter((h) => h.score >= 0.5).sort((a, b) => b.score - a.score)).slice(0, MAX);
}

function show() {
  const q = input!.value;
  const on = words(q).length > 0;
  page!.toggleAttribute('data-finding', on);
  found!.hidden = !on;
  if (!on) return;
  const hits = search(q);
  found!.querySelector<HTMLElement>('[data-none]')!.hidden = hits.length > 0;
  found!.querySelector('dl')!.replaceChildren(
    ...hits.map(({ row, day }) => {
      const el = row.cloneNode(true) as HTMLElement;
      for (const a of ['style', 'data-first', 'data-last', 'data-over', 'data-pick']) el.removeAttribute(a);
      el.dataset.page = '1';
      const dt = el.querySelector('dt')!;
      for (const a of ['role', 'tabindex', 'aria-pressed', 'data-label']) dt.removeAttribute(a);
      const sub = el.querySelector<HTMLElement>('[data-s]')!;
      sub.textContent = day;
      sub.hidden = false;
      return el;
    }),
  );
}
if (form && input && found && page) {
  input.addEventListener('input', show);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    input.blur(); // 폰 자판을 내린다
  });
  if (input.value) show(); // 뒤로 돌아와 적은 말이 남아 있을 때
}
