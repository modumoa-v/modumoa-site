/**
 * 관리자 화면 (/admin/). Worker 가 비밀번호 확인 뒤에만 내준다.
 *
 * 로그에 담긴 글자는 방문자의 브라우저에서 온 것이므로, 화면에 넣을 때는
 * 반드시 textContent 로만 넣는다 (innerHTML 금지).
 * 아래 문자열 안의 스크립트에는 백틱과 달러-중괄호를 쓰지 않는다.
 */
export function adminPage() {
  return PAGE;
}

const PAGE = `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>모두모아 관리자</title>
<style>
  :root {
    color-scheme: light;
    --page: #f6f7f9; --surface: #ffffff; --line: #e4e6ea;
    --text: #191919; --text-2: #666666; --series: #257de0; --track: #eef0f3; --warn: #b45309;
  }
  @media (prefers-color-scheme: dark) {
    :root {
      color-scheme: dark;
      --page: #111111; --surface: #191919; --line: #2c2c2c;
      --text: #efefef; --text-2: #9c9c9c; --series: #338ced; --track: #262626; --warn: #f2a600;
    }
  }
  * { box-sizing: border-box; }
  body { margin: 0; background: var(--page); color: var(--text); font: 14px/1.5 "Pretendard Variable", Pretendard, -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", sans-serif; word-break: keep-all; }
  .wrap { max-width: 1280px; margin: 0 auto; padding: 20px 16px 60px; }
  header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 16px; }
  h1 { margin: 0; font-size: 20px; font-weight: 800; white-space: nowrap; }
  h2 { margin: 0 0 10px; font-size: 14px; font-weight: 700; }
  h2 small { font-weight: 500; color: var(--text-2); margin-left: 6px; }
  .bar-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
  .seg { display: inline-flex; border: 1px solid var(--line); border-radius: 10px; background: var(--surface); padding: 2px; }
  .seg button, .btn { border: 0; background: transparent; color: var(--text-2); font: inherit; font-weight: 600; padding: 6px 12px; border-radius: 8px; cursor: pointer; white-space: nowrap; }
  .seg button[aria-pressed="true"] { background: var(--text); color: var(--surface); }
  .btn { border: 1px solid var(--line); background: var(--surface); color: var(--text); }
  .btn:hover, .seg button:hover { color: var(--text); }
  .seg button[aria-pressed="true"]:hover { color: var(--surface); }
  .meta { color: var(--text-2); font-size: 12px; white-space: nowrap; }
  .note { margin: 12px 0 0; padding: 10px 12px; border-radius: 10px; border: 1px solid var(--line); background: var(--surface); color: var(--text-2); font-size: 13px; }
  .note.warn { color: var(--warn); font-weight: 600; }
  .tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; margin-top: 16px; }
  .tile { background: var(--surface); border: 1px solid var(--line); border-radius: 14px; padding: 12px 14px; }
  .tile .label { color: var(--text-2); font-size: 12px; font-weight: 600; white-space: nowrap; }
  .tile .value { font-size: 26px; font-weight: 800; font-variant-numeric: tabular-nums; line-height: 1.25; white-space: nowrap; }
  .tile .sub { color: var(--text-2); font-size: 12px; white-space: nowrap; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); gap: 12px; margin-top: 12px; }
  .card { background: var(--surface); border: 1px solid var(--line); border-radius: 14px; padding: 14px; min-width: 0; }
  .card.wide { grid-column: 1 / -1; }
  .chart { position: relative; display: flex; align-items: flex-end; gap: 2px; height: 180px; padding-top: 22px; border-bottom: 1px solid var(--line); }
  .chart.small { height: 110px; }
  .col { position: relative; flex: 1 1 0; min-width: 0; height: 100%; display: flex; align-items: flex-end; justify-content: center; outline: none; }
  .col .bar { width: 100%; max-width: 24px; min-height: 0; background: var(--series); border-radius: 4px 4px 0 0; }
  .col:hover, .col:focus-visible { background: var(--track); }
  .col .top { position: absolute; left: 50%; transform: translateX(-50%); font-size: 11px; font-weight: 700; color: var(--text); white-space: nowrap; font-variant-numeric: tabular-nums; }
  .axis { display: flex; gap: 2px; margin-top: 4px; }
  .axis span { flex: 1 1 0; min-width: 0; text-align: center; font-size: 11px; color: var(--text-2); white-space: nowrap; overflow: visible; font-variant-numeric: tabular-nums; }
  .tip { position: absolute; z-index: 5; pointer-events: none; background: var(--text); color: var(--surface); border-radius: 8px; padding: 6px 9px; font-size: 12px; white-space: nowrap; transform: translate(-50%, -100%); }
  .tip b { font-variant-numeric: tabular-nums; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th { text-align: left; color: var(--text-2); font-weight: 600; font-size: 12px; padding: 4px 6px; border-bottom: 1px solid var(--line); white-space: nowrap; }
  td { padding: 5px 6px; border-bottom: 1px solid var(--line); vertical-align: top; }
  tr:last-child td { border-bottom: 0; }
  td.num, th.num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  td.key { overflow-wrap: anywhere; }
  td.key .meter { display: block; height: 4px; margin-top: 4px; background: var(--track); border-radius: 2px; overflow: hidden; }
  td.key .meter i { display: block; height: 100%; background: var(--series); border-radius: 2px; }
  td.nowrap { white-space: nowrap; }
  .empty { color: var(--text-2); font-size: 13px; padding: 8px 0; }
  .scroll { max-height: 420px; overflow: auto; }
  details { margin-top: 10px; }
  summary { cursor: pointer; color: var(--text-2); font-size: 12px; font-weight: 600; }
  a { color: inherit; }
</style>
</head>
<body>
<div class="wrap">
  <header>
    <h1>모두모아 관리자</h1>
    <div class="bar-row">
      <div class="seg" role="group" aria-label="기간">
        <button type="button" data-days="1" aria-pressed="false">오늘</button>
        <button type="button" data-days="7" aria-pressed="true">7일</button>
        <button type="button" data-days="30" aria-pressed="false">30일</button>
      </div>
      <button type="button" class="btn" id="reload">새로 고침</button>
      <span class="meta" id="stamp"></span>
    </div>
  </header>
  <p class="note" id="status">불러오는 중입니다…</p>
  <div id="root" hidden>
    <div class="tiles" id="tiles"></div>
    <div class="grid">
      <section class="card wide"><h2>날짜별 페이지 조회</h2><div id="daily"></div></section>
      <section class="card"><h2>시간대별 페이지 조회 <small>한국 시간</small></h2><div id="hours"></div></section>
      <section class="card"><h2>머문 시간 <small id="stay-sub"></small></h2><div id="stays"></div></section>
      <section class="card"><h2>기기</h2><div id="devices"></div></section>
      <section class="card wide">
        <h2>수익 관련 <small>제휴 캠페인별 노출·클릭, 광고 자리별 노출</small></h2>
        <div id="offers" class="scroll"></div>
        <div id="adslots" style="margin-top:12px"></div>
        <p class="meta" style="white-space:normal;margin:10px 0 0">
          여기서는 「얼마나 보이고 눌렸는지」까지만 알 수 있습니다. 실제 전환·수익 금액은 각 네트워크의 리포트에서 확인합니다:
          <a href="https://adpick.co.kr/" target="_blank" rel="noopener noreferrer">애드픽</a> ·
          <a href="https://www.linkprice.com/" target="_blank" rel="noopener noreferrer">링크프라이스</a> ·
          <a href="https://adsense.google.com/" target="_blank" rel="noopener noreferrer">애드센스</a>
        </p>
      </section>
      <section class="card wide"><h2>많이 본 이벤트 <small>상세 조회 + 목록에서 클릭 + 원문 이동 순</small></h2><div id="deals" class="scroll"></div></section>
      <section class="card"><h2>들어온 경로 <small>사이트</small></h2><div id="referrers" class="scroll"></div></section>
      <section class="card"><h2>들어온 주소 <small>사이트 + 경로</small></h2><div id="refPaths" class="scroll"></div></section>
      <section class="card"><h2>처음 들어온 화면 <small>방문의 첫 화면</small></h2><div id="landings" class="scroll"></div></section>
      <section class="card"><h2>검색 유입 키워드 <small>검색 사이트가 넘겨준 경우만</small></h2><div id="keywords" class="scroll"></div></section>
      <section class="card"><h2>캠페인 링크 <small>utm_source / medium / campaign</small></h2><div id="campaigns" class="scroll"></div></section>
      <section class="card"><h2>지역 <small>국가 · 한국은 시·도</small></h2><div id="areas" class="scroll"></div></section>
      <section class="card"><h2>브라우저 <small>앱 안에서 연 경우 포함</small></h2><div id="browsers"></div></section>
      <section class="card"><h2>운영체제</h2><div id="oses"></div></section>
      <section class="card"><h2>화면 너비</h2><div id="screens"></div></section>
      <section class="card"><h2>첫 방문·재방문 <small>방문 기준</small></h2><div id="visitors"></div></section>
      <section class="card"><h2>한 방문에서 본 화면 수</h2><div id="depth"></div></section>
      <section class="card"><h2>많이 본 화면</h2><div id="pages" class="scroll"></div></section>
      <section class="card"><h2>누른 버튼·필터</h2><div id="buttons" class="scroll"></div></section>
      <section class="card"><h2>검색어</h2><div id="searches" class="scroll"></div></section>
      <section class="card"><h2>사이트 안에서 이동한 곳</h2><div id="navs" class="scroll"></div></section>
      <section class="card"><h2>나간 사이트 <small>원문·외부 링크</small></h2><div id="outHosts" class="scroll"></div></section>
      <section class="card"><h2>제휴 클릭</h2><div id="affiliates" class="scroll"></div></section>
      <section class="card"><h2>화면 종류</h2><div id="pageTypes"></div></section>
      <section class="card"><h2>펼쳐 본 질문</h2><div id="faqs" class="scroll"></div></section>
      <section class="card wide"><h2>화면 오류 <small>방문자 브라우저에서 난 스크립트 오류</small></h2><div id="errors" class="scroll"></div></section>
      <section class="card wide"><h2>최근 로그 <small>최신 200건</small></h2><div id="recent" class="scroll"></div></section>
    </div>
    <p class="note" id="foot"></p>
  </div>
</div>
<script>
(function () {
  var NAMES = { page_view: '페이지 조회', deal_click: '이벤트 클릭', outbound_click: '외부 이동', affiliate_click: '제휴 클릭', nav_click: '메뉴 이동', button_click: '버튼', done_toggle: '완료 표시', save_toggle: '찜', search: '검색', input_use: '입력', faq_open: '질문 펼침', ad_view: '광고 노출', page_leave: '떠남', pwa_install: '앱 설치', js_error: '오류' };
  var DEVICES = { mobile: '모바일', desktop: 'PC', tablet: '태블릿', unknown: '알 수 없음' };
  var days = 7;
  var titles = null;
  var fmt = function (n) { return Number(n || 0).toLocaleString('ko-KR'); };
  var $ = function (id) { return document.getElementById(id); };
  var el = function (tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined && text !== null) e.textContent = String(text); return e; };
  var clear = function (node) { while (node.firstChild) node.removeChild(node.firstChild); };
  var pad = function (n) { return n < 10 ? '0' + n : String(n); };
  var kst = function (ms) { var d = new Date(ms + 9 * 3600000); return pad(d.getUTCMonth() + 1) + '.' + pad(d.getUTCDate()) + ' ' + pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()) + ':' + pad(d.getUTCSeconds()); };

  function tile(label, value, sub) {
    var t = el('div', 'tile');
    t.appendChild(el('div', 'label', label));
    t.appendChild(el('div', 'value', value));
    if (sub) t.appendChild(el('div', 'sub', sub));
    return t;
  }

  /** 막대 차트 한 개 (한 가지 값). 막대에 마우스를 올리거나 초점을 주면 값이 뜬다 */
  function bars(host, rows, opts) {
    clear(host);
    var max = Math.max.apply(null, rows.map(function (r) { return r.value; }).concat([1]));
    var total = rows.reduce(function (a, r) { return a + r.value; }, 0);
    if (!total) { host.appendChild(el('p', 'empty', '아직 기록이 없습니다.')); return; }
    var chart = el('div', 'chart' + (opts.small ? ' small' : ''));
    var tip = el('div', 'tip'); tip.hidden = true;
    var peak = rows.reduce(function (a, r, i) { return r.value > rows[a].value ? i : a; }, 0);
    rows.forEach(function (r, i) {
      var col = el('div', 'col'); col.tabIndex = 0;
      col.setAttribute('aria-label', r.full + ' ' + fmt(r.value) + opts.unit);
      var bar = el('div', 'bar'); bar.style.height = (r.value / max * 100) + '%';
      col.appendChild(bar);
      // 가장 큰 값과 마지막 값에만 숫자를 붙인다
      if (r.value > 0 && (i === peak || (opts.labelLast && i === rows.length - 1))) {
        var top = el('span', 'top', fmt(r.value)); top.style.bottom = 'calc(' + (r.value / max * 100) + '% + 2px)';
        col.appendChild(top);
      }
      var show = function () {
        clear(tip); tip.appendChild(document.createTextNode(r.full + ' · ')); tip.appendChild(el('b', '', fmt(r.value) + opts.unit));
        tip.style.left = (col.offsetLeft + col.offsetWidth / 2) + 'px'; tip.style.top = '14px'; tip.hidden = false;
      };
      col.addEventListener('mouseenter', show); col.addEventListener('focus', show);
      col.addEventListener('mouseleave', function () { tip.hidden = true; }); col.addEventListener('blur', function () { tip.hidden = true; });
      chart.appendChild(col);
    });
    chart.appendChild(tip);
    host.appendChild(chart);
    var axis = el('div', 'axis');
    var step = Math.ceil(rows.length / (opts.small ? 8 : 10));
    rows.forEach(function (r, i) { axis.appendChild(el('span', '', i % step === 0 ? r.label : '')); });
    host.appendChild(axis);
  }

  /** 순위 표 (이름 + 건수 + 비율 막대) */
  function rank(id, rows, nameHead, mapKey) {
    var host = $(id); clear(host);
    if (!rows || !rows.length) { host.appendChild(el('p', 'empty', '아직 기록이 없습니다.')); return; }
    var max = Math.max.apply(null, rows.map(function (r) { return r.n; }).concat([1]));
    var table = el('table'); var thead = el('thead'); var hr = el('tr');
    hr.appendChild(el('th', '', nameHead)); hr.appendChild(el('th', 'num', '건수')); thead.appendChild(hr); table.appendChild(thead);
    var tbody = el('tbody');
    rows.forEach(function (r) {
      var tr = el('tr'); var td = el('td', 'key', mapKey ? mapKey(r.key) : r.key);
      var meter = el('span', 'meter'); var fill = el('i'); fill.style.width = (r.n / max * 100) + '%'; meter.appendChild(fill); td.appendChild(meter);
      tr.appendChild(td); tr.appendChild(el('td', 'num', fmt(r.n))); tbody.appendChild(tr);
    });
    table.appendChild(tbody); host.appendChild(table);
  }

  function simpleTable(host, heads, rows) {
    clear(host);
    if (!rows.length) { host.appendChild(el('p', 'empty', '아직 기록이 없습니다.')); return; }
    var table = el('table'); var thead = el('thead'); var hr = el('tr');
    heads.forEach(function (h) { hr.appendChild(el('th', h.num ? 'num' : '', h.text)); }); thead.appendChild(hr); table.appendChild(thead);
    var tbody = el('tbody');
    rows.forEach(function (cells) {
      var tr = el('tr');
      cells.forEach(function (c, i) { tr.appendChild(el('td', heads[i].num ? 'num' : (heads[i].cls || 'key'), c)); });
      tbody.appendChild(tr);
    });
    table.appendChild(tbody); host.appendChild(table);
  }

  function render(s) {
    var t = s.totals;
    var tiles = $('tiles'); clear(tiles);
    var label = s.range.days === 1 ? '오늘' : '최근 ' + s.range.days + '일';
    tiles.appendChild(tile('방문', fmt(s.visits), '탭을 새로 열어 들어온 횟수'));
    tiles.appendChild(tile('페이지 조회', fmt(t.page_view), s.visits ? '방문당 ' + (t.page_view / s.visits).toFixed(1) + '쪽 · ' + label : label));
    tiles.appendChild(tile('이벤트 클릭', fmt(t.deal_click), '목록에서 상세로'));
    tiles.appendChild(tile('원문·외부 이동', fmt(t.outbound_click), '참여하러 나간 횟수'));
    tiles.appendChild(tile('제휴 클릭', fmt(t.affiliate_click), '「제휴」 링크'));
    tiles.appendChild(tile('광고·제휴 노출', fmt(t.ad_view), '화면에 보인 횟수'));
    tiles.appendChild(tile('검색', fmt(t.search), '검색어 입력'));
    tiles.appendChild(tile('완료·찜', fmt(t.done_toggle + t.save_toggle), '완료 ' + fmt(t.done_toggle) + ' · 찜 ' + fmt(t.save_toggle)));

    var dailyHost = $('daily'); clear(dailyHost);
    var chartHost = el('div'); dailyHost.appendChild(chartHost);
    bars(chartHost, s.daily.map(function (d) { return { label: d.day.slice(5).replace('-', '.'), full: d.day, value: d.page_view }; }), { unit: '회', labelLast: true });
    var det = el('details'); det.appendChild(el('summary', '', '표로 보기'));
    var tableHost = el('div'); det.appendChild(tableHost); dailyHost.appendChild(det);
    simpleTable(tableHost, [{ text: '날짜', cls: 'nowrap' }, { text: '페이지 조회', num: true }, { text: '이벤트 클릭', num: true }, { text: '외부 이동', num: true }, { text: '제휴 클릭', num: true }],
      s.daily.slice().reverse().map(function (d) { return [d.day, fmt(d.page_view), fmt(d.deal_click), fmt(d.outbound_click), fmt(d.affiliate_click)]; }));

    bars($('hours'), s.hours.map(function (n, h) { return { label: String(h), full: h + '시', value: n }; }), { unit: '회', small: true });
    bars($('stays'), s.stay.buckets.map(function (b) { return { label: b.key, full: b.key, value: b.n }; }), { unit: '회', small: true });
    $('stay-sub').textContent = s.stay.samples ? '평균 ' + s.stay.avgScroll + '%까지 내려 봄 · ' + fmt(s.stay.samples) + '회 기준' : '';

    var NETWORKS = { adpick: '애드픽', linkprice: '링크프라이스', direct: '직접 제휴' };
    var ADSLOTS = { infeed: '목록 사이', article: '글 중간', bottom: '화면 아래', side: '사이드바' };
    simpleTable($('offers'), [{ text: '제휴 캠페인' }, { text: '네트워크', cls: 'nowrap' }, { text: '노출', num: true }, { text: '클릭', num: true }, { text: '클릭률', num: true }],
      (s.revenue ? s.revenue.offers : []).map(function (o) {
        return [o.id, NETWORKS[o.network] || o.network || '-', fmt(o.views), fmt(o.clicks), o.views ? (o.clicks / o.views * 100).toFixed(1) + '%' : '-'];
      }));
    var slotHost = $('adslots'); clear(slotHost);
    if (s.revenue && s.revenue.adSlots.length) {
      var inner = el('div'); inner.id = 'adslots-inner'; slotHost.appendChild(inner);
      rank('adslots-inner', s.revenue.adSlots, '광고 자리 (노출 수)', function (k) { return ADSLOTS[k] || k; });
    }

    var title = function (id) { return titles && titles[id] ? titles[id] : '이벤트 #' + id; };
    simpleTable($('deals'), [{ text: '이벤트' }, { text: '상세 조회', num: true }, { text: '목록 클릭', num: true }, { text: '원문 이동', num: true }, { text: '완료', num: true }, { text: '찜', num: true }],
      s.deals.map(function (d) { return [title(d.id), fmt(d.views), fmt(d.clicks), fmt(d.outbound), fmt(d.done), fmt(d.saved)]; }));

    rank('pages', s.pages, '주소');
    rank('referrers', s.referrers, '어디서');
    rank('refPaths', s.refPaths || [], '주소');
    rank('landings', s.landings || [], '화면');
    rank('keywords', s.keywords || [], '검색어');
    rank('campaigns', s.campaigns || [], '캠페인');
    rank('areas', s.areas || [], '지역');
    rank('browsers', s.browsers || [], '브라우저');
    rank('oses', s.oses || [], '운영체제');
    rank('screens', s.screens || [], '너비(px)');
    rank('visitors', s.visitors || [], '구분');
    rank('depth', s.depth || [], '몇 번째');
    rank('buttons', s.buttons, '버튼');
    rank('searches', s.searches, '검색어');
    rank('navs', s.navs, '주소');
    rank('outHosts', s.outHosts, '사이트');
    rank('affiliates', s.affiliates, '제휴');
    rank('devices', s.devices, '기기', function (k) { return DEVICES[k] || k; });
    rank('pageTypes', s.pageTypes, '종류');
    rank('faqs', s.faqs, '질문');
    rank('errors', s.errors, '오류');

    simpleTable($('recent'), [{ text: '시각', cls: 'nowrap' }, { text: '종류', cls: 'nowrap' }, { text: '화면' }, { text: '기기', cls: 'nowrap' }, { text: '내용' }],
      s.recent.map(function (r) {
        var parts = [];
        Object.keys(r.d || {}).forEach(function (k) { if (k !== 'page_type') parts.push(k + '=' + r.d[k]); });
        return [kst(r.ts), NAMES[r.n] || r.n, r.p, DEVICES[r.dv] || r.dv, parts.join('  ')];
      }));

    $('stamp').textContent = kst(s.generatedAt) + ' 기준';
    $('foot').textContent = '로그는 ' + s.keepDays + '일 동안 보관한 뒤 지웁니다. IP 주소·쿠키·방문자 번호는 저장하지 않으므로 「사람 수」가 아니라 「방문 횟수」로 집계됩니다. 지역은 국가(한국은 시·도)까지만 남깁니다. 추적 거부(GPC·DNT)를 켠 방문자와 검색 로봇은 빠져 있습니다. 전체 ' + fmt(t.events) + '건.';
    var status = $('status');
    if (s.capHit) { status.className = 'note warn'; status.textContent = '오늘 저장 한도에 도달해 이후 로그는 저장되지 않았습니다. 방문이 많이 늘었다는 뜻입니다.'; status.hidden = false; }
    else status.hidden = true;
    $('root').hidden = false;
  }

  function load() {
    var status = $('status'); status.className = 'note'; status.textContent = '불러오는 중입니다…'; status.hidden = false;
    var getTitles = titles ? Promise.resolve() : fetch('/data/events-lite.json').then(function (r) { return r.ok ? r.json() : []; }).then(function (list) {
      titles = {}; (list || []).forEach(function (it) { titles[it.id] = (it.org ? '[' + it.org + '] ' : '') + it.title; });
    }).catch(function () { titles = {}; });
    Promise.all([fetch('/admin/api/stats?days=' + days, { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error(String(r.status)); return r.json(); }), getTitles])
      .then(function (res) { render(res[0]); })
      .catch(function (err) { status.className = 'note warn'; status.textContent = '불러오지 못했습니다 (' + err.message + '). 잠시 뒤 새로 고침을 눌러 주세요.'; status.hidden = false; });
  }

  Array.prototype.forEach.call(document.querySelectorAll('[data-days]'), function (b) {
    b.addEventListener('click', function () {
      days = Number(b.getAttribute('data-days')) || 7;
      Array.prototype.forEach.call(document.querySelectorAll('[data-days]'), function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      load();
    });
  });
  $('reload').addEventListener('click', load);
  load();
})();
</script>
</body>
</html>`;
