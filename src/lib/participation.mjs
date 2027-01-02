/**
 * 이벤트에 「실제로 해야 하는 일」과 정보가 얼마나 채워져 있는지를 태그·참여 방법·경품 문구에서 읽는다.
 * 화면(src/lib/events.ts)과 스크립트(scripts/new-daily.mjs · scripts/check-events.mjs)가 같은 규칙을 쓰도록 여기 한곳에 둔다.
 *
 * 걸리는 시간은 재 본 적이 없으므로 시간으로 부르지 않는다. 데이터에 남아 있는 「10초컷」 태그는 읽을 때 버린다(RETIRED_TAGS).
 *
 * @typedef {{ tags: string[], hint: string, reward: string, category?: string, url?: string, title?: string }} Item
 */

/** 더는 쓰지 않는 태그 — 원본 데이터에 다시 들어와도 화면·필터·검색·정렬에 나오지 않는다 */
export const RETIRED_TAGS = ['10초컷'];

/** 해야 하는 일로 세는 태그 (앞에 있는 것부터 보여 준다) */
const STEP_TAGS = ['팔로우', '구독', '이웃추가', '좋아요', '댓글', '퀴즈', '설문', '투표', '출석', '공모', '이메일', '캡처', '응모'];
/** SNS 에서 하는 일 */
const SNS_TAGS = ['팔로우', '구독', '이웃추가', '좋아요', '댓글', '캡처'];
/** @type {Record<string, string>} */
const STEP_LABEL = { 출석: '출석 체크', 공모: '공모 접수', 이메일: '이메일 제출', 캡처: '캡처 첨부', 응모: '응모 신청', 폼제출: '폼 작성' };

/**
 * 정답 뒤에 붙은 「 · 로그인 필요」는 정답이 아니라 조건이고, 「'정답: 그레인' 형식으로 작성」은 따옴표 안만 정답이다. 정답이 늘 맨 끝에 오게 고쳐 읽는다 (2027-01-02)
 * @param {string} hint
 */
const answerLast = (hint) =>
  String(hint || '')
    .replace(/['‘"“]정답:\s*([^'’"”]+)['’"”]\s*(?:형식으로\s*)?(.*)$/, '정답 $2 · 정답: $1')
    .replace(/ · (정답:.*?)((?: · (?:\S+ )?(?:로그인 필요|무로그인))+)$/, '$2 · $1');

/** 정답 앞까지의 참여 방법 @param {string} hint */
export const methodOf = (hint) => answerLast(hint).replace(/\s*·?\s*정답:.*$/, '').trim();

/** 해야 하는 일의 목록. 태그로 알 수 없으면 빈 배열 @param {Item} it @returns {string[]} */
export function steps(it) {
  const found = STEP_TAGS.filter((t) => it.tags.includes(t));
  // 「폼제출」은 설문·퀴즈처럼 폼에서 하는 일이 적혀 있으면 따로 세지 않는다. 댓글·구독 같은 SNS 행동만 있으면 폼 작성은 별도의 일이다
  if (it.tags.includes('폼제출') && found.every((t) => SNS_TAGS.includes(t))) found.push('폼제출');
  return found.map((t) => STEP_LABEL[t] ?? t);
}

/** 경품이 무엇인지 적혀 있지 않은 것 (당첨 인원만 빠진 것은 여기에 넣지 않는다) */
const VAGUE_REWARD = /^\s*$|공고 참조|확인 필요|^경품 공지에 없음|품목[^,)]*(공지|미표기)|이벤트별 경품|금액[^)]*미표기|소정 상품|^추첨 선물$/;
/** @param {Item} it */
export const rewardUnclear = (it) => VAGUE_REWARD.test(String(it.reward ?? ''));
/** 무엇을 해야 하는지 알 수 없는 것. 폼에 적는다는 것만 아는 것도 여기에 넣는다 — 강의 수료·사진 공유가 숨어 있던 것이 추천에 올랐다 (2026-12-28) @param {Item} it */
export const methodUnclear = (it) => steps(it).every((s) => s === '폼 작성') && /^$|원문 공지에서 확인|^이벤트 참여/.test(methodOf(it.hint));

/**
 * 빠진 핵심 정보의 수 — 0 경품·방법 모두 있음 · 1 하나가 불명확 · 2 둘 다 불명확.
 * 같은 마감일 안에서 이 값이 작은 것을 먼저 보여 준다. 화면에는 표시하지 않는다.
 * @param {Item} it
 */
