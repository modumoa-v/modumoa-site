#!/usr/bin/env node
/**
 * src/data/events.json 점검 — 푸시하기 전에 돌린다.
 *
 *   node scripts/check-events.mjs            # 형식·분류 점검 (네트워크 안 씀)
 *   node scripts/check-events.mjs --links    # + 진행 중 이벤트의 원문 주소가 열리는지 (인스타·유튜브 제외)
 *   node scripts/check-events.mjs --all      # 줄이지 않고 모두 보여 준다
 *   node scripts/check-events.mjs path.json  # 다른 파일 점검 (내보내기 직후, 복사하기 전)
 *
 * 「오류」가 하나라도 있으면 종료 코드 1 — 고친 뒤 푸시한다.
 * 「확인」은 막지 않는다. 원문을 열어 보고 채울 수 있으면 채운다.
 * 규칙 설명은 DATA.md 의 「푸시 전 점검」.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LEVELS, RETIRED_TAGS, answerOf, levelOf, methodUnclear, rawAnswer, rewardUnclear } from '../src/lib/participation.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const withLinks = args.includes('--links');
const file = resolve(process.cwd(), args.find((a) => !a.startsWith('--')) || resolve(root, 'src/data/events.json'));

/** 남의 이벤트를 모아 둔 사이트 — 원문이 아니므로 주소로 쓰지 않는다 */
const AGGREGATORS = ['ddalkak.work', 'yuvent.co.kr', 'hanpun.xyz'];
/** 모음 사이트이지만 마감된 옛 항목에 남아 있어, 진행 중인 것만 막는다 */
const AGGREGATORS_OPEN = ['eventhouse.kr', 'eventmoa.net', 'minmax10.com'];
/** 만료된 도메인이 넘어가는 곳 (도메인 판매·주차 페이지) */
const PARKED = /hugedomains\.com|sedo\.com|dan\.com|afternic\.com|godaddy\.com|parkingcrew|bodis\.com|domainmarket|gabia\.com\/(parking|expire)/;
/** 줄인 주소 — 다른 사이트로 넘어가는 것이 정상 */
const SHORTENERS = ['naver.me', 'forms.gle', 'bit.ly', 'me2.do', 'url.kr', 'han.gl', 'vo.la', 'buly.kr', 'lrl.kr', 'zrr.kr', 'tinyurl.com', 'goo.gl', 'kko.to', 'abit.ly'];
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const VAGUE_REWARD = /^\s*$|공고 참조|확인 필요|공지 확인|공지에 없음|이벤트별 경품|미표기/;
const GENERIC_HINT = /^(참여 방법·조건은 원문 공지에서 확인하세요|(설문|투표|퀴즈|이벤트) 참여)$/;
/** 참여 요구가 아닌 부정·선택 문맥 — 「팔로우 불필요」 「댓글 없음」 「확률 UP」 등 */
const NOT_DEMANDED = /안\s*함|안함|선택|확률\s*UP|필수\s*아님|필수가\s*아님|제외|미실시|미실행|불필요|하지\s*않|없음|없이|말고/;
/** 로그인이 필요한 SNS 활동 */
const SNS_ACTION = /팔로우|구독|이웃\s*추가|댓글|좋아요|공감/g;
const SNS_PLACE = /인스타(?:그램)?|블로그|유튜브/g;
/** 플랫폼 이름이 활동이 아니라 링크·영상·아이디 입력을 가리킬 때 */
const PLACE_MENTION = /링크|영상|아이디|\bID\b|주소/i;
/** 웹진·뉴스레터 구독은 SNS 구독이 아니다 */
const LETTER_SUB = /웹진|뉴스레터|소식지|메일|자동\s*신청/;
const COMMENT_MISSION = /대?댓글/g;
const CAPTURE_MISSION = /캡처|인증샷|스크린샷/g;
const ATTACH_MISSION = /첨부|업로드|제출/g;
/** 다회성 미션(2026-12-30 추가) — 「15일 출석」·「연속 출석」·「매일 책 읽고」처럼 여러 날에 걸쳐 반복해야 끝난다. 「매일 낮 12시 선착순 퀴즈」 같은 1회 참여는 잡지 않는다 */
const MULTIDAY_MISSION = /(?:\d+|여러|몇)\s*일\s*(?:이상\s*)?출석|연속\s*(?:\d+\s*일\s*)?(?:출석|참여|인증|미션|도전)|매일\s*(?:책\s*읽고|출석|퀴즈|미션|참여)/g;

const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date());
const data = JSON.parse(readFileSync(file, 'utf8'));
const items = Array.isArray(data.items) ? data.items : [];
const active = items.filter((it) => typeof it.deadline === 'string' && it.deadline >= today);

