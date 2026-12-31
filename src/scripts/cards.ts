/**
 * 모든 페이지 공통: 이벤트 카드·목록의 D-day 보정과 완료/찜 표시.
 * 페이지는 빌드 시점 날짜로 만들어지므로, 방문 시점의 한국 날짜로 D-day 를 다시 계산한다.
 */
import { openSaved } from './mine';
import { CHANGE_EVENT, DONE_KEY, SAVED_KEY, daysBetween, kstToday, readSet, toggleIn } from './store';

const DDAY_COLORS = ['bg-rose-500', 'text-white', 'bg-amber-100', 'text-amber-800', 'bg-slate-100', 'text-slate-600', 'bg-slate-200', 'text-slate-500'];

export function refreshDdays(root: ParentNode = document): void {
  const today = kstToday().iso;
  (window as unknown as { endTimes: (root: ParentNode) => void }).endTimes(root); // 마감 시간이 지난 것 (BaseLayout.astro)
  root.querySelectorAll<HTMLElement>('[data-dday]').forEach((badge) => {
    const deadline = badge.closest<HTMLElement>('[data-deadline]')?.dataset.deadline;
    if (!deadline) return;
    const diff = daysBetween(today, deadline);
    badge.textContent = deadline >= '2090' ? '선착순' : diff < 0 ? '마감' : diff === 0 ? (badge.dataset.dday === 'long' ? '오늘 마감' : 'D-DAY') : `D-${diff}`;
    badge.classList.remove(...DDAY_COLORS);
    if (diff < 0) badge.classList.add('bg-slate-200', 'text-slate-500');
    else if (diff === 0) badge.classList.add('bg-rose-500', 'text-white');
    else if (diff <= 3) badge.classList.add('bg-amber-100', 'text-amber-800');
    else badge.classList.add('bg-slate-100', 'text-slate-600');
  });
}

export function syncMarks(root: ParentNode = document): void {
  const done = readSet(DONE_KEY);
  const saved = readSet(SAVED_KEY);

  root.querySelectorAll<HTMLElement>('.event-card').forEach((card) => {
    const id = Number(card.dataset.id);
    const isDone = done.has(id);
    card.classList.toggle('is-done', isDone);
    const btn = card.querySelector<HTMLButtonElement>('[data-done-toggle]');
    if (!btn) return;
    btn.setAttribute('aria-pressed', String(isDone));
  });
  // BEST 도장은 완료하지 않은 위의 세 줄에 찍힌다(global.css). 줄의 모양만 바뀌면 크롬이 다음 줄을 다시 셈하지 않아 목록의 값도 바꾼다
  const ranked = document.querySelector<HTMLElement>('#event-grid[data-ranked]');
  if (ranked) ranked.dataset.ranked = String(done.size);

  root.querySelectorAll<HTMLElement>('[data-done-for]').forEach((btn) => {
    const on = done.has(Number(btn.dataset.doneFor));
    btn.setAttribute('aria-pressed', String(on));
    const label = btn.querySelector<HTMLElement>('[data-label]');
    if (label) btn.dataset.track = btn.hasAttribute('data-short') ? '완료' : on ? '참여 완료' : '완료 표시'; // 통계에만 쓰는 이름. 화면의 글자는 언제나 「완료」
  });
  // 정리 글의 줄: 완료하면 도장이 찍히고 링크가 빠진다 (ArticleBody.astro)
  root.querySelectorAll<HTMLElement>('.article-did').forEach((btn) => {
    const li = btn.closest<HTMLElement>('.article-rank');
    const a = li?.querySelector<HTMLAnchorElement>(':scope > a');
    if (!li || !a) return;
    const on = done.has(Number(btn.dataset.doneFor));
    li.toggleAttribute('data-did', on);
    const to = a.getAttribute('href');
    if (on && to) {
      a.dataset.to = to;
      a.removeAttribute('href');
    } else if (!on && a.dataset.to) {
      a.setAttribute('href', a.dataset.to);
      delete a.dataset.to;
    }
  });
  root.querySelectorAll<HTMLElement>('[data-save-for]').forEach((btn) => {
    const on = saved.has(Number(btn.dataset.saveFor));
    btn.setAttribute('aria-pressed', String(on));
    const label = btn.querySelector<HTMLElement>('[data-label]');
    if (label) btn.dataset.track = btn.hasAttribute('data-short') ? '찜' : on ? '찜함' : '찜하기'; // 화면의 글자는 언제나 「찜」
  });

  // 홈 탭 줄의 「찜」 — 찜한 것이 있을 때만 보인다
  const tab = document.getElementById('tab-mine');
  if (tab) {
    tab.hidden = !saved.size;
    if (tab.lastElementChild) tab.lastElementChild.textContent = saved.size > 99 ? '99+' : String(saved.size);
  }
  document.querySelector('.my-link')?.toggleAttribute('data-on', openSaved().size > 0);
}

export function syncAll(root: ParentNode = document): void {
  refreshDdays(root);
  syncMarks(root);
}