export const missingInfo = (it) => Number(rewardUnclear(it)) + Number(methodUnclear(it));

/** 무엇을 하는지 원문을 읽지 못한 것 — 쉽다고 부르지 않는다. 응모 순서를 채우면 풀린다 (2026-12-29) @param {Item & { detail?: { steps?: string[] } }} it */
const unread = (it) => /원문 공지에서 확인/.test(methodOf(it.hint)) && !((it.detail?.steps ?? []).length > 1);

/** 태그에는 없지만 참여 방법에 적힌 손이 가는 조건 (2026-12-29 확정: 소감·주관식·회원가입·본인인증 등 → 보통. 여러 날 출석, 학번·패널처럼 정해진 사람만 되는 것도) */
const DEMANDING = /소감|서술|주관식|캡차|자동입력|회원 ?가입|앱 ?설치|본인 ?인증|간편 ?인증|카톡 ?인증|PASS ?인증|SMS ?인증|문자 ?인증|휴대폰 ?인증|실명 ?인증|NICE ?인증|후기|셋 다|모두 해야|\d+일[^,·]{0,6}출석|출석[^,·]{0,6}\d+일|학번|패널/;
const asks = (/** @type {string} */ hint) => Math.max(0, ...[...methodOf(hint).matchAll(/(\d+)\s*(?:여\s*)?문항/g)].map((m) => Number(m[1])));
/** 50문항 이상은 보통 — 2026-12-29 확정: 객관식 무로그인 설문은 50문항 미만까지 간단 */
const manyQuestions = (hint) => [...methodOf(hint).matchAll(/(\d+)\s*(?:여\s*)?문항/g)].some((m) => Number(m[1]) >= 50);
/** 정답이 없는 8문항 이상(또는 5분 이상으로 적힌) 설문 — 「아주 쉬움」이라고 부르지 않고, 첫 두 쪽에서 짧은 것 뒤에 둔다 (2026-12-31) @param {Item} it */
export const isLongSurvey = (it) => !answerOf(it.hint) && (asks(it.hint) >= 8 || (it.tags.includes('설문') && Number(methodOf(it.hint).match(/(\d+)\s*분\)/)?.[1] ?? 0) >= 5));
/** 답을 댓글로 남기는 곳 */
const SNS_PLACE = ['인스타', '유튜브', '네이버블로그', '카페', '페이스북'];
const FORMS = ['네이버폼', '구글폼'];
/** 회원 가입이나 본인 인증을 해야 참여되는 곳 */
const MEMBER_PLACE = ['모두의광장', '국민생각함'];
const MEMBER_HOST = /love\.seoul\.go\.kr|minsim\.io/;
/** 태그에는 로그인필요로 되어 있어도 로그인 없이 참여되는 곳 (2026-12-23 원문에서 확인) */
const OPEN_HOST = /mvoting\.seoul\.go\.kr/;
/** 고르거나 적어 내면 끝나는 일 */
const TAP_STEPS = ['설문', '퀴즈', '투표'];
/** 한 번 누르면 끝나는 일 */
const ONE_TAP = ['팔로우', '구독', '이웃추가', '출석 체크', '폼 작성'];
/** 할 일 태그가 하나뿐이어도 제목에 다른 일이 드러나는 것 */
const MORE_TO_DO = /맞히기|챌린지|인증|퀴즈|숨은|숨겨진|걷기/;

