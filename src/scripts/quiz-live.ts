/**
 * 퀴즈 화면의 새 정답 반영 — 화면을 열 때와 앱에 다녀와 다시 볼 때 /api/quiz 를 확인한다.
 * 빌드한 정답과 받은 정답을 합쳐, 바뀐 것이 있을 때만 줄을 다시 그린다. 받지 못하면 빌드한 화면 그대로 둔다.
 */
import { APPTECH_APPS, REST, appOf, basisText, briefRows, dayOfOld, fullRow, groupApptech, groupRows, monthDay, pmText, quizName, shownOf, uniqueQuiz, waitsForPm, type QuizFeed, type QuizRow, type QuizSlot } from '../lib/apptech';
import { quizPic } from '../lib/quizPic';
import { PART_NAMES, answersOf, askParts, brandsOf, cellsOf, isBoard, isFull, linesOf, markRuns, pagesOf, placeGroups, spotStyle, tailOf, titleParts, unitsOf, viewLines, viewTall } from './quiz-split';
import { kstToday } from './store';

const box = document.getElementById('quiz-static');
const tpl = document.getElementById('quiz-row') as HTMLTemplateElement | null;
const RECHECK_MS = 60_000;
const kstDay = (iso: string) => new Date(Date.parse(iso) + 9 * 3600_000).toISOString().slice(0, 10);
const phone = matchMedia('(width < 640px)');
const $ = (q: string, root: ParentNode = document) => root.querySelector<HTMLElement>(q);

/**
 * 합치는 규칙: 받은 정답의 날짜가 화면보다 이르면 쓰지 않고(어제 것이 오늘 화면에 섞이지 않게), 늦으면 받은 것으로 바꾼다.
 * 같은 날이면 나중에 고쳐진 쪽을 믿는다: 받은 것이 더 새것이면 받은 정답으로 고치고, 화면이 더 새것이면 화면의 정답은 그대로 두고 화면에 없는 퀴즈만 더한다
 * (이름만 다르게 적힌 같은 퀴즈가 두 번 나오지 않게, 같은 앱에 정답까지 같은 것이 있으면 넣지 않는다).
 * 이어 온 지난 문제는 받은 쪽이 더 새것이면 받은 것만 쓴다 — 아직 진행 중인 것을 앞에 둔 차례다.
 */
function merge(base: { date: string; updatedAt: string; items: QuizSlot[] }, live: QuizFeed): { date: string; items: QuizSlot[] } | null {
  const at = Date.parse(live.updated_at ?? '');
  const fresh = live.items.filter((q) => q.answer.trim());
  if (!at || !fresh.length) return null;
  const day = kstDay(live.updated_at!);
  if (day < base.date) return null;
  if (day > base.date) return { date: day, items: uniqueQuiz(fresh) };
  if (at > Date.parse(base.updatedAt)) return { date: day, items: uniqueQuiz([...base.items.filter((q) => !dayOfOld(q)), ...fresh]) };
  const same = (q: QuizSlot) => appOf(q) && base.items.some((o) => appOf(o) === appOf(q) && o.answer.trim() === q.answer.trim());
  return { date: day, items: uniqueQuiz([...base.items, ...fresh.filter((q) => !same(q))], 'first') };
}

