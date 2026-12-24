/**
 * 퀴즈 화면의 새 정답 반영 — 화면을 열 때와 앱에 다녀와 다시 볼 때 /api/quiz 를 확인한다.
 * 빌드한 정답과 받은 정답을 합쳐, 바뀐 것이 있을 때만 줄을 다시 그린다. 받지 못하면 빌드한 화면 그대로 둔다.
 */
import { APPTECH_APPS, REST, appOf, basisText, briefRow, fullRow, groupApptech, groupRows, monthDay, quizName, uniqueQuiz, type QuizFeed, type QuizRow, type QuizSlot } from '../lib/apptech';
import { PART_NAMES, answersOf, cellsOf, isFull, linesOf, markRuns, pagesOf, placeGroups, spotStyle, titleParts, unitsOf } from './quiz-split';
import { kstToday } from './store';

const box = document.getElementById('quiz-static');
const tpl = document.getElementById('quiz-row') as HTMLTemplateElement | null;
const RECHECK_MS = 60_000;
const kstDay = (iso: string) => new Date(Date.parse(iso) + 9 * 3600_000).toISOString().slice(0, 10);
const phone = matchMedia('(width < 640px)');
const $ = (q: string, root: ParentNode = document) => root.querySelector<HTMLElement>(q);

/**
 * 합치는 규칙: 받은 정답의 날짜가 화면보다 이르면 쓰지 않고(어제 것이 오늘 화면에 섞이지 않게), 늦으면 받은 것으로 바꾼다.
 * 같은 날이면 나중에 고쳐진 쪽을 믿는다: 받은 것이 더 새것이면 합치고, 화면이 더 새것이면 화면에 정답이 하나도 없는 앱의 것만 더한다.
 */
function merge(base: { date: string; updatedAt: string; items: QuizSlot[] }, live: QuizFeed): { date: string; items: QuizSlot[] } | null {
  const at = Date.parse(live.updated_at ?? '');
  const fresh = live.items.filter((q) => q.answer.trim());
  if (!at || !fresh.length) return null;
  const day = kstDay(live.updated_at!);
  if (day < base.date) return null;
  if (day > base.date) return { date: day, items: uniqueQuiz(fresh) };
  const newer = at > Date.parse(base.updatedAt);
  const have = new Set(base.items.map(appOf));
  return { date: day, items: uniqueQuiz([...base.items, ...(newer ? fresh : fresh.filter((q) => !have.has(appOf(q))))]) };
}