// ---- 난이도 4단계 (2026-12-29 확정) — export_events_json.py 의 assign_level 과 같은 규칙 ----
const LEVEL_NOT_DEMANDED = /안\s*함|안함|선택|확률\s*UP|필수\s*아님|필수가\s*아님|제외|미실시|미실행|불필요|하지\s*않|없음|없이|말고/;
const LEVEL_SNS_PLACE_TAGS = ['인스타', '유튜브', '네이버블로그', '카페', '페이스북', '스레드'];
const LEVEL_FORM_TAGS = ['네이버폼', '구글폼'];
const LEVEL_OPEN_HOST = /mvoting\.seoul\.go\.kr/;
const LEVEL_MEMBER_PLACE = ['모두의광장', '국민생각함'];
const LEVEL_MEMBER_HOST = /love\.seoul\.go\.kr|minsim\.io/;
const LEVEL_ONE_TAP = ['팔로우', '구독', '이웃추가', '좋아요', '공감', '출석', '폼제출', '채널추가'];
const LEVEL_TAP_TASKS = ['설문', '퀴즈', '투표'];
const LEVEL_SNS_TASKS = ['팔로우', '구독', '이웃추가', '좋아요', '공감', '댓글', '캡처', '채널추가'];
const LEVEL_REVIEW_CREATIVE = /블로그\s*(?:후기|리뷰|기고|작성|포스팅)|블로그\s*글|후기\s*(?:작성|남기|등록|포스팅)|리뷰\s*작성|체험단|포스팅\s*작성|사연|에세이|수필|시나리오|소설|가사|포스터\s*(?:제작|공모|디자인)|카드뉴스|웹툰|일러스트|영상\s*(?:제작|편집|업로드)|작품\s*제출|리메이크|창작/;
const LEVEL_LETTER_SUB = /웹진|뉴스레터|소식지|자동\s*신청|전화|상담/;
const LEVEL_VISIT = /좌담회|대면\s*(?:조사|참석|품평|테스트|상담)|품평회|맛테스트|시식\s*(?:단|평)|FGI|방문\s*(?:테스트|참석|품평|촬영|인증)|매장\s*방문|ZOOM\s*(?:조사|참석)|줌\s*(?:조사|참석)/;
/** 다회성 미션(2026-12-30 추가) — 「15일 출석」·「연속 출석」·「매일 책 읽고」처럼 여러 날에 걸쳐 반복해야 끝난다 → 최소 보통. 「매일 낮 12시 선착순 퀴즈」 같은 1회 참여는 잡지 않는다 */
const LEVEL_MULTIDAY = /(?:\d+|여러|몇)\s*일\s*(?:이상\s*)?출석|연속\s*(?:\d+\s*일\s*)?(?:출석|참여|인증|미션|도전)|매일\s*(?:책\s*읽고|출석|퀴즈|미션|참여)/;

/** 다회성 미션 표현이 실제 요구로 나오면 걸린 글자, 아니면 빈 문자열 @param {string} text */
function levelMultiday(text) {
  const g = new RegExp(LEVEL_MULTIDAY.source, 'g');
  const s = String(text || '');
  for (const m of s.matchAll(g)) {
    const around = s.slice(Math.max(0, m.index - 12), m.index + m[0].length + 20);
    if (LEVEL_NOT_DEMANDED.test(around)) continue;
    return m[0];
  }
  return '';
}

/** 정규식이 실제 참여 요구로 등장하는지 — 부정·선택 문맥은 건너뛴다 @param {RegExp} pattern @param {string} text */
function levelMentioned(pattern, text) {
  const g = new RegExp(pattern.source, pattern.flags.replace(/g/g, '') + 'g');
  const s = String(text || '');
  for (const m of s.matchAll(g)) {
    const around = s.slice(Math.max(0, m.index - 12), m.index + m[0].length + 20);
    if (LEVEL_NOT_DEMANDED.test(around)) continue;
    if (m[0] === '구독' && LEVEL_LETTER_SUB.test(around)) continue;
    return true;
  }
  return false;
}

/** 참여 방법 + 태그에서 실제로 해야 하는 일 @param {string[]} tags @param {string} mission @returns {Set<string>} */
function levelTasks(tags, mission) {
  const t = new Set();
  const has = (/** @type {string} */ x) => tags.includes(x);
  if (has('댓글') || levelMentioned(/대?댓글/, mission)) t.add('댓글');
  if (has('팔로우') || levelMentioned(/팔로우/, mission)) t.add('팔로우');
  if (has('좋아요') || levelMentioned(/좋아요/, mission)) t.add('좋아요');
  if (has('구독') || levelMentioned(/구독/, mission)) t.add('구독');
  if (has('이웃추가') || levelMentioned(/이웃\s*추가/, mission)) t.add('이웃추가');
  if (levelMentioned(/공감/, mission)) t.add('공감');
  if (levelMentioned(/(?:채널|친구)\s*추가|친구\s*맺기/, mission)) t.add('채널추가');
  if (levelMentioned(/리포스트|리그램|리트윗|스토리\s*(?:공유|업로드|게시)|공유하기|게시물\s*공유|피드\s*공유|공유\s*(?:하기|필수)|스토리에/, mission)) t.add('공유');
  if (levelMentioned(/친구\s*태그|지인\s*태그|@\s*태그|소환/, mission)) t.add('친구태그');
  if (levelMentioned(/(?<!게시)게시(?!물)|업로드/, mission)) t.add('업로드');
  if (has('캡처') || (levelMentioned(/캡처|인증샷|스크린샷/, mission) && levelMentioned(/첨부|업로드|제출/, mission))) t.add('캡처');
  if (has('설문')) t.add('설문');
  if (has('퀴즈')) t.add('퀴즈');
  if (has('투표')) t.add('투표');
  if (has('출석')) t.add('출석');
  if (has('공모')) t.add('공모');
  if (has('이메일')) t.add('이메일');
  if (has('폼제출')) {
    const others = [...t].filter((x) => x !== '공모');
    if (!others.length || others.every((x) => LEVEL_SNS_TASKS.includes(x))) t.add('폼제출');
  }
  return t;
}

