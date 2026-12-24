/** 파킹통장 — 금액을 바꾸면 금리·이자를 다시 계산하고 표의 줄을 순위대로 옮긴다 (금리 비교 · 금액별 순위) */
import './foldover';
import { bindAmountInput, effectiveRate, parkingInterest, RULER_STEP, rulerAmount, rulerAt, won, wonExact, type Tier } from '../lib/calc';

const input = document.getElementById('amount-input') as HTMLInputElement | null;
const table = document.getElementById('parking-table');
if (input && table) {
  const tbody = table.querySelector('tbody')!;
  const rows = Array.from(tbody.querySelectorAll<HTMLElement>('[data-row]')).map((el) => ({
    el,
    tiers: JSON.parse(el.dataset.tiers || '[]') as Tier[],
    max: Number(el.dataset.max || 0),
    name: el.dataset.name || '',
  }));
  const quick = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-amount]'));
  const ruler = quick[0]?.parentElement;
  const range = document.getElementById('amount-range') as HTMLInputElement | null;
  /** 손잡이의 돈다발: 1,000만 원마다 한 겹 (lib/cashStack.ts) */
  const stacks = Array.from(ruler?.querySelectorAll('[data-stack]') ?? []);
  /** 막대의 손잡이를 옮기고 금액만큼 다발을 두껍게 한다 */
  const place = (amount: number, at: number) => {
    ruler?.style.setProperty('--at', String(at));
    const thick = Math.min(stacks.length - 1, Math.floor(amount / 10_000_000));
    stacks.forEach((s, i) => s.toggleAttribute('data-on', i === thick));
    if (!range) return;
    if (range.valueAsNumber !== at) range.valueAsNumber = at;
    range.setAttribute('aria-valuetext', `${won(amount)}원`);
  };
  const set = (id: string, text: string) => {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
    // PC 에서 같은 값을 쓰는 곳 (금액별 화면은 제목의 금액도)
    for (const same of document.querySelectorAll(`[data-same="${id}"]`)) same.textContent = text;
  };

  /** 금액 칸의 상한 (1,000억 원) — 이자 계산기에서 넘겨받는 금액도 여기까지다 */
  const MAX_AMOUNT = 100_000_000_000;
  const limitEl = document.getElementById('amount-limit');
  const show = (id: string, on: boolean) => {
    const el = document.getElementById(id);
    if (el) el.hidden = !on;
  };

  function recalc(amount: number) {
    // 0원이면 비교할 것이 없다 — 순위를 매기지 않고(표의 순서도 그대로) 금액을 넣어 달라고 한다
    const empty = amount <= 0;
    show('best-line', !empty);
    show('amount-empty', empty);
    const ranked = rows.map((r) => ({ ...r, eff: effectiveRate(amount, r.tiers), day: parkingInterest(amount, r.tiers, 1).net, month: parkingInterest(amount, r.tiers, 30).net }));
    if (!empty) ranked.sort((a, b) => b.eff - a.eff || b.max - a.max);
    ranked.forEach((r, i) => {
      const eff = r.el.querySelector<HTMLElement>('[data-eff]')!;
      r.el.querySelector('[data-rank]')!.textContent = empty ? '—' : String(i + 1);
      eff.textContent = empty ? '—' : r.eff.toFixed(2);
      // 금리 숫자 뒤의 % 는 숫자가 있을 때만 보인다
      const unit = eff.nextElementSibling as HTMLElement | null;
      if (unit) unit.hidden = empty;
      r.el.querySelector('[data-day]')!.textContent = won(r.day);
      r.el.querySelector('[data-month]')!.textContent = won(r.month);
    });
    // 순서가 그대로면 줄을 건드리지 않는다 (막대를 끄는 동안 자주 불린다)
    if (!empty && ranked.some((r, i) => tbody.children[i] !== r.el)) tbody.append(...ranked.map((r) => r.el));
    const best = ranked[0];
    if (best && !empty) {
      set('amount-label', wonExact(amount));
      // 금액이 아주 적어 이자가 모두 0원이면 「가장 많이 주는 곳」이라고 할 수 없다
      set('best-lead', best.month > 0 ? '가장 많이 주는 곳은' : '실효 금리가 가장 높은 곳은');
      set('best-name', best.name);
      set('best-day', won(best.day));
      set('best-month', won(best.month));
      set('gap-year', won(Math.round((best.eff - ranked[ranked.length - 1].eff) * amount) / 100));
    }
    for (const b of quick) b.dataset.active = String(Number(b.dataset.amount) === amount);
    if (ruler?.dataset.drag === undefined) place(amount, rulerAt(amount));
  }

  const parse = (v: string) => Math.min(MAX_AMOUNT, Number(v.replace(/[^\d]/g, '')) || 0);
  bindAmountInput(input, () => recalc(parse(input.value)), {
    max: MAX_AMOUNT,
    onLimit: (hit) => {
      if (limitEl) limitEl.hidden = !hit;
    },
  });
  const choose = (amount: number) => {
    input.value = won(amount);
    if (limitEl) limitEl.hidden = true;
    recalc(amount);
  };
  // 폰: 금액을 누르면 고르는 단추가 펼쳐지고, 단추를 고르거나 다른 곳을 누르면 말려 올라간다 (모양은 phone/parking.css, PC 는 늘 막대)
  const ask = input.closest<HTMLElement>('.parking-ask');
  // 폰: 처음 누르면 금액 고르는 칸만 펼친다(입력칸에는 들어가지 않는다). 펼쳐진 채로 금액을 누르면 그때 직접 적는다
  const phone = matchMedia('(width < 640px) and (pointer: coarse)');
  const typing = (on: boolean) => (input.readOnly = !on && phone.matches);
  const isOpen = () => !!ask?.hasAttribute('data-open');
  const fold = (open: boolean) => {
    ask?.toggleAttribute('data-open', open);
    if (!open) typing(false);
  };
  typing(false);
  phone.addEventListener('change', () => typing(false));
  let pressed = false; // 손가락으로 누르는 중 (키보드·낭독기로 들어온 것과 가른다)
  let first = false; // 접혀 있을 때 누른 것
  input.addEventListener('pointerdown', () => {
    pressed = true;
    first = phone.matches && !isOpen();
    if (!first) typing(true);
  });
  input.addEventListener('mousedown', (e) => first && e.preventDefault());
  input.addEventListener('click', () => {
    if (!pressed) first = phone.matches && !isOpen();
    pressed = false;
    if (first) input.blur();
    else if (input.readOnly || document.activeElement !== input) {
      typing(true);
      input.focus();
    }
    fold(true);
  });
  input.addEventListener('focus', () => {
    if (!pressed) typing(true);
    fold(true);
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === 'Escape') fold(false);
  });
  const outside = (at: EventTarget | null) => !ruler?.contains(at as Node) && !input.closest('label')?.contains(at as Node);
  document.addEventListener('pointerdown', (e) => outside(e.target) && fold(false));
  ask?.addEventListener('focusout', (e) => e.relatedTarget && outside(e.relatedTarget) && fold(false));
  if (document.activeElement === input) fold(true);

  for (const b of quick)
    b.addEventListener('click', () => {
      choose(Number(b.dataset.amount));
      if (!ask?.hasAttribute('data-open')) return;
      fold(false);
      input.blur(); // 자판도 함께 내린다
    });

  // PC 막대: 손잡이는 마우스를 그대로 따라오고, 금액은 1,000만 원씩 바뀐다. 놓으면 고른 금액의 자리에 붙는다.
  // 그 사이의 금액은 금액 칸에 직접 적는다
  if (range && ruler) {
    let later = 0;
    range.addEventListener('input', () => {
      const at = range.valueAsNumber;
      ruler.dataset.drag = '';
      const amount = rulerAmount(at);
      place(amount, at);
      if (won(amount) === input.value) return;
      input.value = won(amount);
      // 끄는 동안에는 손잡이와 금액만 바꾸고, 순위와 이자는 잠깐 멈췄을 때 바꾼다 (줄이 계속 자리를 바꾸면 버벅이고 어지럽다)
      clearTimeout(later);
      later = window.setTimeout(() => choose(amount), 110);
    });
    const settle = () => {
      if (ruler.dataset.drag === undefined) return;
      delete ruler.dataset.drag;
      clearTimeout(later);
      choose(rulerAmount(range.valueAsNumber));
    };
    // 처음 자리로 되돌려 놓으면 change 가 오지 않으므로 손을 떼는 것도 함께 듣는다
    for (const end of ['change', 'pointerup', 'pointercancel']) range.addEventListener(end, settle);
    range.addEventListener('keydown', (e) => {
      const go = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -2, PageUp: 2 }[e.key];
      if (!go) return;
      e.preventDefault();
      // 직접 적은 금액(3,500만 원 등)에서는 그쪽의 다음 1,000만 원 자리부터 센다
      const now = (rulerAt(parse(input.value)) * 100_000_000) / RULER_STEP;
      const next = go > 0 ? Math.floor(now) + go : Math.ceil(now) + go;
      choose(rulerAmount(Math.min(1, Math.max(0, (next * RULER_STEP) / 100_000_000))));
    });
  }

  // 계산기 등에서 ?amount= 로 넘어온 금액을 받는다
  const fromUrl = parse(new URLSearchParams(location.search).get('amount') || '');
  // 이 스크립트가 붙기 전에 넣은 금액이 있으면 그것이 먼저다
  if (input.value !== input.defaultValue) recalc(parse(input.value));
  else if (fromUrl > 0) {
    input.value = won(fromUrl);
    recalc(fromUrl);
  }
}