function fill(group: HTMLElement, rows: QuizRow[], app: string, label?: string) {
  const list = $('[data-quiz-rows]', group);
  if (!list || !tpl) return;
  const turn = $('[data-quiz-dots]', group) ? pagesOf(rows, app) : undefined;
  if (turn && turn.pages > 1) list.dataset.pages = String(turn.pages);
  else delete list.dataset.pages;
  list.replaceChildren(
    ...markRuns(rows, app).map((r, at) => {
      const el = (tpl.content.cloneNode(true) as DocumentFragment).querySelector<HTMLElement>('[data-quiz-row]')!;
      for (const [k, v] of [['t', r.title], ['p', r.short], ['s', r.sub], ['q', r.question], ['a', r.answer]]) {
        const cell = $(`[data-${k}]`, el)!;
        cell.textContent = v; // 받은 글자는 글자로만 넣는다
        if (k === 's' || k === 'q') cell.hidden = !v;
      }
      const spot = turn?.spots[at];
      if (spot) {
        el.style.cssText = spotStyle(spot);
        el.toggleAttribute('data-first', spot.top === 1);
        el.toggleAttribute('data-last', spot.last);
      }
      const cell = $('[data-a]', el)!;
      cell.toggleAttribute('data-long', r.answer.length > 20);
      const many = answersOf(r.answer, app);
      if (many.length > 1) {
        cell.dataset.many = '';
        cell.toggleAttribute('data-full', isFull(many));
        const cells = cellsOf(linesOf(many));
        cell.replaceChildren(
          ...many.flatMap((v, i) => {
            const one = document.createElement('button');
            one.type = 'button';
            one.dataset.one = '';
            one.toggleAttribute('data-lead', cells[i].lead);
            one.style.setProperty('--w', String(cells[i].span));
            if (v.length > 4) one.dataset.len = String(Math.min(v.length, 6));
            one.dataset.label = '정답 복사';
            one.textContent = v;
            if (!i) return [one];
            const gap = document.createElement('i');
            gap.textContent = ', ';
            return [gap, one];
          }),
        );
      }
      $('[data-t]', el)!.replaceChildren(
        ...titleParts(r.title, app).map((v, i) => {
          const part = document.createElement('span');
          part.dataset.part = PART_NAMES[i];
          part.textContent = v;
          return part;
        }),
      );
      el.dataset.run = String(r.run);
      if (r.run > 1) el.style.setProperty('--run', String(r.run));
      if (r.run !== 1) {
        const sub = document.createElement('small');
        sub.textContent = r.sub;
        $('[data-r]', el)!.replaceChildren(r.round, sub);
      }
      return el;
    }),
  );
  for (const n of group.querySelectorAll('[data-quiz-n]')) n.textContent = String(rows.length);
  dots(group);
  const l = $('[data-quiz-label]', group);
  if (l && label) l.textContent = label;
}
/** 폰 전체 화면: 옆으로 넘기는 묶음의 점 (장은 scripts/quiz-split.ts 의 pagesOf). 지금 보이는 장이 길다 */
function dots(group: HTMLElement) {
  const list = $('[data-quiz-rows]', group);
  const box = $('[data-quiz-dots]', group);
  if (!list || !box) return;
  const pages = Number(list.dataset.pages) || 1;
  if (box.children.length !== pages) box.replaceChildren(...Array.from({ length: pages }, () => document.createElement('i')));
  const wide = (list.querySelectorAll<HTMLElement>('[data-first]')[1])?.offsetLeft ?? 0;
  const step = wide - ((list.children[0] as HTMLElement | undefined)?.offsetLeft ?? 0);
  const end = list.scrollLeft + list.clientWidth >= list.scrollWidth - 4;
  const at = step > 0 ? (end && list.scrollLeft > 4 ? pages - 1 : Math.round(list.scrollLeft / step)) : 0;
  [...box.children].forEach((el, i) => el.toggleAttribute('data-on', i === at));
}
for (const group of document.querySelectorAll<HTMLElement>('.quiz-all [data-quiz-group]')) {
  dots(group);
  $('[data-quiz-rows]', group)?.addEventListener('scroll', () => dots(group), { passive: true });
}

const text = (q: string, v: string) => {
  const el = $(q);
  if (el) el.textContent = v;
};

/** 폰: 내려 보던 중에 위쪽에 줄이 늘어도 보고 있던 정답이 같은 자리에 있게 스크롤을 맞춘다 */
function keepPlace(change: () => void) {
  const view = document.getElementById('page-scroll');
  if (!phone.matches || !view?.scrollTop) return change();
  const top = view.getBoundingClientRect().top;
  const find = (ok: (el: HTMLElement) => boolean) => [...document.querySelectorAll<HTMLElement>('.quiz-body [data-quiz-row]')].find((el) => el.offsetParent && ok(el));
  const name = (el: HTMLElement) => `${el.closest('[data-quiz-group]')?.getAttribute('data-quiz-group')} ${$('[data-t]', el)?.textContent}`;
  const old = find((el) => el.getBoundingClientRect().bottom > top);
  const key = old && name(old);
  const y = old?.getBoundingClientRect().top ?? 0;
  change();
  const now = key && find((el) => name(el) === key);
  if (now) view.scrollTop += now.getBoundingClientRect().top - y;
}

