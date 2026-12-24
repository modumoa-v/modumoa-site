/** 파킹통장 — 금액을 바꾸면 금리·이자를 다시 계산하고 표의 줄을 순위대로 옮긴다 (금리 비교 · 금액별 순위) */
import { bindAmountInput, effectiveRate, parkingInterest, RULER_STEPS, rulerAt, won, wonExact, type Tier } from '../lib/calc';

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
      if (!empty) tbody.appendChild(r.el);
    });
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
    ruler?.style.setProperty('--at', String(rulerAt(amount)));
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
  for (const b of quick) b.addEventListener('click', () => choose(Number(b.dataset.amount)));

  // PC 눈금: 손잡이를 끌면 1,000만 원씩 옮겨 간다
  if (ruler) {
    const wide = matchMedia('(width >= 640px)');
    let from: number | null = null;
    ruler.addEventListener('pointerdown', (e) => (from = wide.matches && e.button === 0 ? e.clientX : null));
    ruler.addEventListener('pointermove', (e) => {
      if (from === null || (!ruler.hasPointerCapture(e.pointerId) && Math.abs(e.clientX - from) < 4)) return;
      ruler.setPointerCapture(e.pointerId);
      const box = ruler.getBoundingClientRect();
      const inset = parseFloat(getComputedStyle(ruler).getPropertyValue('--in'));
      const at = (e.clientX - box.left - inset) / (box.width - inset * 2);
      const amount = RULER_STEPS.reduce((a, b) => (Math.abs(rulerAt(b) - at) < Math.abs(rulerAt(a) - at) ? b : a));
      if (won(amount) !== input.value) choose(amount);
    });
    for (const end of ['pointerup', 'pointercancel']) ruler.addEventListener(end, () => (from = null));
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