/** 안 쓰던 곳에 새로 가입하거나 앱을 깔거나 본인 인증을 해야 하는 것. 네이버·카카오·인스타·유튜브 로그인은 대개 이미 있어 넣지 않는다 @param {Item & { detail?: { limits?: string[] } }} it */
export function needsSignup(it) {
  const has = (/** @type {string[]} */ ...t) => t.some((x) => it.tags.includes(x));
  const said = `${methodOf(it.hint)} ${(it.detail?.limits ?? []).join(' ')}`;
  if (MEMBER_PLACE.some((t) => has(t)) || MEMBER_HOST.test(String(it.url ?? '')) || /회원 ?가입|앱 ?(설치|필요)|본인 ?인증|휴대폰 ?인증|회원·로그인/.test(said)) return true;
  return has('로그인필요') && !has('인스타', '유튜브', '카카오', '페이스북', '스레드', '카페', ...FORMS, '네이버블로그') && !/네이버|카카오|카톡|구글/.test(methodOf(it.hint));
}
/**
 * 사람들이 버거워하는 정도 — 작을수록 먼저 보인다. 오늘의 정리·추천·추천순이 같이 쓴다 (2026-12-29 사용자 결정)
 *   0 간단·쉬움 가운데 답이 있는 퀴즈·무로그인·간단 응모·설문·네이버폼·구글폼  1 같은 종류인데 문항이 많은 것  2 그 밖의 홈페이지
 *   (답을 직접 찾아 적는 주관식 퀴즈도 2)  3 카톡 친구 추가  4 유튜브, 댓글, 블로그·카페에서 답하는 것  5 인스타 같은 SNS  6 안 쓰던 곳에 가입해야 하는 것  7 복잡한 것(공모·캡처·할 일 셋 이상)
 * @param {Item & { detail?: { limits?: string[] } }} it
 */
export function burdenOf(it) {
  const has = (/** @type {string[]} */ ...t) => t.some((x) => it.tags.includes(x));
  if (levelOf(it) === '복잡') return 7;
  if (needsSignup(it)) return 6;
  if (has('팔로우') || (has('인스타', '페이스북', '스레드') && !has('무로그인'))) return 5;
  // 폼도 무로그인도 아닌 블로그·카페는 답을 댓글로 달거나 거기서 활동해야 한다. 정답이 적혀 있어도 쉽지 않다 (2026-12-29 사용자 결정: 네이버 로그인은 쉽고, 캡처와 댓글이 버겁다)
  if (has('댓글') || (has('유튜브') && !has('무로그인')) || (has('네이버블로그', '카페') && !has('무로그인', ...FORMS))) return 4;
  if (/채널 ?추가|친구 ?추가/.test(methodOf(it.hint)) || (has('카카오') && has('구독'))) return 3;
  // 난이도는 간단이어도 8문항부터는(답이 있으면 절반으로 센다) 그 뒤에 둔다
  if (isEasy(it)) return Number(Math.max(0, ...[...methodOf(it.hint).matchAll(/(\d+)\s*(?:여\s*)?문항/g)].map((x) => Number(x[1]))) / (answerOf(it.hint) ? 2 : 1) >= 8);
  if (has('퀴즈') && /주관식/.test(methodOf(it.hint)) && !answerOf(it.hint)) return 2;
  return has('무로그인', ...FORMS) || answerOf(it.hint) ? 1 : 2;
}

