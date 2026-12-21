import type { APIRoute } from 'astro';
import { ACTIVE_ITEMS, BUILD_DATE, addDaysISO } from '../lib/events';
import { SITE } from '../lib/site';

/**
 * 마감 달력 구독 파일. 이벤트마다 일정을 만들면 달력이 뒤덮이므로,
 * 날짜별로 종일 일정 하나에 「마감 N건」과 주요 이벤트를 담는다.
 */
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
/** RFC 5545: 한 줄은 75옥텟을 넘기지 않는다 */
function fold(line: string): string {
  const out: string[] = [];
  let cur = '';
  let bytes = 0;
  for (const ch of line) {
    const b = new TextEncoder().encode(ch).length;
    if (bytes + b > 73) {
      out.push(cur);
      cur = ' ';
      bytes = 1;
    }
    cur += ch;
    bytes += b;
  }
  out.push(cur);
  return out.join('\r\n');
}
const compact = (iso: string) => iso.replace(/-/g, '');

export const GET: APIRoute = ({ site }) => {
  const base = site!.toString().replace(/\/$/, '');
  const byDay = new Map<string, typeof ACTIVE_ITEMS>();
  const until = addDaysISO(BUILD_DATE, 45);
  for (const it of ACTIVE_ITEMS) {
    if (it.deadline > until) continue;
    byDay.set(it.deadline, [...(byDay.get(it.deadline) ?? []), it]);
  }
  const stamp = `${compact(BUILD_DATE)}T000000Z`;
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', `PRODID:-//${SITE.name}//deadline//KO`, 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${SITE.name} 이벤트 마감`, 'X-WR-TIMEZONE:Asia/Seoul', 'REFRESH-INTERVAL;VALUE=DURATION:PT12H', 'X-PUBLISHED-TTL:PT12H'];
  for (const [day, items] of [...byDay.entries()].sort()) {
    const noLogin = items.filter((it) => it.tags.includes('무로그인')).length;
    const top = items.slice(0, 8).map((it) => `· ${it.title}${it.reward ? ` (${it.reward})` : ''}\n  ${base}/deal/${it.id}/`);
    lines.push(
      'BEGIN:VEVENT',
      `UID:deadline-${day}@modumoa`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${compact(day)}`,
      `DTEND;VALUE=DATE:${compact(addDaysISO(day, 1))}`,
      fold(`SUMMARY:${esc(`이벤트 마감 ${items.length}건 (무로그인 ${noLogin}건)`)}`),
      fold(`DESCRIPTION:${esc(`${top.join('\n')}${items.length > 8 ? `\n외 ${items.length - 8}건` : ''}\n\n전체 보기: ${base}/`)}`),
      fold(`URL:${base}/`),
      'TRANSP:TRANSPARENT',
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return new Response(lines.join('\r\n') + '\r\n', { headers: { 'Content-Type': 'text/calendar; charset=utf-8' } });
};
