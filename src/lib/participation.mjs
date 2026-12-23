/**
 * 이벤트에 「실제로 해야 하는 일」과 정보가 얼마나 채워져 있는지를 태그·참여 방법·경품 문구에서 읽는다.
 * 화면(src/lib/events.ts)과 스크립트(scripts/new-daily.mjs · scripts/check-events.mjs)가 같은 규칙을 쓰도록 여기 한곳에 둔다.
 *
 * 걸리는 시간은 재 본 적이 없으므로 시간으로 부르지 않는다. 데이터에 남아 있는 「10초컷」 태그는 읽을 때 버린다(RETIRED_TAGS).
 *
 * @typedef {{ tags: string[], hint: string, reward: string, category?: string }} Item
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
/** 무엇을 해야 하는지 알 수 없는 것 @param {Item} it */
export const methodUnclear = (it) => !steps(it).length && /^$|원문 공지에서 확인|^이벤트 참여/.test(methodOf(it.hint));

/**
 * 빠진 핵심 정보의 수 — 0 경품·방법 모두 있음 · 1 하나가 불명확 · 2 둘 다 불명확.
 * 같은 마감일 안에서 이 값이 작은 것을 먼저 보여 준다. 화면에는 표시하지 않는다.
 * @param {Item} it
 */
export const missingInfo = (it) => Number(rewardUnclear(it)) + Number(methodUnclear(it));

/** 댓글로 답을 쓰는 퀴즈 — 태그는 둘이지만 하는 일은 댓글 하나다 @param {Item} it */
const commentQuiz = (it) => steps(it).join() === '댓글,퀴즈';
/** 태그에는 없지만 참여 방법에 적힌 손이 가는 조건 */
const DEMANDING = /서술|주관식|캡차|자동입력|회원 ?가입|앱 ?설치|본인 ?인증|후기/;
/** @param {string} hint */
const manyQuestions = (hint) => [...methodOf(hint).matchAll(/(\d+)\s*문항/g)].some((m) => Number(m[1]) >= 8);
/**
 * 할 일이 한 가지뿐인 것 (댓글만, 설문만, 댓글로 답하는 퀴즈 …). 캡처·서술형·8문항 이상·가입·인증이 있거나 무엇을 하는지 모르면 넣지 않는다.
 * @param {Item} it
 */
const oneThing = (it) =>
  (steps(it).length === 1 || commentQuiz(it)) && !it.tags.includes('캡처') && !DEMANDING.test(methodOf(it.hint)) && !manyQuestions(it.hint);
/** 무로그인·간단이면서 할 일이 한 가지뿐인 것 (정렬 가산점) @param {Item} it */
export const isEasy = (it) => (it.tags.includes('무로그인') || it.tags.includes('간단')) && oneThing(it);

/** 신청 → 선발 → 직접 참석을 거쳐 사례비를 받는 것 (좌담회 · 제품 테스트 · 조사 참여자 모집) @param {Item} it */
export const isRecruit = (it) => it.category === '좌담회·실물' || /사례(비|금)/.test(String(it.reward ?? ''));
/** 모집 글에 붙은 「무로그인」·「실물」은 맞지 않아 바꾼다. 복잡으로 읽어 추천순의 맨 뒤로 간다 @param {string} t */
const recruitTag = (t) => (/^(무로그인|간단|보통)$/.test(t) ? '복잡' : t === '실물' ? '현금' : t);

/**
 * 화면에서 쓰는 태그. 난이도는 서로 겹치지 않는다.
 *   무로그인  로그인 없이 참여
 *   간단      로그인은 하지만 할 일이 한 가지뿐
 *   보통      할 일이 두 가지 이상이거나 캡처·인증·가입이 필요 (무엇을 하는지 모르는 것도 여기)
 *   복잡      후기·공모·창작
 * 원본의 「간단」은 할 일이 여러 가지인 것에도 붙어 있어, 한 가지가 아니면 「보통」으로 바꿔 읽는다.
 * @param {Item} it @returns {string[]}
 */
export const tagsOf = (it) => {
  const tags = it.tags.filter((t) => !RETIRED_TAGS.includes(t));
  if (isRecruit(it)) return [...new Set(tags.map(recruitTag))];
  return tags.map((t) => (t === '간단' && !oneThing(it) ? '보통' : t));
};

/** 정답 칸에 있지만 정답이 아닌 글자 — 문제 형식(OX 3문항) · 빈칸이 남은 문제와 보기 · 초성 힌트 · 문장에서 잘못 잘린 조각 · 「정보 확보」 같은 안내 문구 */
const NOT_ANSWER = /^(OX|객관식|주관식|퀴즈)?\s*(총\s*)?\d+\s*문항$|□|[ㄱ-ㅎ]{2,}|^(만 기입|부|단어|공개 영상|(정답\s*)?정보\s*확보|(정답\s*)?확인\s*(중|필요)|미정|추후(\s.*)?)$/i;
/** hint 의 「정답:」 뒤 글자 그대로 @param {string} hint */
export const rawAnswer = (hint) => String(hint || '').match(/정답:\s*(.+)$/)?.[1].trim() ?? '';
/** 정답으로 보여 줘도 되는 것만. 아니면 '' @param {string} hint */
export function answerOf(hint) {
  const answer = rawAnswer(hint);
  return NOT_ANSWER.test(answer) ? '' : answer;
}

/** 주최사가 AI·자동화 참여를 금지한 것 — 참여 방법 문구에 적혀 있다 @param {Item} it */
export const bansAutomation = (it) => /(AI|자동화|매크로|자동 ?프로그램)[^·]{0,12}금지/i.test(String(it.hint || ''));