/** 물어보는 수 — 답이 적혀 있으면 옮겨 적기만 하므로 절반, 직접 써야 하는 것은 다섯, 긴 글이나 해외 화면은 열을 더한다. 모르면 10 @param {Item} it */
export function askCount(it) {
  const m = methodOf(it.hint);
  const n = Math.max(0, ...[...m.matchAll(/(\d+)\s*(?:여\s*)?문항/g)].map((x) => Number(x[1])));
  const base = n || (/클릭|이름|이메일/.test(m) ? 3 : 10);
  return (answerOf(it.hint) ? base / 2 : base) + (/주관식/.test(m) ? 5 : 0) + (/\d{3,}자/.test(m) ? 10 : 0) + (/[가-힣]/.test(String(it.org ?? '')) ? 0 : 10);
}

/** 신청 → 선발 → 직접 참석을 거쳐 사례비를 받는 것 (좌담회 · 제품 테스트 · 조사 참여자 모집) @param {Item} it */
export const isRecruit = (it) => it.category === '좌담회·실물' || /사례(비|금)/.test(String(it.reward ?? ''));

export const LEVELS = /** @type {const} */ (['간단', '쉬움', '보통', '복잡']);
/** 화면에 적는 난이도 이름. 자료의 태그와 주소(?lv=간단)는 「간단」 그대로 두고, 보이는 말만 「아주 쉬움」으로 적는다 (2026-12-30 사용자 결정) @param {string} t */
export const levelLabel = (t) => (t === '간단' ? '아주 쉬움' : t);
/**
 * 난이도 — 2026-12-29 확정 4단계(export_events_json.py 의 assign_level 과 같은 규칙).
 *   간단  무로그인(네이버폼·구글폼·웹) 객관식 설문·투표·정답 아는 퀴즈만 끝 (50문항 미만)
 *   쉬움  할 일 1개뿐·바로 끝남 (팔로우만·채널 추가만·홈페이지 설문·답 직접 찾는 퀴즈·네이버 로그인만 추가로 필요한 건)
 *   보통  댓글 달기, 할 일 2개, 네이버 외 회원가입·본인인증, 주관식·서술형, 50문항+, 미확인
 *   복잡  할 일 3개 이상, 캡처 인증/첨부, 후기·공모·창작, 직접 참석
 * @param {Item & { detail?: { steps?: string[] } }} it @returns {'간단' | '쉬움' | '보통' | '복잡'}
 */
export function levelOf(it) {
  const tags = Array.isArray(it.tags) ? it.tags : [];
  const has = (/** @type {string} */ t) => tags.includes(t);
  const detail = it.detail && typeof it.detail === 'object' ? it.detail : {};
  const stepsList = Array.isArray(detail.steps) ? detail.steps : [];
  const method = methodOf(it.hint);
  const mission = `${method} ${stepsList.join(' ')}`;
  const tasks = levelTasks(tags, mission);
  const taskList = [...tasks];
  const tapOnly = taskList.length > 0 && taskList.every((t) => LEVEL_TAP_TASKS.includes(t));

  // 복잡 — 할 일 3개 이상, 캡처 인증/첨부, 후기·공모·창작, 직접 참석
  if (has('공모') || it.category === '공모전') return '복잡';
  if (has('캡처') || tasks.has('캡처')) return '복잡';
  if (it.category === '좌담회·실물' || /사례(비|금)/.test(String(it.reward ?? ''))) return '복잡';
  if (LEVEL_REVIEW_CREATIVE.test(mission)) return '복잡';
  if (LEVEL_VISIT.test(mission)) return '복잡';
  if (taskList.length >= 3 && !tapOnly) return '복잡';

  // 보통 — 댓글, 할 일 2개, 네이버 외 회원가입·본인인증, 주관식·서술형, 50문항+, 미확인, 다회성 미션
  if (levelMultiday(mission)) return '보통';
  if (tasks.has('댓글')) return '보통';
  if (!tapOnly && taskList.length >= 2) return '보통';
  if (DEMANDING.test(mission)) return '보통';
  if (manyQuestions(it.hint)) return '보통';
  if (LEVEL_MEMBER_PLACE.some(has) || LEVEL_MEMBER_HOST.test(String(it.url ?? ''))) return '보통';
  if (/원문\s*공지에서\s*확인/.test(method) && stepsList.length <= 1) return '보통';

  // 간단 / 쉬움
  const sns = LEVEL_SNS_PLACE_TAGS.some(has);
  const forms = LEVEL_FORM_TAGS.some(has);
  const openNoLogin = has('무로그인') || LEVEL_OPEN_HOST.test(String(it.url ?? '')) || (forms && !sns && !has('로그인필요'));
  if (!taskList.length) {
    if (has('무로그인')) {
      if (/이름|성명|연락처/.test(mission)) return '간단';
      if (/작성|서명/.test(mission)) return '쉬움';
    }
    return '보통';
  }
  if (tapOnly) {
    if (tasks.has('퀴즈') && !(openNoLogin && /정답\s*:/.test(String(it.hint ?? '')))) return sns && !forms ? '보통' : '쉬움';
    return openNoLogin ? '간단' : '쉬움';
  }
  if (taskList.length === 1 && LEVEL_ONE_TAP.includes(taskList[0]) && !has('유튜브')) {
    const t = taskList[0];
    if (t === '폼제출' || t === '출석' || t === '채널추가' || openNoLogin || !MORE_TO_DO.test(String(it.title ?? ''))) return '쉬움';
  }
  return '보통';
}
/** 간단·쉬움 (첫 화면과 추천에 먼저 올리는 것) @param {Item} it */
export const isEasy = (it) => ['간단', '쉬움'].includes(levelOf(it));