const errors = [];
const notes = [];
const err = (rule, it, detail = '') => errors.push({ rule, id: it?.id, detail });
const note = (rule, it, detail = '') => notes.push({ rule, id: it?.id, detail });

/** 같은 게시물을 가리키는 주소끼리 같은 값이 나오게 줄인다 (/reel/ 과 /p/, 추적 꼬리표 등) */
function sourceKey(url) {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^(www|m)\./, '');
    const insta = host === 'instagram.com' && u.pathname.match(/^\/(?:p|reel|reels|tv)\/([^/]+)/);
    if (insta) return `insta:${insta[1]}`;
    if (host === 'youtu.be') return `yt:${u.pathname.slice(1)}`;
    if (host === 'youtube.com') {
      const id = u.searchParams.get('v') || (u.pathname.match(/^\/(?:shorts|live)\/([^/]+)/) || [])[1];
      if (id) return `yt:${id}`;
    }
    for (const k of [...u.searchParams.keys()]) if (/^(utm_|fbclid|igsh|si$)/.test(k)) u.searchParams.delete(k);
    return `${host}${u.pathname.replace(/\/+$/, '')}?${u.searchParams.toString()}`;
  } catch {
    return url;
  }
}

/** hint 에서 「 · 정답: …」 꼬리를 뺀 참여 방법 + detail.steps */
function missionText(it) {
  const hint = String(it.hint || '').replace(/\s*·?\s*정답\s*:[\s\S]*$/, '');
  const steps = Array.isArray(it.detail?.steps) ? it.detail.steps.join(' ') : '';
  return `${hint} ${steps}`;
}

/** 정규식이 실제 참여 요구로 등장하는지 — 부정·선택 문맥은 건너뛴다 */
function demanded(re, text) {
  const s = String(text || '');
  for (const m of s.matchAll(re)) {
    const around = s.slice(Math.max(0, m.index - 12), m.index + m[0].length + 20);
    if (NOT_DEMANDED.test(around)) continue;
    return true;
  }
  return false;
}

/** 다회성 미션 표현이 실제 요구로 나오면 걸린 글자, 아니면 빈 문자열 */
function multidayMission(text) {
  const re = new RegExp(MULTIDAY_MISSION.source, 'g');
  const s = String(text || '');
  for (const m of s.matchAll(re)) {
    const around = s.slice(Math.max(0, m.index - 12), m.index + m[0].length + 20);
    if (NOT_DEMANDED.test(around)) continue;
    return m[0];
  }
  return '';
}

/** 로그인이 필요한 SNS 활동을 요구하는지 — 걸린 단어를 돌려주고, 없으면 빈 문자열 */
function snsActivity(text) {
  const s = String(text || '');
  for (const m of s.matchAll(SNS_ACTION)) {
    const around = s.slice(Math.max(0, m.index - 12), m.index + m[0].length + 20);
    if (NOT_DEMANDED.test(around)) continue;
    if (m[0] === '구독' && LETTER_SUB.test(around)) continue;
    return m[0];
  }
  for (const m of s.matchAll(SNS_PLACE)) {
    const around = s.slice(Math.max(0, m.index - 12), m.index + m[0].length + 20);
    if (NOT_DEMANDED.test(around) || PLACE_MENTION.test(around)) continue;
    return m[0];
  }
  return '';
}

if (data.total !== items.length) errors.push({ rule: 'total 이 실제 건수와 다름', detail: `${data.total} ≠ ${items.length}` });

if (!Number.isInteger(data.excluded) || data.excluded < 0) errors.push({ rule: '걸러낸 건수(excluded)가 없음', detail: String(data.excluded) });

// 처음 등록한 날짜는 고치지 않는다 — 이미 올라가 있는 것(origin/main)과 견준다. 기록을 못 읽으면 건너뛴다
const before = (() => {
  for (const at of ['origin/main', 'HEAD']) {
    try {
      const text = execFileSync('git', ['show', `${at}:src/data/events.json`], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] });
      return new Map(JSON.parse(text).items.map((it) => [it.id, it.added || '']));
    } catch {
      /* 다음 것으로 */
    }
  }
  return new Map();
})();
for (const it of items) if (before.get(it.id) && before.get(it.id) !== it.added) err('등록일(added)이 바뀜 (처음 값 그대로 둘 것)', it, `${before.get(it.id)} → ${it.added || '(빈칸)'}`);

