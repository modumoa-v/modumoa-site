import type { APIRoute } from 'astro';
import { ACTIVE_ITEMS, BUILD_DATE, SORTERS, STATS, addDaysISO, categoryCounts, formatDateLong, formatUpdatedAt, type EventItem } from '../lib/events';
import { HUBS, HUB_COUNTS, hubHref } from '../lib/hubs';
import { missingInfo } from '../lib/participation.mjs';
import { homePicks } from '../lib/picks';
import { SITE } from '../lib/site';

/**
 * AI 검색이 읽는 요약 (안내는 public/llms.txt). 빌드할 때마다 새로 만든다.
 * 목록에 공개된 내용(제목·주최·경품·마감·상세 주소)만 적는다. 운영자의 응모·당첨 기록이나 내부 메모는 넣지 않는다.
 */
const PER_DAY = 20;
const oneLine = (s: string) => s.replace(/\s+/g, ' ').replace(/[[\]]/g, (c) => (c === '[' ? '(' : ')')).trim();

export const GET: APIRoute = ({ site }) => {
  const url = (path: string) => new URL(path, site!).href;
  const line = (it: EventItem) =>
    `- [${oneLine(it.title)}](${url(`/deal/${it.id}/`)}): ${[it.org && `주최 ${oneLine(it.org)}`, it.reward && `경품 ${oneLine(it.reward)}`, `마감 ${it.deadline}`].filter(Boolean).join(' / ')}`;
  const closing = (day: string, name: string) => {
    const all = ACTIVE_ITEMS.filter((it) => it.deadline === day).sort((a, b) => missingInfo(a) - missingInfo(b) || SORTERS.deadline(a, b));
    if (!all.length) return [];
    return [`## ${name} 마감 (${day}, 모두 ${all.length}건${all.length > PER_DAY ? ` 중 ${PER_DAY}건` : ''})`, '', ...all.slice(0, PER_DAY).map(line), ''];
  };
  const body = [
    `# ${SITE.name} — 진행 중인 이벤트 요약`,
    '',
    `> ${formatDateLong(BUILD_DATE)} 기준으로 응모할 수 있는 이벤트 ${ACTIVE_ITEMS.length}건을 정리했습니다. 오늘 마감은 ${STATS.today}건입니다. 이벤트 자료 갱신: ${formatUpdatedAt()} (KST)`,
    '',
    '비공식 정보 사이트입니다. 응모 조건, 당첨 인원, 마감 시각은 각 상세 화면에 연결된 주최사 원문 공지에서 확인해야 합니다.',
    '',
    ...closing(BUILD_DATE, '오늘'),
    ...closing(addDaysISO(BUILD_DATE, 1), '내일'),
    '## 추천 이벤트',
    '',
    ...homePicks().map((p) => line(p.item)),
    '',
    '## 종류별 건수',
    '',
    ...categoryCounts(ACTIVE_ITEMS).map((c) => `- ${c.name}: ${c.count}건`),
    '',
    '## 조건별 목록',
    '',
    ...HUBS.filter((h) => HUB_COUNTS[h.slug] > 0).map((h) => `- [${h.label}](${url(hubHref(h.slug))}): ${HUB_COUNTS[h.slug]}건`),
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
  ].join('\n');
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
