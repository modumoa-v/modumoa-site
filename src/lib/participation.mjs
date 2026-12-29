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

/** 정답 앞까지의 참여 방법 @param {string} hint */
export const methodOf = (hint) => String(hint || '').replace(/\s*·?\s*정답:.*$/, '').trim();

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

/** 태그에는 없지만 참여 방법에 적힌 손이 가는 조건 */
const DEMANDING = /서술|주관식|캡차|자동입력|회원 ?가입|앱 ?설치|본인 ?인증|후기|셋 다|모두 해야/;
/** @param {string} hint */
const manyQuestions = (hint) => [...methodOf(hint).matchAll(/(\d+)\s*문항/g)].some((m) => Number(m[1]) >= 8);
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
  if (isEasy(it)) return 0;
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
/**
 * 난이도 — 할 일의 개수만이 아니라 사람이 귀찮아하는 정도로 나눈다. 원본의 난이도 태그는 「복잡」만 그대로 믿는다.
 *   간단  폼(네이버폼·구글폼)이나 로그인 없는 화면에서 설문·투표·정답을 아는 퀴즈로 끝나는 것, 로그인 없이 이름·연락처만 적는 것
 *   쉬움  그 밖의 설문·투표, 답을 직접 찾는 퀴즈, 팔로우만·카카오 채널 추가만처럼 한 번 누르면 끝나는 것
 *   보통  댓글, 유튜브 구독자 이벤트(구독이라고만 적혀 있어도 댓글까지 달아야 한다), 할 일 두 가지, 댓글로 답하는 SNS 퀴즈, 회원 가입·본인 인증이 필요한 곳, 서술형·8문항 이상, 무엇을 하는지 모르는 것
 *   복잡  할 일 세 가지 이상, 캡처 첨부, 후기·공모·창작, 뽑힌 뒤 직접 참석하는 좌담회·제품 테스트
 * @param {Item} it @returns {'간단' | '쉬움' | '보통' | '복잡'}
 */
export function levelOf(it) {
  const has = (/** @type {string} */ t) => it.tags.includes(t);
  const list = steps(it);
  const tapOnly = list.length > 0 && list.every((s) => TAP_STEPS.includes(s));
  if (has('복잡') || isRecruit(it) || has('공모') || has('캡처') || (list.length >= 3 && !tapOnly)) return '복잡';
  const method = methodOf(it.hint);
  const url = String(it.url ?? '');
  if (unread(it) || MEMBER_PLACE.some(has) || MEMBER_HOST.test(url) || DEMANDING.test(method) || manyQuestions(it.hint)) return '보통';
  const sns = SNS_PLACE.some(has);
  const open = has('무로그인') || OPEN_HOST.test(url) || (FORMS.some(has) && !sns);
  if (!list.length) return !has('무로그인') ? '보통' : /작성|서명/.test(method) ? '쉬움' : /이름|성명|연락처/.test(method) ? '간단' : '보통';
  if (!tapOnly) return list.length === 1 && ONE_TAP.includes(list[0]) && !has('유튜브') && (open || !MORE_TO_DO.test(String(it.title ?? ''))) ? '쉬움' : '보통';
  if (list.includes('퀴즈') && !(open && answerOf(it.hint))) return sns && !FORMS.some(has) ? '보통' : '쉬움';
  return open ? '간단' : '쉬움';
}
/** 간단·쉬움 (첫 화면과 추천에 먼저 올리는 것) @param {Item} it */
export const isEasy = (it) => ['간단', '쉬움'].includes(levelOf(it));

/**
 * 화면에서 쓰는 태그 — 원본의 난이도 태그를 떼고 levelOf 로 정한 하나를 붙인다.
 * 「무로그인」은 난이도가 아니라 로그인이 필요 없다는 표시로만 남긴다 (첫 화면의 ?lv=무로그인 이 쓴다).
 * 좌담회 모집 글에 붙은 「무로그인」·「실물」은 맞지 않아 바꾼다.
 * 공모전 상금과 좌담회 사례비는 응모해서 뽑히는 경품이 아니므로 「고보상」에 넣지 않는다.
 * @param {Item} it @returns {string[]}
 */
export const tagsOf = (it) => {
  const drop = [...RETIRED_TAGS, ...LEVELS, ...(isRecruit(it) ? ['무로그인'] : []), ...(isRecruit(it) || ['공모전', '좌담회·실물'].includes(it.category) ? ['고보상'] : [])];
  const rest = it.tags.filter((t) => !drop.includes(t)).map((t) => (t === '실물' && isRecruit(it) ? '현금' : t));
  return [...new Set([...rest, levelOf(it)])];
};

/** 정답 칸에 있지만 정답이 아닌 글자 — 문제 형식(OX 3문항) · 빈칸이 남은 문제와 보기 · 초성 힌트 · 문장에서 잘못 잘린 조각 · 「정보 확보」 같은 안내 문구 */
const NOT_ANSWER = /^(OX|객관식|주관식|퀴즈)?\s*(총\s*)?\d+\s*문항$|□|[ㄱ-ㅎ]{2,}|^(만 기입|부|단어|공개 영상|(정답\s*)?정보\s*확보|(정답\s*)?확인\s*(중|필요)|미정|추후(\s.*)?|.*(시청|청취|확인|참고)\s*필요)$/i;
/** hint 의 「정답:」 뒤 글자 그대로 @param {string} hint */
export const rawAnswer = (hint) => String(hint || '').match(/정답:\s*(.+)$/)?.[1].trim() ?? '';
/** 정답으로 보여 줘도 되는 것만. 아니면 '' @param {string} hint */
export function answerOf(hint) {
  const answer = rawAnswer(hint);
  return NOT_ANSWER.test(answer) ? '' : answer;
}

/** 구글에 올리는 상세 — 「간단」·「쉬움」이거나(추천에 뜨는 것이 모두 여기 든다), 정답이 있거나, 참여 설명이 60자 이상. 나머지는 구글 검색에서만 뺀다 (events.ts · astro.config.mjs 가 같이 쓴다) @param {Item} it */
export const hasSubstance = (it) => tagsOf(it).some((t) => t === '간단' || t === '쉬움') || answerOf(it.hint) !== '' || String(it.hint || '').length >= 60;

/** 주최사가 AI·자동화 참여를 금지한 것 — 참여 방법 문구에 적혀 있다 @param {Item} it */
export const bansAutomation = (it) => /(AI|자동화|매크로|자동 ?프로그램)[^·]{0,12}금지/i.test(String(it.hint || ''));