if (box?.textContent && tpl) {
  const base = JSON.parse(box.textContent) as { mode: string; date: string; updatedAt: string; items: QuizSlot[] };
  let drawn = JSON.stringify(base.items);
  let checkedAt = 0;

  const draw = (date: string, items: QuizSlot[], at: string) => {
    const today = kstToday().iso;
    const { apps, rest } = groupApptech(items);
    text('[data-quiz-date]', `${date.slice(0, 4)}년 ${monthDay(date)}`);
    const time = $('[data-quiz-time]');
    if (time && Date.parse(at) > Date.parse(base.updatedAt)) {
      time.setAttribute('datetime', at);
      const k = new Date(Date.parse(at) + 9 * 3600_000).toISOString();
      time.textContent = `${k.slice(5, 7)}.${k.slice(8, 10)} ${k.slice(11, 16)} 갱신`;
    }
    text('[data-quiz-basis]', basisText(date, today));
    if (base.mode === 'all') {
      const units: { key: string; units: number }[] = [];
      const now: Record<string, string> = {};
      for (const a of [...apps, { ...REST, slots: rest }]) {
        const el = $(`[data-quiz-group="${a.key}"]`);
        if (!el) continue;
        const g = a.key === REST.key ? { rows: a.slots.map((q) => fullRow(q, date)), label: undefined } : groupRows(a.label, a.slots.map((q) => briefRow(q, a.label)));
        fill(el, g.rows, a.key === REST.key ? '' : a.label, g.label);
        units.push({ key: a.key, units: unitsOf(g.rows) });
        now[a.key] = el.hidden ? '' : el.style.getPropertyValue('--col').trim();
        el.hidden = a.slots.length === 0;
      }
      // PC 두 단의 자리를 새 개수에 맞춘다
      for (const [key, p] of Object.entries(placeGroups(units, now))) {
        const el = $(`[data-quiz-group="${key}"]`)!;
        el.style.setProperty('--col', p.col);
        el.style.setProperty('--row', p.row);
        el.toggleAttribute('data-wide', p.wide);
        el.toggleAttribute('data-cap', p.show !== undefined);
        el.querySelectorAll('[data-quiz-row]').forEach((row, i) => row.toggleAttribute('data-over', p.show !== undefined && i >= p.show));
      }
      const waiting = apps.filter((a) => !a.slots.length);
      text('#quiz-waiting [data-names]', waiting.map((a) => `${a.label}(${a.hint})`).join(' · '));
      const note = $('#quiz-waiting');
      if (note) note.hidden = !waiting.length;
      return;
    }
    const app = APPTECH_APPS.find((a) => a.key === base.mode)!;
    const el = $(`[data-quiz-group="${app.key}"]`)!;
    fill(el, groupRows(app.label, items.map((q) => fullRow(q, date, app.label))).rows, app.label);
    $('#quiz-none')!.hidden = true;
    const name = quizName(app, items);
    text('[data-quiz-name]', name);
    $('#quiz-no-main')!.hidden = name === app.main;
  };

  let turn = 0;
  const check = async () => {
    if (Date.now() - checkedAt < RECHECK_MS) return;
    checkedAt = Date.now();
    const mineTurn = ++turn;
    try {
      // QuizHead 가 먼저 불러 둔 것을 쓴다
      const w = window as { quizFeed?: Promise<Response> };
      const first = w.quizFeed;
      delete w.quizFeed;
      const res = await (first ?? fetch('/api/quiz', { headers: { Accept: 'application/json' } }));
      if (!res.ok) return;
      const live = (await res.json()) as QuizFeed;
      if (!Array.isArray(live?.items) || mineTurn !== turn) return; // 늦게 온 옛 답은 버린다
      // 앱별 화면은 그 앱의 정답만 본다
      const mine = base.mode === 'all' ? live.items : (groupApptech(live.items).apps.find((a) => a.key === base.mode)?.slots ?? []);
      // 오늘 정답이 없는 앱별 화면에는 오늘 받은 것만 넣는다 (지난 정답은 아래에 따로 있다)
      const next = merge({ ...base, date: base.date || kstToday().iso }, { updated_at: live.updated_at, items: mine });
      if (!next || JSON.stringify(next.items) === drawn) return;
      drawn = JSON.stringify(next.items);
      keepPlace(() => draw(next.date, next.items, live.updated_at!));
    } catch {
      // 받지 못하면 빌드한 화면 그대로
    } finally {
      document.documentElement.removeAttribute('data-quiz-wait');
    }
  };
  void check();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void check();
  });
}