/**
 * 화면 밖 카드를 한가할 때 조금씩 미리 그려 둔다.
 * .cv-auto 는 카드가 화면에 들어오는 순간 그리므로, 휠을 빨리 내리면 그 순간 일이 몰려 스크롤이 끊긴다.
 * 처음부터 다 그리면 첫 화면과 필터 반응이 느려지므로, 먼저 화면을 보여 주고 남는 시간에 이어 그린다.
 */
const WARM_BATCH = 6;
let warming = false;
export function warmCards(): void {
  if (warming || typeof window.requestIdleCallback !== 'function') return;
  warming = true;
  const step = (): void => {
    const next = Array.from(document.querySelectorAll<HTMLElement>('.cv-auto:not(.cv-ready):not([hidden])')).slice(0, WARM_BATCH);
    for (const el of next) el.classList.add('cv-ready');
    if (next.length === WARM_BATCH) window.requestIdleCallback(step);
    else warming = false;
  };
  window.requestIdleCallback(step);
}
warmCards();

/**
 * 찜·완료를 누른 뒤 화면 아래에 잠깐 뜨는 알림. 켜면 「찜·완료」로 가는 길을, 끄면 되돌리기를 준다.
 * 완료한 줄은 다음에 올 때 목록에서 빠지므로 완료는 켤 때도 되돌리기를 준다.
 */
let toast: HTMLElement | null = null;
let toastTimer = 0;
function hideToast(): void {
  toast?.removeAttribute('data-show');
}
function showToast(words: string, stay: number, ...actions: HTMLElement[]): void {
  if (!toast) {
    toast = document.createElement('div');
    toast.className = 'mark-toast';
    toast.setAttribute('role', 'status');
    document.body.append(toast);
    toast.addEventListener('pointerenter', () => window.clearTimeout(toastTimer));
    toast.addEventListener('pointerleave', () => {
      window.clearTimeout(toastTimer);
      toastTimer = window.setTimeout(hideToast, 2000);
    });
  }
  const text = document.createElement('span');
  text.textContent = words;
  toast.replaceChildren(text, ...actions);
  window.clearTimeout(toastTimer);
  requestAnimationFrame(() => toast?.setAttribute('data-show', ''));
  toastTimer = window.setTimeout(hideToast, stay);
}
function notify(key: string, id: number, on: boolean, returned = false): void {
  const saved = key === SAVED_KEY;
  const actions: HTMLElement[] = [];
  if (!(saved && on)) {
    const undo = document.createElement('button');
    undo.type = 'button';
    undo.textContent = '되돌리기';
    undo.addEventListener('click', () => {
      if (readSet(key).has(id) === on) toggleIn(key, id);
      hideToast();
      if (!returned) return;
      // 상세에서 돌아온 화면이면 방금 완료를 누른 상세로 다시 간다
      history.forward();
      returnTimer = window.setTimeout(() => location.assign(`/deal/${id}/`), 800);
    });
    actions.push(undo);
  }
  if (on) {
    const link = document.createElement('a');
    link.href = saved ? '/my/' : '/my/#done';
    link.textContent = '찜·완료 보기';
    actions.push(link);
  }
  showToast(saved ? (on ? '찜했어요' : '찜을 뺐어요') : on ? '완료했어요' : '완료를 뺐어요', 4000, ...actions);
}

/**
 * 폰: 상세에서 완료하면 방금 보던 화면(목록·오늘의 정리 등)으로 돌아가고, 알림과 되돌리기는 돌아간 화면에 띄운다.
 * 검색이나 공유 링크로 바로 들어와 우리 화면이 앞에 없으면 상세에 그대로 있는다.
 */
const RETURN_KEY = 'modumoa:return:v1';
let returnTimer = 0;
let leaving = false;
function returnFrom(id: number): boolean {
  if (!matchMedia('(width < 640px)').matches || !location.pathname.startsWith(`/deal/${id}/`)) return false;
  if (history.length < 2 || !document.referrer || new URL(document.referrer).origin !== location.origin) return false;
  try {
    sessionStorage.setItem(RETURN_KEY, String(id));
  } catch {
    return false;
  }
  hideToast();
  leaving = true;
  // 단추가 눌린 것이 보일 만큼만 두었다가 돌아간다. 돌아가지 못했으면 여기서 알린다
  window.setTimeout(() => history.back(), 120);
  returnTimer = window.setTimeout(() => {
    leaving = false;
    arrive();
  }, 1500);
  return true;
}
function arrive(): void {
  if (leaving) return; // 상세가 다 열리기 전에 눌렀으면 떠나기 직전에 pageshow 가 온다. 알림은 돌아간 화면의 몫이다
  let id = 0;
  try {
    id = Number(sessionStorage.getItem(RETURN_KEY));
    sessionStorage.removeItem(RETURN_KEY);
  } catch {
    /* 저장소를 막아 둔 브라우저 */
  }
  if (!id || !readSet(DONE_KEY).has(id)) return;
  syncMarks();
  notify(DONE_KEY, id, true, true);
}
window.addEventListener('pagehide', () => {
  window.clearTimeout(returnTimer);
  leaving = false;
});
window.addEventListener('pageshow', (e) => {
  if (e.persisted) syncMarks(); // 되돌리기로 다시 온 상세는 완료가 눌린 채로 보관돼 있다
  arrive();
});

