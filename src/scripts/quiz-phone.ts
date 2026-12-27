/**
 * 폰 「오늘의 퀴즈 정답」 — 티켓을 옆으로 넘기고, 정답을 복사하고, 문제를 펴 보고, 돋보기로 찾는다.
 * 티켓은 빌드할 때 그려 두고(components/QuizPhone.astro), 새 정답이 오면(scripts/quiz-live.ts 의 quiz:items) 같은 모양으로 다시 그린다.
 */
import type { QuizSlot } from '../lib/apptech';
import { COPY, PER, dayName, findQuiz, groupHtml, phoneGroups, waitText, wordsOf, type PhoneGroup } from '../lib/quizPhone';
import { copyText } from './clipboard';
import { kstToday } from './store';
import { tell } from './toast';

const phone = matchMedia('(width < 640px)');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const root = document.querySelector<HTMLElement>('.qp');
const nav = document.querySelector<HTMLElement>('.quiz-apps[data-follow]');
const base = document.getElementById('quiz-static')?.textContent;

if (root && nav && base) {
  const strip = root.querySelector<HTMLElement>('.qp-strip')!;
  const picks = [...nav.querySelectorAll<HTMLElement>('[data-app]')];
  const share = document.getElementById('phone-share');
  const built = JSON.parse(base) as { date: string; items: QuizSlot[] };
  let date = built.date;
  let groups: PhoneGroup[] = phoneGroups(built.items, date);
  let now = { app: picks[0].dataset.app!, page: 0 };
  let finding = false;
  const local = (pic: string) => Boolean(document.getElementById(`g-${pic}`));
  /** 오늘 화면이면 한국 시각, 지난 날 화면이면 24 */
  const hour = () => (date === kstToday().iso ? new Date(Date.now() + 9 * 3600_000).getUTCHours() : 24);

  /* ---------- 장 ---------- */
  const GAP = 5; // 모양 파일의 --gap 과 같다
  const sections = () => [...strip.querySelectorAll<HTMLElement>('.qp-app')].filter((s) => s.offsetParent);
  const pagesOf = (s: HTMLElement) => Math.max(1, Math.ceil(s.querySelectorAll('.qp-t').length / PER));
  const step = () => (sections()[0].querySelector('.qp-grid')!.firstElementChild as HTMLElement).offsetWidth + GAP;
  /** 앱 고르는 그림의 진하기와 개수 줄을 넘긴 자리에 맞춘다 */
  const follow = () => {
    const w = strip.clientWidth;
    if (!w) return;
    const x = strip.scrollLeft;
    strip.toggleAttribute('data-first', x < w * 0.01);
    let best = { gap: Infinity, app: now.app, page: 0 };
    for (const s of sections()) {
      const last = pagesOf(s) - 1;
      const start = s.offsetLeft;
      const page = Math.min(last, Math.max(0, Math.round((x - start) / step())));
      const gap = Math.max(start - x, x - (start + last * step()), 0);
      picks.find((p) => p.dataset.app === s.dataset.app)?.style.setProperty('--on', Math.max(0, 1 - gap / w).toFixed(3));
      if (gap < best.gap) best = { gap, app: s.dataset.app!, page };
      const bar = s.querySelector('.qp-count:not(:empty)');
      if (bar) {
        const n = s.querySelectorAll('.qp-t').length;
        bar.querySelector('span')!.textContent = `${page * PER + 1}–${Math.min(n, (page + 1) * PER)} / ${n}개`;
        bar.querySelector<HTMLButtonElement>("[data-qp-go='-1']")!.disabled = page === 0;
        bar.querySelector<HTMLButtonElement>("[data-qp-go='1']")!.disabled = page === last;
      }
    }
    if (best.page === now.page && (finding || best.app === now.app)) return;
    shut();
    if (finding) return void (now.page = best.page);
    now = { app: best.app, page: best.page };
    mark();
  };
  const mark = () => {
    for (const p of picks) {
      if (p.dataset.app === now.app) p.setAttribute('aria-current', 'true');
      else p.removeAttribute('aria-current');
    }
    const name = groups.find((g) => g.key === now.app)?.label ?? '';
    if (share) {
      share.dataset.shareUrl = now.app === 'rest' ? '/quiz/#rest' : `/quiz/${now.app}/`;
      share.dataset.shareNote = `${name} 퀴즈 정답 주소를 복사했어요`;
    }
    // 다른 화면에 다녀오면 보던 앱이 그대로 있게 적어 둔다
    history.replaceState({ ...history.state, quizApp: now.app }, '');
  };
  let movedAt = -Infinity;
  /** 밀던 힘이 남아 있으면 끊는다. 그대로 두면 옮기려는 자리와 서로 당겨 덜덜거리거나 옆 앱에 멈춘다 */
  const halt = () => {
    if (performance.now() - movedAt > 400) return;
    const x = strip.scrollLeft;
    const at = document.activeElement as HTMLElement | null;
    strip.style.display = 'none';
    void strip.offsetWidth;
    strip.style.display = '';
    strip.scrollTo({ left: x, behavior: 'instant' });
    if (at && strip.contains(at)) at.focus({ preventScroll: true });
  };
  const go = (app: string, page: number, smooth = false) => {
    const s = sections().find((el) => el.dataset.app === app);
    if (!s) return;
    halt();
    strip.scrollTo({ left: s.offsetLeft + Math.min(page, pagesOf(s) - 1) * step(), behavior: smooth && !calm.matches ? 'smooth' : 'instant' });
    if (!smooth) follow();
  };
  let wait = 0;
  let settle = 0;
  strip.addEventListener('scroll', () => {
    movedAt = performance.now();
    cancelAnimationFrame(wait);
    wait = requestAnimationFrame(follow);
    clearTimeout(settle);
    settle = window.setTimeout(() => held && held !== now.app && draw(), 260);
  }, { passive: true });
  let size = '';
  addEventListener('resize', () => {
    const next = `${strip.clientWidth}x${strip.clientHeight}`;
    if (!strip.clientWidth || next === size) return;
    const first = !size; // PC 폭으로 열었다가 폰 폭이 됐다
    size = next;
    if (first) return begin();
    shut();
    go(finding ? 'find' : now.app, now.page);
  });

  /* ---------- 문제 보기 ---------- */
  /** 누른 단추와, 그 자리에서 커진 티켓. 넘기는 판 안에 두어 펴 놓은 채로도 옆으로 넘어간다 */
  let opened: HTMLElement | null = null;
  let wide: HTMLElement | null = null;
  function shut() {
    if (!opened) return;
    const back = wide?.contains(document.activeElement);
    opened.setAttribute('aria-expanded', 'false');
    wide?.remove();
    wide = null;
    if (back) opened.focus({ preventScroll: true });
    opened = null;
  }
  const open = (btn: HTMLElement, still = false) => {
    shut();
    const t = btn.closest<HTMLElement>('.qp-t')!;
    const grid = t.parentElement!;
    const css = getComputedStyle(t);
    const row = [...grid.children].indexOf(t) % PER;
    const box = t.getBoundingClientRect();
    const at = strip.getBoundingClientRect();
    const gap = parseFloat(getComputedStyle(grid).rowGap) || 0;
    const top = box.top - at.top - row * (box.height + gap);
    const big = t.cloneNode(true) as HTMLElement;
    big.classList.add('qp-wide');
    if (still) big.style.animation = 'none';
    // 방금 복사해 체크로 바뀐 그림까지 베끼지 않게
    for (const el of big.querySelectorAll('[data-ok]')) {
      if (el.matches('svg')) el.outerHTML = COPY;
      else el.removeAttribute('data-ok');
    }
    for (const v of ['--mark', '--face', '--tail', '--tilt', '--fs', '--art']) big.style.setProperty(v, css.getPropertyValue(v));
    big.style.left = `${box.left - at.left + strip.scrollLeft}px`;
    big.style.width = `${box.width}px`;
    const text = big.querySelector<HTMLElement>('.qp-c')!;
    const ask = big.querySelector<HTMLElement>('.qp-q')!;
    ask.hidden = false;
    text.append(ask);
    const close = big.querySelector<HTMLElement>('[data-qp-ask]')!;
    close.removeAttribute('data-qp-ask');
    close.setAttribute('data-qp-shut', '');
    close.setAttribute('data-label', '문제 닫기');
    close.setAttribute('aria-expanded', 'true');
    close.querySelector('b')!.textContent = '닫기';
    strip.append(big);
    wide = big;
    // 제 칸부터 재어 보고, 글이 안 들어가면 옆 칸까지 쓴다
    text.style.alignSelf = 'start';
    let fits = false;
    for (let span = 1; span <= PER && !fits; span++) {
      const from = Math.max(0, Math.min(row, PER - span));
      const height = span * box.height + (span - 1) * gap;
      big.style.top = `${top + from * (box.height + gap)}px`;
      big.style.height = `${height}px`;
      big.style.setProperty('--from', row === from ? '0%' : row === from + span - 1 ? '100%' : '50%');
      big.toggleAttribute('data-grow', span > 1);
      for (const size of span === PER ? [15.5, 14.5, 13.5, 12.5] : [15.5, 14.5]) {
        ask.style.fontSize = `${size}px`;
        if ((fits = text.offsetHeight <= height)) break;
      }
    }
    text.style.alignSelf = '';
    text.toggleAttribute('data-long', !fits);
    opened = btn;
    btn.setAttribute('aria-expanded', 'true');
    close.focus({ preventScroll: true });
  };

  /* ---------- 다시 그리기 ---------- */
  const htmlOf = (g: PhoneGroup) => groupHtml(g, local, hour());
  /** 화면에 없던 그림은 모아 둔 파일에서 부른다. PC 는 부르지 않는다 */
  const far = () => {
    for (const el of strip.querySelectorAll('use[data-far]')) {
      el.setAttribute('href', el.getAttribute('data-far')!);
      el.removeAttribute('data-far');
    }
  };
  const drawn = new Map(groups.map((g) => [g.key, htmlOf(g)]));
  const nameIn = (t: Element) => t.querySelector('.qp-n > span')?.textContent;
  /** 손을 댄 뒤에는 보고 있는 티켓을 다른 문제로 바꾸지 않는다 — 누르려던 정답이 바뀌면 안 된다. 다른 앱으로 넘기거나 화면에 다시 돌아오면 바꾼다 */
  let touched = false;
  let held = '';
  root.addEventListener('pointerdown', () => (touched = true), { passive: true });
  const shifts = (g: PhoneGroup, s: HTMLElement) =>
    [...s.querySelectorAll('.qp-t:not(.qp-wait)')].slice(now.page * PER, (now.page + 1) * PER).some((t, i) => nameIn(t) !== g.rows[now.page * PER + i]?.title);
  /** 바뀐 앱만 다시 그린다. 보던 장과 펴 둔 문제는 그대로 둔다 */
  function draw() {
    held = '';
    const change: [HTMLElement, string][] = [];
    for (const g of groups) {
      const html = htmlOf(g);
      if (html === drawn.get(g.key)) continue;
      const s = strip.querySelector<HTMLElement>(`.qp-app[data-app='${g.key}']`)!;
      if (touched && !finding && g.key === now.app && shifts(g, s)) {
        held = g.key;
        continue;
      }
      drawn.set(g.key, html);
      change.push([s, html]);
    }
    if (!change.length) return;
    const card = opened?.closest('.qp-t');
    const was = card && [card.closest<HTMLElement>('.qp-app')!.dataset.app, nameIn(card)];
    shut();
    for (const [s, html] of change) s.outerHTML = html;
    far();
    if (finding) look(now.page);
    else go(now.app, now.page);
    if (!was) return;
    const page = [...strip.querySelectorAll(`.qp-app[data-app='${was[0]}'] .qp-t`)].slice(now.page * PER, (now.page + 1) * PER);
    const ask = page.find((t) => nameIn(t) === was[1])?.querySelector<HTMLElement>('[data-qp-ask]');
    if (ask) open(ask, true);
  }
  /** 옆으로 넘기는 중이면 멈춘 뒤에 그린다 */
  const drawSoon = () => {
    if (touched && performance.now() - movedAt < 200) setTimeout(drawSoon, 220);
    else draw();
  };
  document.addEventListener('quiz:items', (e) => {
    const got = (e as CustomEvent<{ date: string; items: QuizSlot[] }>).detail;
    date = got.date;
    groups = phoneGroups(got.items, date);
    drawSoon();
  });
  const pmCheck = () => {
    const el = strip.querySelector('[data-pm]');
    if (el) el.textContent = waitText(hour());
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    touched = false;
    pmCheck();
    if (held) draw();
  });

  /* ---------- 찾기 ---------- */
  const form = document.querySelector<HTMLFormElement>('#quiz-ask');
  const input = form?.querySelector('input');
  let past: { date: string; groups: PhoneGroup[] }[] | null = null;
  let kept = 0;
  const load = async () => {
    if (past) return;
    try {
      const res = await fetch('/quiz-past.json');
      if (!res.ok) return;
      const days = (await res.json()) as { date: string; items: QuizSlot[] }[];
      past = days.map((d) => ({ date: d.date, groups: phoneGroups(d.items, d.date) }));
      if (finding) look(now.page);
    } catch {
      // 받지 못하면 화면에 있는 것에서만 찾는다
    }
  };
  function look(page = 0) {
    shut();
    strip.querySelector("[data-app='find']")?.remove();
    const today = kstToday().iso;
    const days = [{ date, groups }, ...(past ?? []).filter((d) => d.date < date)];
    const rows = findQuiz(input!.value, days.map((d) => ({ name: dayName(d.date, today), groups: d.groups })));
    strip.insertAdjacentHTML('beforeend', groupHtml({ key: 'find', label: '찾은', rows }, local));
    far();
    strip.setAttribute('data-find', '');
    go('find', page);
    for (const p of picks) p.style.setProperty('--on', '0');
  }
  const unlook = () => {
    if (!finding) return;
    finding = false;
    shut();
    strip.querySelector("[data-app='find']")?.remove();
    strip.removeAttribute('data-find');
    now.page = kept;
    for (const p of picks) p.style.setProperty('--on', '0');
    go(now.app, now.page);
  };
  const closeFind = () => {
    if (!form || form.hidden) return;
    form.hidden = true;
    input!.value = '';
    unlook();
  };
  document.getElementById('quiz-find')?.addEventListener('click', () => {
    form!.hidden = false;
    input!.focus();
    void load();
  });
  input?.addEventListener('input', () => {
    if (!wordsOf(input.value).length) return unlook();
    if (!finding) kept = now.page;
    finding = true;
    look();
  });
  form?.addEventListener('submit', (e) => {
    e.preventDefault();
    input!.blur(); // 폰 자판을 내린다
  });
  form?.querySelector('button')!.addEventListener('click', closeFind);

  /* ---------- 누르기 ---------- */
  const copied = async (btn: HTMLElement, text: string, note: string) => {
    if (!(await copyText(text, btn))) return tell('복사하지 못했습니다');
    tell(note);
    const mark = btn.querySelector('svg') ?? btn;
    const path = btn.querySelector('svg')?.innerHTML;
    if (mark.hasAttribute('data-ok')) return;
    mark.setAttribute('data-ok', '');
    if (path) mark.innerHTML = '<path d="m4 12 5 5L20 6" stroke-width="2.8"/>';
    setTimeout(() => {
      mark.removeAttribute('data-ok');
      if (path) mark.innerHTML = path;
    }, 1500);
  };
  root.addEventListener('click', (e) => {
    const btn = (e.target as Element).closest<HTMLElement>('button');
    if (!btn) return void ((e.target as Element).closest('.qp-wide') || shut());
    if (btn.dataset.qpGo) return go(finding ? 'find' : now.app, now.page + Number(btn.dataset.qpGo), true);
    if ('qpAsk' in btn.dataset) return open(btn);
    if ('qpShut' in btn.dataset) return shut();
    if ('qpOne' in btn.dataset) return void copied(btn, btn.textContent!, `「${btn.textContent}」 복사했어요`);
    if ('qpCopy' in btn.dataset) void copied(btn, btn.textContent!, '정답을 복사했어요');
  });
  nav.addEventListener('click', (e) => {
    const a = (e.target as Element).closest<HTMLElement>('[data-app]');
    if (!a || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    closeFind();
    go(a.dataset.app!, 0, a.dataset.app === now.app);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (opened) shut();
    else closeFind();
  });

  pmCheck();
  // 다른 화면에서 돌아왔으면 보던 앱부터 (뒤로 가기는 적어 둔 것, 주소에 적혀 있으면 그 앱)
  const want = history.state?.quizApp ?? location.hash.slice(1);
  function begin() {
    far();
    if (picks.some((p) => p.dataset.app === want) && want !== now.app) go(want, 0);
    else follow();
    mark();
  }
  if (phone.matches) {
    size = `${strip.clientWidth}x${strip.clientHeight}`;
    begin();
  }
}