/**
 * 화면에서 쓰는 태그 — 원본의 난이도 태그를 떼고 levelOf 로 정한 하나를 붙인다.
 * 긴 설문은 자료의 난이도가 「간단」이어도 화면에서는 「쉬움」이다 (2026-12-31).
 * 「무로그인」은 난이도가 아니라 로그인이 필요 없다는 표시로만 남긴다 (첫 화면의 ?lv=무로그인 이 쓴다).
 * 좌담회 모집 글에 붙은 「무로그인」·「실물」은 맞지 않아 바꾼다.
 * 공모전 상금과 좌담회 사례비는 응모해서 뽑히는 경품이 아니므로 「고보상」에 넣지 않는다.
 * @param {Item} it @returns {string[]}
 */
export const tagsOf = (it) => {
  const drop = [...RETIRED_TAGS, ...LEVELS, ...(isRecruit(it) ? ['무로그인'] : []), ...(isRecruit(it) || ['공모전', '좌담회·실물'].includes(it.category) ? ['고보상'] : [])];
  const rest = it.tags.filter((t) => !drop.includes(t)).map((t) => (t === '실물' && isRecruit(it) ? '현금' : t));
  const level = levelOf(it);
  return [...new Set([...rest, level === '간단' && isLongSurvey(it) ? '쉬움' : level])];
};

/** 정답 칸에 있지만 정답이 아닌 글자 — 문제 형식(OX 3문항) · 빈칸이 남은 문제와 보기 · 초성 힌트 · 문장에서 잘못 잘린 조각 · 「정보 확보」 같은 안내 문구 */
const NOT_ANSWER = /^(OX|객관식|주관식|퀴즈)?\s*(총\s*)?\d+\s*문항$|□|[ㄱ-ㅎ]{2,}|^(만 기입|부|단어|공개 영상|(정답\s*)?정보\s*확보|(정답\s*)?확인\s*(중|필요)|미정|추후(\s.*)?|.*(시청|청취|확인|참고)\s*필요)$/i;
/** hint 의 「정답:」 뒤 글자 그대로 @param {string} hint */
export const rawAnswer = (hint) => answerLast(hint).match(/정답:\s*(.+)$/)?.[1].trim() ?? '';
/** 정답으로 보여 줘도 되는 것만. 아니면 '' @param {string} hint */
export function answerOf(hint) {
  const answer = rawAnswer(hint);
  return NOT_ANSWER.test(answer) ? '' : answer;
}

/** 구글에 올리는 상세 — 「간단」·「쉬움」이거나(추천에 뜨는 것이 모두 여기 든다), 정답이 있거나, 참여 설명이 60자 이상. 나머지는 구글 검색에서만 뺀다 (events.ts · astro.config.mjs 가 같이 쓴다) @param {Item} it */
export const hasSubstance = (it) => tagsOf(it).some((t) => t === '간단' || t === '쉬움') || answerOf(it.hint) !== '' || String(it.hint || '').length >= 60;

/** 주최사가 AI·자동화 참여를 금지한 것 — 참여 방법 문구에 적혀 있다 @param {Item} it */
export const bansAutomation = (it) => /(AI|자동화|매크로|자동 ?프로그램)[^·]{0,12}금지/i.test(String(it.hint || ''));
