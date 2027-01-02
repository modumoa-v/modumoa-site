import type { APIRoute } from 'astro';
import { groupApptech, isGuess, todayOnly } from '../lib/apptech';
import { dailyPosts, latestApptech } from '../lib/content';
import { ACTIVE_ITEMS, BUILD_DATE, LEVELS, SORTERS, STATS, addDaysISO, categoryCounts, closeTime, extraNeeds, formatDateLong, formatUpdatedAt, isOpenEnded, parseHint, rulesOf, type EventItem } from '../lib/events';
import { missingInfo } from '../lib/participation.mjs';
import { homePicks } from '../lib/picks';
import { SITE } from '../lib/site';

/**
 * AI 검색이 읽는 요약 (안내는 public/llms.txt). 빌드할 때마다 새로 만든다.
 * 진행 중인 이벤트를 모두 싣는다. 앞부분만 읽는 곳이 많으므로 퀴즈 정답·추천·마감 가까운 것을 먼저 둔다.
 * 상세 화면에 공개된 내용(제목·주최·경품·마감·발표·참여 방법·상세 주소)만 적는다. 운영자의 응모·당첨 기록이나 내부 메모는 넣지 않는다.
 */
const oneLine = (s: string) => s.replace(/\s+/g, ' ').replace(/[[\]]/g, (c) => (c === '[' ? '(' : ')')).trim();

export const GET: APIRoute = async ({ site }) => {
  const url = (path: string) => new URL(path, site!).href;
  const line = (it: EventItem) => {
    const how = [parseHint(it).method, ...extraNeeds(it)].filter(Boolean).join(' · ');
    const level = LEVELS.find((l) => it.tags.includes(l));
    return `- [${oneLine(it.title)}](${url(`/deal/${it.id}/`)}): ${[
      it.org && `주최 ${oneLine(it.org)}`,
      it.reward && `경품 ${oneLine(it.reward)}`,
      isOpenEnded(it.deadline) ? '마감 소진 시까지(선착순)' : `마감 ${[it.deadline, closeTime(it)].filter(Boolean).join(' ')}`,
      it.announce && `발표 ${it.announce}`,
      how && `참여 ${oneLine(how)}`,
      rulesOf(it).length > 0 && `제한 ${oneLine(rulesOf(it).join(', '))}`,
      it.tags.includes('무로그인') && !how.includes('로그인') && '로그인 없이 참여',
      level && `난이도 ${level}`,
    ].filter(Boolean).join(' / ')}`;
  };
  const section = (name: string, all: EventItem[]) => (all.length ? [`## ${name} (${all.length}건)`, '', ...[...all].sort((a, b) => a.deadline.localeCompare(b.deadline) || missingInfo(a) - missingInfo(b) || SORTERS.deadline(a, b)).map(line), ''] : []);
  const today = BUILD_DATE;
  const tomorrow = addDaysISO(today, 1);
  const week = addDaysISO(today, 7);
  // 앱테크 퀴즈: 가장 최근 날짜에 올라온 정답 (이어 온 지난 문제는 뺀다)
  const quiz = latestApptech(await dailyPosts());
  const { apps, rest } = groupApptech(quiz?.slots ?? []);
  const answers = [...apps.flatMap((a) => todayOnly(a.slots).map((q) => ({ q, label: a.label }))), ...rest.map((q) => ({ q, label: '' }))];
  const quizLines = quiz && answers.length ? [`## 앱테크 퀴즈 정답 (${quiz.date})`, '', `새 정답은 하루에 여러 번 올라옵니다. 최신 정답: ${url('/quiz/')}`, '', ...answers.map(({ q, label }) => `- ${label && !q.name.includes(label.split(' ')[0]) ? `${label} ` : ''}${oneLine(q.name)}: ${oneLine(q.answer)}${isGuess(q) ? ' (예상, 확인된 정답 아님)' : ''}`), ''] : [];
  const body = [
    `# ${SITE.name} — 진행 중인 이벤트 전체 목록`,
    '',
    `> ${formatDateLong(BUILD_DATE)} 기준으로 응모할 수 있는 이벤트 ${ACTIVE_ITEMS.length}건을 정리했습니다. 오늘 마감은 ${STATS.today}건입니다. 이벤트 자료 갱신: ${formatUpdatedAt()} (KST)`,
    '',
    '비공식 정보 사이트입니다. 응모 조건, 당첨 인원, 마감 시각은 각 상세 화면에 연결된 주최사 원문 공지에서 확인해야 합니다.',
    '',
    ...quizLines,
    '## 추천 이벤트',
    '',
    ...homePicks().map((p) => line(p.item)),
    '',
    '## 종류별 건수',
    '',
    ...categoryCounts(ACTIVE_ITEMS).map((c) => `- ${c.name}: ${c.count}건`),
    '',
    '## 다른 화면',
    '',
    `- [오늘의 정리](${url('/daily/')}): 새 이벤트와 마감 임박 이벤트, 날짜별 글`,
    `- [오늘의 퀴즈 정답](${url('/quiz/')}): 앱테크 퀴즈 정답`,
    `- [파킹통장 금리 비교](${url('/parking/')}): 금액별 실효 금리와 세후 이자`,
    `- [카드 캐시백 비교](${url('/cards/')}): 신규 발급 캐시백과 조건`,
    `- [계산기](${url('/calc/')}): 이자, 연봉 실수령액, 육아휴직 급여, 출산 지원금`,
    `- [생활 혜택 가이드](${url('/guides/')}): 이벤트 참여와 지원금 안내`,
    '',
    ...section(`오늘 마감 ${today}`, ACTIVE_ITEMS.filter((it) => it.deadline === today)),
    ...section(`내일 마감 ${tomorrow}`, ACTIVE_ITEMS.filter((it) => it.deadline === tomorrow)),
    ...section(`${week}까지 마감`, ACTIVE_ITEMS.filter((it) => it.deadline > tomorrow && it.deadline <= week)),
    ...section('그 뒤에 마감', ACTIVE_ITEMS.filter((it) => it.deadline > week)),
  ].join('\n');
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