/**
 * 상세에서 원문을 열고 10초 넘게 있다가 돌아오면 한 번 묻는다 (10초가 안 되면 대개 둘러만 본 것이다).
 * 누르는 것은 아래의 누름 처리와 방문 기록(track.ts)이 찜·완료 단추와 똑같이 받는다.
 */
const asked = { id: 0, at: 0, left: false };
document.addEventListener('click', (e) => {
  const link = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-ask-id]');
  if (link) Object.assign(asked, { id: Number(link.dataset.askId), at: Date.now(), left: false });
});
document.addEventListener('visibilitychange', () => {
  if (!asked.id) return;
  const gap = Date.now() - asked.at;
  if (document.visibilityState === 'hidden') {
    // 원문을 열어서 가려진 때만 센다
    if (!asked.left && gap > 5000) asked.id = 0;
    asked.left = true;
    return;
  }
  const { id } = asked;
  asked.id = 0;
  if (!asked.left || gap < 10_000 || readSet(DONE_KEY).has(id)) return;
  const choice = (name: string, key: 'doneFor' | 'saveFor'): HTMLElement => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = name;
    btn.dataset[key] = String(id);
    btn.dataset.trackSection = 'return-ask';
    return btn;
  };
  showToast('참여하셨나요?', 10_000, choice('완료', 'doneFor'), ...(readSet(SAVED_KEY).has(id) ? [] : [choice('찜하기', 'saveFor')]));
});
function mark(key: string, id: number, btn: HTMLElement): void {
  const on = toggleIn(key, id);
  // 「찜·완료」에서는 누른 줄이 바로 새로 그려진다. 방문 기록(track.ts)이 읽을 상태를 누른 단추에도 남긴다
  btn.setAttribute('aria-pressed', String(on));
  if (key === DONE_KEY && on && returnFrom(id)) return;
  notify(key, id, on);
}

document.addEventListener('click', (e) => {
  const t = e.target as HTMLElement | null;
  if (!t) return;
  const inCard = t.closest<HTMLElement>('[data-done-toggle]');
  if (inCard) {
    e.preventDefault();
    const card = inCard.closest<HTMLElement>('.event-card');
    if (!card) return;
    mark(DONE_KEY, Number(card.dataset.id), inCard);
    // PC 목록: 누른 그 순간에만 도장을 찍는다. 크기만 바뀌어 옆의 것은 움직이지 않는다 (찜처럼 움직임을 끈 컴퓨터에서도 찍는다. 회사 모드에서는 하지 않는다)
    if (inCard.getAttribute('aria-pressed') === 'true' && !document.documentElement.dataset.office && matchMedia('(width >= 640px)').matches) {
      inCard.animate([{ scale: 1.55, opacity: 0.2 }, { scale: 0.93, opacity: 1, offset: 0.6 }, { scale: 1 }], { duration: 260, easing: 'cubic-bezier(.3, 0, .2, 1)' });
    }
    return;
  }
  const doneBtn = t.closest<HTMLElement>('[data-done-for]');
  if (doneBtn) {
    mark(DONE_KEY, Number(doneBtn.dataset.doneFor), doneBtn);
    return;
  }
  const saveBtn = t.closest<HTMLElement>('[data-save-for]');
  if (saveBtn) mark(SAVED_KEY, Number(saveBtn.dataset.saveFor), saveBtn);
});

// 숫자 입력 칸: 누르면 기존 값이 전체 선택되어 바로 덮어쓸 수 있고, Enter 를 누르면 입력을 마친다
const isNumericField = (el: EventTarget | null): el is HTMLInputElement =>
  el instanceof HTMLInputElement && (el.type === 'number' || el.inputMode === 'numeric' || el.inputMode === 'decimal');
let justFocused: HTMLInputElement | null = null;
document.addEventListener('focusin', (e) => {
  const el = e.target;
  if (!isNumericField(el)) return;
  justFocused = el;
  const was = el.value;
  // 백그라운드 탭에서도 동작하도록 rAF 대신 타이머를 쓴다
  window.setTimeout(() => {
    // 그사이 벌써 치기 시작했으면 친 글자를 덮지 않게 그대로 둔다
    if (document.activeElement !== el || el.value !== was) return;
    try {
      el.select();
    } catch {
      /* type=number 일부 브라우저는 select 를 지원하지 않는다 */
    }
  }, 0);
});
// 눌러서 들어온 첫 클릭은 커서를 옮기지 않게 해 전체 선택을 유지한다 (두 번째 클릭부터는 평소대로)
document.addEventListener('mouseup', (e) => {
  if (justFocused && e.target === justFocused) e.preventDefault();
  justFocused = null;
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && isNumericField(e.target)) (e.target as HTMLInputElement).blur();
});

document.addEventListener(CHANGE_EVENT, () => syncMarks());
window.addEventListener('storage', (e) => {
  if (e.key === DONE_KEY || e.key === SAVED_KEY) syncMarks();
});

syncAll();