const seenId = new Set();
for (const it of items) {
  if (!Number.isInteger(it.id)) err('id 가 정수가 아님', it);
  if (seenId.has(it.id)) err('id 중복', it);
  seenId.add(it.id);

  let host = '';
  try {
    const u = new URL(it.url);
    host = u.hostname.replace(/^www\./, '');
    if (u.protocol !== 'https:') err('주소가 https 가 아님', it, it.url);
  } catch {
    err('주소 형식이 틀림', it, String(it.url).slice(0, 80));
  }
  if (/[\s가-힣()<>"']/.test(String(it.url))) err('주소 칸에 공백·한글·괄호가 섞임', it, String(it.url).slice(0, 110));
  if (AGGREGATORS.some((h) => host === h || host.endsWith(`.${h}`))) err('모음 사이트 주소 (공식 원문으로 바꿀 것)', it, host);
  if (AGGREGATORS_OPEN.some((h) => host === h || host.endsWith(`.${h}`))) (it.deadline >= today ? err : note)('모음 사이트 주소 (공식 원문을 못 찾으면 싣지 않기)', it, host);

  if (!ISO.test(it.deadline || '')) err('마감일 형식 (YYYY-MM-DD)', it, String(it.deadline));
  if (it.announce && !ISO.test(it.announce)) err('발표일 칸에 날짜가 아닌 글자 (비우고 hint 에 적을 것)', it, it.announce);
  if (it.added && !ISO.test(it.added)) err('등록일 형식 (YYYY-MM-DD)', it, it.added);
  if (ISO.test(it.announce || '') && ISO.test(it.deadline || '') && it.announce < it.deadline) err('발표일이 마감일보다 앞', it, `${it.announce} < ${it.deadline}`);

  const title = String(it.title || '');
  if (!title.trim()) err('제목 없음', it);
  if (title.startsWith('「')) err('제목이 「 로 시작 (기관명 빠짐)', it, title.slice(0, 40));
  if (/�|&(amp|lt|gt|nbsp|quot);|<\/?[a-z]/i.test(title + (it.hint || '') + (it.reward || ''))) err('글자 깨짐·HTML 찌꺼기', it);
}

const retired = active.filter((it) => RETIRED_TAGS.some((t) => it.tags?.includes(t))).length;
if (retired) notes.push({ rule: `더는 쓰지 않는 태그(${RETIRED_TAGS.join(', ')})가 붙어 있음 — 화면에는 나오지 않음`, detail: `${retired}건, 내보내기에서 빼면 됨` });

const bySource = new Map();
for (const it of active) {
  const tags = Array.isArray(it.tags) ? it.tags : [];
  // 난이도는 「간단·쉬움·보통·복잡」 중 하나. 「무로그인」은 로그인이 필요 없다는 표시이고, 난이도와 따로 붙인다
  const levels = LEVELS.filter((l) => tags.includes(l));
  if (levels.length > 1) err('난이도 태그가 두 개 이상', it, levels.join(', '));
  if (!levels.length) err('난이도 태그가 없음 (간단·쉬움·보통·복잡 중 하나)', it);
  if (tags.includes('무로그인') && tags.includes('로그인필요')) err('무로그인 + 로그인필요', it);

  if (levels.length === 1 && levels[0] !== levelOf(it)) err('난이도가 화면과 다름 — 화살표 뒤의 것으로 (규칙은 participation.mjs 의 levelOf)', it, `${levels[0]} → ${levelOf(it)}`);

  // 참여 방법(hint·detail.steps)과 태그의 정합성
  const mission = missionText(it);
  const sns = snsActivity(mission);
  if (tags.includes('무로그인') && sns) err(`SNS 참여(${sns})인데 무로그인 — 로그인필요로`, it);
  if (demanded(COMMENT_MISSION, mission) && !levels.some((l) => l === '보통' || l === '복잡')) err('댓글 참여인데 난이도가 보통 미만 — 보통 이상으로', it, levels.join(', ') || '무로그인');
  const multiday = multidayMission(mission);
  if (multiday && !levels.some((l) => l === '보통' || l === '복잡')) err('다회성 미션(N일·연속 출석·매일 반복)인데 난이도가 보통 미만 — 보통 이상으로', it, `${multiday} · ${levels.join(', ') || '무로그인'}`);
  if (demanded(CAPTURE_MISSION, mission) && demanded(ATTACH_MISSION, mission) && !levels.includes('복잡')) err('캡처 첨부인데 복잡이 아님 — 복잡으로', it, levels.join(', ') || '무로그인');

  const key = sourceKey(it.url);
  if (bySource.has(key)) err('같은 원문을 가리키는 이벤트가 둘', it, `#${bySource.get(key)} 과 같음`);
  else bySource.set(key, it.id);

  if (methodUnclear(it) && rewardUnclear(it)) note('경품과 참여 방법이 모두 불명확 — 먼저 확인할 것', it);
  if (rawAnswer(it.hint) && !answerOf(it.hint)) note('정답 칸에 정답이 아닌 글자 (화면에는 정답으로 나오지 않음)', it, rawAnswer(it.hint));
  if (/로그인|형식으로|['‘’"“”]$/.test(answerOf(it.hint))) err('정답에 조건이나 안내가 섞임 — 정답은 hint 맨 끝에 답만', it, answerOf(it.hint));
  if (/…\s*$/.test(String(it.reward)) && !it.reward_override) note('경품 글자가 잘림 (reward_override 에 전체를 적을 것)', it, String(it.reward).slice(-30));
  if (rewardUnclear(it) || VAGUE_REWARD.test(String(it.reward ?? ''))) note('경품이 비었거나 모호', it, String(it.reward || '(빈칸)'));
  const hint = String(it.hint || '').replace(/ · (네이버 )?로그인 필요$/, '').trim();
  if (tags.includes('무로그인') && GENERIC_HINT.test(hint)) note('무로그인인데 참여 방법이 한 줄 (원문을 열어 확인했는지)', it, hint);
  try {
    const u = new URL(it.url);
    if ((u.pathname === '/' || u.pathname === '') && !u.search) note('주소가 사이트 첫 화면 (이벤트 페이지 주소로)', it, u.hostname);
  } catch {
    /* 위에서 이미 오류로 잡음 */
  }
  if (/」\s*(—|–|-)\s*\S/.test(String(it.title))) note('제목 끝에 설명이 붙음 (hint·reward 로 옮길 것)', it, String(it.title).slice(-40));
}

if (withLinks) {
  const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
  const site = (h) => h.replace(/^www\./, '').split('.').slice(-2).join('.');
  const targets = active.filter((it) => !/instagram\.com|youtube\.com|youtu\.be/.test(it.url));
  let cursor = 0;
  async function worker() {
    while (cursor < targets.length) {
      const it = targets[cursor++];
      let url = it.url;
      let last = 0;
      try {
        let done = false;
        for (let hop = 0; hop < 8 && !done; hop += 1) {
          const res = await fetch(url, { redirect: 'manual', headers: { 'User-Agent': UA, 'Accept-Language': 'ko' }, signal: AbortSignal.timeout(15000) });
          last = res.status;
          const loc = res.headers.get('location');
          res.body?.cancel().catch(() => {});
          if (res.status >= 300 && res.status < 400 && loc) url = new URL(loc, url).href;
          else done = true;
        }
        if (!done) err('원문 주소가 끝없이 넘어감 (리다이렉트 반복)', it, it.url.slice(0, 80));
        else if (last === 404 || last === 410 || last >= 500) err(`원문이 열리지 않음 (${last})`, it, it.url.slice(0, 80));
        else if (PARKED.test(url)) err('원문 도메인이 만료됨 (도메인 판매 페이지로 넘어감)', it, `${new URL(it.url).hostname} → ${new URL(url).hostname}`);
        else if (
          site(new URL(url).hostname) !== site(new URL(it.url).hostname) &&
          !SHORTENERS.includes(new URL(it.url).hostname.replace(/^www\./, '')) &&
          !/nid\.naver\.com|accounts\.google\.com/.test(url)
        ) {
          note('원문이 다른 사이트로 넘어감 — 맞는 곳인지 직접 확인', it, `${new URL(it.url).hostname} → ${new URL(url).hostname}`);
        } else if (last === 401 || last === 403) note(`원문이 자동 접속을 막음 (${last}) — 직접 열어 확인`, it, new URL(it.url).hostname);
      } catch (e) {
        note('원문 응답 없음 (시간 초과 등) — 직접 열어 확인', it, `${new URL(it.url).hostname} ${e.cause?.code || e.name}`);
      }
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker));
  console.log(`원문 주소 ${targets.length}건 확인 (인스타·유튜브 ${active.length - targets.length}건은 자동 접속이 막혀 제외)`);
}

const most = args.includes('--all') ? Infinity : 30;
function print(label, list) {
  const groups = new Map();
  for (const x of list) groups.set(x.rule, [...(groups.get(x.rule) || []), x]);
  for (const [rule, rows] of groups) {
    console.log(`[${label}] ${rule} — ${rows.length}건`);
    for (const r of rows.slice(0, most)) console.log(`   ${r.id === undefined ? '' : `#${r.id} `}${r.detail}`);
    if (rows.length > most) console.log(`   … 외 ${rows.length - most}건 (모두 보기: --all)`);
  }
}

console.log(`events.json 점검 — 전체 ${items.length}건 · 진행 중 ${active.length}건 (기준일 ${today})`);
print('오류', errors);
print('확인', notes);
console.log(errors.length ? `오류 ${errors.length}건 — 고친 뒤 푸시하세요.` : `오류 없음${notes.length ? ` · 확인 ${notes.length}건` : ''}`);
process.exit(errors.length ? 1 : 0);
