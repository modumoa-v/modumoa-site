/**
 * 모든 페이지 공통: 이벤트 카드·목록의 D-day 보정과 완료/찜 표시.
 * 페이지는 빌드 시점 날짜로 만들어지므로, 방문 시점의 한국 날짜로 D-day 를 다시 계산한다.
 */
import './mine';
import { CHANGE_EVENT, DONE_KEY, SAVED_KEY, daysBetween, kstToday, readSet, toggleIn } from './store';

const DDAY_COLORS = ['bg-rose-500', 'text-white', 'bg-amber-100', 'text-amber-800', 'bg-slate-100', 'text-slate-600', 'bg-slate-200', 'text-slate-500'];

export function refreshDdays(root: ParentNode = document): void {
  const today = kstToday().iso;
  root.querySelectorAll<HTMLElement>('[data-dday]').forEach((badge) => {
    const deadline = badge.closest<HTMLElement>('[data-deadline]')?.dataset.deadline;
    if (!deadline) return;
    const diff = daysBetween(today, deadline);
    badge.textContent = diff < 0 ? '마감' : diff === 0 ? (badge.dataset.dday === 'long' ? '오늘 마감' : 'D-DAY') : `D-${diff}`;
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
    card.classList.toggle('is-saved', saved.has(id));
    const btn = card.querySelector<HTMLButtonElement>('[data-done-toggle]');
    if (!btn) return;
    btn.setAttribute('aria-pressed', String(isDone));
  });

  // 메인의 추천 티켓: 상세에서 완료하면 찢긴 모습으로 보인다
  root.querySelectorAll<HTMLElement>('.coupon[data-pick]').forEach((li) => li.classList.toggle('is-done', done.has(Number(li.dataset.pick))));

  root.querySelectorAll<HTMLElement>('[data-done-for]').forEach((btn) => {
    const on = done.has(Number(btn.dataset.doneFor));
    btn.setAttribute('aria-pressed', String(on));
    const label = btn.querySelector<HTMLElement>('[data-label]');
    if (label) label.textContent = btn.hasAttribute('data-short') ? '완료' : on ? '참여 완료' : '완료 표시';
  });
  root.querySelectorAll<HTMLElement>('[data-save-for]').forEach((btn) => {
    const on = saved.has(Number(btn.dataset.saveFor));
    btn.setAttribute('aria-pressed', String(on));
    const label = btn.querySelector<HTMLElement>('[data-label]');
    if (label) label.textContent = btn.hasAttribute('data-short') ? '찜' : on ? '찜함' : '찜하기'; // 카드에서는 색만 바뀐다
  });

  // 홈 탭 줄의 「찜」 — 찜한 것이 있을 때만 보인다
  const tab = document.getElementById('tab-mine');
  if (tab) {
    tab.hidden = !saved.size;
    if (tab.lastElementChild) tab.lastElementChild.textContent = saved.size > 99 ? '99+' : String(saved.size);
  }
  const count = document.querySelector<HTMLElement>('[data-my-count]');
  if (count) {
    const n = saved.size;
    count.hidden = !n;
    count.textContent = n > 99 ? '99+' : String(n);
    count.setAttribute('aria-label', `찜 ${n}건`);
  }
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
 * 「완료 숨김」을 켜 두면 카드가 바로 사라지므로 완료는 켤 때도 되돌리기를 준다.
 */
let toast: HTMLElement | null = null;
let toastTimer = 0;
function hideToast(): void {
  toast?.removeAttribute('data-show');
}
function notify(key: string, id: number, on: boolean): void {
  if (!toast) {
    toast = document.createElement('div');
    toast.className = 'mark-toast';
    toast.setAttribute('role', 'status');
    document.body.append(toast);
    toast.addEventListener('pointerenter', () => window.clearTimeout(toastTimer));
    toast.addEventListener('pointerleave', () => (toastTimer = window.setTimeout(hideToast, 2000)));
  }
  const text = document.createElement('span');
  const saved = key === SAVED_KEY;
  text.textContent = saved ? (on ? '찜했어요' : '찜을 뺐어요') : on ? '완료로 표시했어요' : '완료 표시를 풀었어요';
  toast.replaceChildren(text);
  if (!(saved && on)) {
    const undo = document.createElement('button');
    undo.type = 'button';
    undo.textContent = '되돌리기';
    undo.addEventListener('click', () => {
      if (readSet(key).has(id) === on) toggleIn(key, id);
      hideToast();
    });
    toast.append(undo);
  }
  if (on) {
    const link = document.createElement('a');
    link.href = saved ? '/my/' : '/my/#done';
    link.textContent = '찜·완료 보기';
    toast.append(link);
  }
  window.clearTimeout(toastTimer);
  requestAnimationFrame(() => toast?.setAttribute('data-show', ''));
  toastTimer = window.setTimeout(hideToast, 4000);
}

/** 티켓에서 떨어지는 조각 하나. 화면에 띄워 그리므로 다른 것을 밀지 않는다 */
function drop(x: number, y: number, w: number, h: number, color: string, heart: boolean): void {
  const bit = document.createElement('i');
  bit.className = heart ? 'fx-bit is-heart' : 'fx-bit';
  bit.setAttribute('aria-hidden', 'true');
  bit.style.cssText = `left:${x}px;top:${y}px;width:${w}px;height:${h}px;background:${color}`;
  document.body.append(bit);
  const fall = bit.animate(
    [
      { transform: 'none', opacity: 1 },
      { transform: 'translate(5px,-10px) rotate(10deg)', opacity: 1, offset: 0.22 },
      { transform: 'translate(20px,96px) rotate(58deg)', opacity: 0 },
    ],
    { duration: 680, easing: 'cubic-bezier(.35,0,.75,.7)' },
  );
  fall.onfinish = () => bit.remove();
  fall.oncancel = () => bit.remove();
}
/** 찜한 티켓의 작은 모습이 머리글의 「찜·완료」로 날아 들어간다 */
function fly(from: DOMRect, color: string): void {
  const box = document.querySelector<HTMLElement>('[data-my-count]')?.closest('a');
  const to = box?.getBoundingClientRect();
  if (!box || !to?.width || to.bottom < 0) return;
  const w = 54;
  const h = 46;
  const x = from.left + from.width / 2 - w / 2;
  const y = from.top + from.height / 2 - h / 2;
  const dx = to.left + to.width / 2 - w / 2 - x;
  const dy = to.top + to.height / 2 - h / 2 - y;
  const mini = document.createElement('i');
  mini.className = 'fx-bit is-ticket';
  mini.setAttribute('aria-hidden', 'true');
  mini.style.cssText = `left:${x}px;top:${y}px;width:${w}px;height:${h}px;--tint:${color}`;
  document.body.append(mini);
  const go = mini.animate(
    [
      { transform: 'scale(.7)', opacity: 0 },
      { transform: 'translate(0,-16px) rotate(-7deg)', opacity: 1, offset: 0.2 },
      { transform: `translate(${dx * 0.62}px,${dy * 0.8 - 26}px) rotate(9deg) scale(.8)`, opacity: 1, offset: 0.68 },
      { transform: `translate(${dx}px,${dy}px) rotate(0) scale(.26)`, opacity: 0.5 },
    ],
    { duration: 720, easing: 'cubic-bezier(.45,.05,.4,1)' },
  );
  go.onfinish = () => {
    mini.remove();
    box.animate([{ transform: 'none' }, { transform: 'scale(1.09)' }, { transform: 'none' }], { duration: 240, easing: 'ease-out' });
  };
  go.oncancel = () => mini.remove();
}
/** 찜은 하트 펀치, 완료는 절취선 찢기 (PC). 모양이 남는 부분은 global.css 의 「티켓 반응」 */
function react(btn: HTMLElement, saved: boolean): void {
  if (!matchMedia('(width >= 640px)').matches || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const row = btn.closest('.event-card');
  const ticket = row ? row.querySelector<HTMLElement>('.ec-tile') : (btn.closest<HTMLElement>('.coupon') ?? btn.closest('.deal-main')?.querySelector<HTMLElement>('.deal-coupon'));
  if (!ticket) return;
  const box = ticket.getBoundingClientRect();
  if (!box.width) return;
  const color = getComputedStyle(ticket).getPropertyValue('--tint');
  if (saved) {
    ticket.animate([{ transform: 'none' }, { transform: `scale(${row ? 0.86 : 0.975})` }, { transform: 'none' }], { duration: 190, easing: 'ease-out' });
    const own = btn.closest('.coupon') ? btn.querySelector('svg')?.getBoundingClientRect() : ticket.querySelector('.tk-hole')?.getBoundingClientRect();
    if (own?.width) drop(own.left, own.top, own.width, own.height, color, true);
    else drop(box.right - 19, box.top + 4, 13, 13, color, true);
    fly(box, color);
  } else if (row) {
    drop(box.right - 16, box.top, 16, box.height, color, false);
  } else {
    ticket.querySelector('.deal-stub, .cp-stub')?.animate([{ transform: 'none', offset: 0 }, { transform: 'translate(16px,12px) rotate(8deg)', offset: 0.45 }], { duration: 420, easing: 'cubic-bezier(.3,.7,.4,1)' });
  }
}
function mark(key: string, id: number, btn: HTMLElement): void {
  const on = toggleIn(key, id);
  // 「찜·완료」에서는 누른 줄이 바로 새로 그려진다. 방문 기록(track.ts)이 읽을 상태를 누른 단추에도 남긴다
  btn.setAttribute('aria-pressed', String(on));
  if (on) react(btn, key === SAVED_KEY);
  notify(key, id, on);
}

document.addEventListener('click', (e) => {
  const t = e.target as HTMLElement | null;
  if (!t) return;
  const inCard = t.closest<HTMLElement>('[data-done-toggle]');
  if (inCard) {
    e.preventDefault();
    const card = inCard.closest<HTMLElement>('.event-card');
    if (card) mark(DONE_KEY, Number(card.dataset.id), inCard);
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
  // 백그라운드 탭에서도 동작하도록 rAF 대신 타이머를 쓴다
  window.setTimeout(() => {
    if (document.activeElement !== el) return;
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