function fill(group: HTMLElement, rows: QuizRow[], app: string, label?: string, total = rows.length) {
  const list = $('[data-quiz-rows]', group);
  if (!list || !tpl) return;
  const board = Boolean($('[data-quiz-view]', group)) && isBoard(app, rows.length);
  const old = $('[data-quiz-row][data-pick] [data-t]', group)?.textContent;
  group.toggleAttribute('data-board', board);
  if (board) {
    group.style.setProperty('--tall', String(viewTall(rows, app)));
  }
  const turn = pagesOf(rows, app);
  if (turn.pages > 1) list.dataset.pages = String(turn.pages);
  else delete list.dataset.pages;
  list.replaceChildren(
    ...markRuns(rows, app).map((r, at) => {
      const el = (tpl.content.cloneNode(true) as DocumentFragment).querySelector<HTMLElement>('[data-quiz-row]')!;
      for (const [k, v] of [['t', r.title], ['p', r.short], ['s', r.sub], ['q', r.question], ['a', r.answer]]) {
        const cell = $(`[data-${k}]`, el)!;
        cell.textContent = v; // 받은 글자는 글자로만 넣는다
        if (k === 's' || k === 'q') cell.hidden = !v;
      }
      $('[data-q]', el)!.toggleAttribute('data-solo', Boolean(r.solo));
      // 빌드할 때 없던 그림은 모아 둔 파일에서 부른다
      const pic = `#g-${quizPic(r.title, r.answer, at)}`;
      el.querySelector('[data-pic] > use')!.setAttribute('href', document.getElementById(pic.slice(1)) ? pic : `/quiz-pics.svg${pic}`);
      const [lead, ask] = askParts(r.question);
      if (lead) {
        const head = document.createElement('span');
        head.dataset.leadIn = '';
        head.textContent = lead;
        $('[data-q]', el)!.replaceChildren(head, ask);
      }
      const spot = turn.spots[at];
      el.style.cssText = spotStyle(spot);
      el.dataset.page = String(spot.page);
      el.toggleAttribute('data-first', spot.top === 1);
      el.toggleAttribute('data-last', spot.last);
      const cell = $('[data-a]', el)!;
      const [head, tail] = tailOf(r.answer);
      if (tail) {
        const end = document.createElement('span');
        end.dataset.tail = '';
        end.textContent = tail;
        cell.replaceChildren(head, end);
      }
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
  if (board) {
    const names = [...list.querySelectorAll<HTMLElement>('[data-quiz-row]')];
    for (const el of names) {
      const dt = $('dt', el)!;
      dt.setAttribute('role', 'button');
      dt.tabIndex = 0;
      dt.dataset.label = '퀴즈 이름 고르기';
    }
    choose(names.find((el) => $('[data-t]', el)!.textContent === old) ?? names[0]);
  }
  for (const n of group.querySelectorAll('[data-quiz-n]')) n.textContent = String(rows.length);
  const left = $('[data-quiz-left]', group);
  if (left) left.textContent = String(Math.max(0, total - 3));
  const sum = $('[data-quiz-total]', group);
  if (sum) sum.textContent = String(total);
  group.toggleAttribute('data-rest', total > rows.length);
  const names = $('[data-names]', group);
  if (names) names.textContent = brandsOf(rows);
  const more = $('[data-past-more]', group);
  if (more) {
    const limit = Number(more.dataset.pastMore);
    more.hidden = rows.length <= limit;
    more.textContent = `${Math.max(0, rows.length - limit)}개 더 보기`;
    [...list.children].forEach((el, i) => el.toggleAttribute('data-over', i >= limit));
  }
  dots(group);
  const l = $('[data-quiz-label]', group);
  if (l && label) l.textContent = label;
}
/** 이름판: 고른 이름의 답을 위의 한자리에 보여 준다 */
function choose(row: HTMLElement) {
  const group = row.closest<HTMLElement>('[data-quiz-group]')!;
  for (const el of group.querySelectorAll<HTMLElement>('[data-quiz-row]')) {
    el.toggleAttribute('data-pick', el === row);
    $('dt', el)!.setAttribute('aria-pressed', String(el === row));
  }
  $('[data-view-name]', group)!.textContent = $('[data-t]', row)!.textContent;
  $('[data-view-sub]', group)!.textContent = $('[data-s]', row)!.textContent;
  const ask = document.createElement('p');
  ask.textContent = $('[data-q]', row)!.textContent;
  const cell = $('[data-a]', row)!;
  const ones = [...cell.querySelectorAll('[data-one]')].map((el) => el.textContent ?? '');
  $('[data-view-answers]', group)!.replaceChildren(
    ...viewLines(ones.length ? ones : [cell.textContent ?? '']).map((line) => {
      const box = document.createElement('div');
      for (const v of line) {
        const one = document.createElement('button');
        one.type = 'button';
        one.dataset.one = '';
        one.dataset.label = '정답 복사';
        one.textContent = v;
        box.append(one);
      }
      return box;
    }),
    ...(ask.textContent ? [ask] : []),
  );
}
const nameOf = (e: Event) => (e.target as Element | null)?.closest<HTMLElement>('.quiz-app[data-board] dt')?.parentElement;
document.addEventListener('click', (e) => {
  const row = phone.matches ? null : nameOf(e);
  if (row) choose(row);
});
document.addEventListener('keydown', (e) => {
  const row = e.key === 'Enter' || e.key === ' ' ? nameOf(e) : null;
  if (!row) return;
  e.preventDefault();
  choose(row);
});
/** 폰: 옆으로 넘기는 묶음의 점 (장은 scripts/quiz-split.ts 의 pagesOf). 지금 보이는 장이 길다 */
function dots(group: HTMLElement) {
  const list = $('[data-quiz-rows]', group);
  const box = $('[data-quiz-dots]', group);
  if (!list || !box) return;
  const pages = Number(list.dataset.pages) || 1;
  const need = pages > 1 ? pages : 0;
  if (box.children.length !== need) box.replaceChildren(...Array.from({ length: need }, () => document.createElement('i')));
  const wide = (list.querySelectorAll<HTMLElement>('[data-first]')[1])?.offsetLeft ?? 0;
  const step = wide - ((list.children[0] as HTMLElement | undefined)?.offsetLeft ?? 0);
  const end = list.scrollLeft + list.clientWidth >= list.scrollWidth - 4;
  const at = step > 0 ? (end && list.scrollLeft > 4 ? pages - 1 : Math.round(list.scrollLeft / step)) : 0;
  [...box.children].forEach((el, i) => el.toggleAttribute('data-on', i === at));
}
for (const group of document.querySelectorAll<HTMLElement>('.quiz-app[data-slide]')) {
  dots(group);
  $('[data-quiz-rows]', group)?.addEventListener('scroll', () => dots(group), { passive: true });
}

/** 앱별 화면: 지난 며칠에서 이어 온 문제를 그 날짜 묶음에 넣는다. 정리 글에 이미 있는 것은 그대로 두고, 묶음이 없는 날짜의 것은 돌려준다 */
function addPast(olds: QuizSlot[], app: string): QuizSlot[] {
  const lost: QuizSlot[] = [];
  for (const day of new Set(olds.map(dayOfOld))) {
    const mine = olds.filter((q) => dayOfOld(q) === day);
    const group = $(`[data-day="${day}"]`);
    if (!group) {
      lost.push(...mine);
      continue;
    }
    const cell = (el: HTMLElement, k: string) => $(`[data-${k}]`, el)?.textContent ?? '';
    const have = [...group.querySelectorAll<HTMLElement>('[data-quiz-row]')].map((el) => ({ name: cell(el, 't'), note: cell(el, 's'), question: cell(el, 'q'), answer: cell(el, 'a') }));
    const add = groupRows(app, mine.map((q) => fullRow(q, '', app))).rows.map((r) => ({ name: r.title, note: '', question: r.question, answer: r.answer }));
    const all = uniqueQuiz([...have, ...add], 'first');
    if (all.length > have.length) fill(group, all.map((q) => ({ title: q.name, sub: q.note, question: q.question, answer: q.answer })), app);
  }
  return lost;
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

  let shownDate = base.date;
  /** 폰: 오늘 토스 정답이 오전 것 하나뿐이면 아래에 오후 자리를 비워 둔다 */
  const pmSlot = () => {
    const el = base.mode === 'all' ? $('[data-quiz-group="toss"]') : null;
    if (!el) return;
    const rows = [...el.querySelectorAll('[data-quiz-row]')].map((r) => ({ title: $('[data-t]', r)!.textContent ?? '', sub: $('[data-s]', r)!.textContent ?? '', question: '', answer: '' }));
    el.toggleAttribute('data-next', shownDate === kstToday().iso && waitsForPm(rows));
    text('.quiz-next > [data-pm]', pmText(new Date(Date.now() + 9 * 3600_000).getUTCHours()));
  };
  pmSlot();

  const draw = (date: string, items: QuizSlot[], at: string) => {
    shownDate = date;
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
        const g = a.key === REST.key ? { rows: a.slots.map((q) => fullRow(q, date)), label: undefined } : groupRows(a.label, briefRows(shownOf(a.key, a.slots), a.label));
        fill(el, g.rows, a.key === REST.key ? '' : a.label, g.label, a.slots.length);
        units.push({ key: a.key, units: unitsOf(g.rows, a.key === REST.key ? undefined : a.label) });
        now[a.key] = el.hidden || el.hasAttribute('data-empty') ? '' : el.style.getPropertyValue('--col').trim();
        if (a.key === REST.key) el.hidden = !a.slots.length;
        else el.toggleAttribute('data-empty', !a.slots.length);
      }
      // PC 두 단의 자리를 새 개수에 맞춘다
      for (const [key, p] of Object.entries(placeGroups(units, now))) {
        const el = $(`[data-quiz-group="${key}"]`)!;
        el.style.setProperty('--col', p.col);
        el.style.setProperty('--row', p.row);
        el.toggleAttribute('data-wide', p.wide);
        const show = el.hasAttribute('data-board') ? undefined : p.show;
        el.toggleAttribute('data-cap', show !== undefined);
        el.querySelectorAll('[data-quiz-row]').forEach((row, i) => row.toggleAttribute('data-over', show !== undefined && i >= show));
      }
      pmSlot();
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
      let mine = base.mode === 'all' ? live.items : (groupApptech(live.items).apps.find((a) => a.key === base.mode)?.slots ?? []);
      if (base.mode !== 'all') {
        const olds = mine.filter(dayOfOld);
        const now = mine.filter((q) => !dayOfOld(q));
        keepPlace(() => (mine = [...now, ...addPast(olds, APPTECH_APPS.find((a) => a.key === base.mode)!.label)]));
      }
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
    if (document.visibilityState !== 'visible') return;
    pmSlot();
    void check();
  });
}
