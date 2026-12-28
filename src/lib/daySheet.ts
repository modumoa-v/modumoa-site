import { APPTECH_APPS, appOf, entryRows, type QuizSlot } from './apptech';
import { dailyArt } from './dailyArt';
import { BUILD_DATE, byId, isClosed } from './events';
import { steps } from './participation.mjs';
import { keepDot, phoneName, phoneOrg } from './prizePic';

/** 「이벤트 정리」 글을 PC 티켓 판(components/DaySheet.astro)에 놓을 자료로 읽는다 */
export interface SheetItem {
  id: number;
  href: string;
  name: string;
  people: string;
  /** 대표 이벤트에서 이름 뒤에 딸린 다른 경품 */
  extra: string;
  how: string;
  answer: string;
  org: string;
  /** 마감일. 이미 내려간 이벤트는 빈 값 */
  deadline: string;
  /** 오늘 끝나지 않을 때만 적는 마감 (오늘 것은 제목 옆에 한 번만 적는다) */
  due: string;
  ended: boolean;
}
export interface SheetQuiz { app: string; label: string; name: string; href: string; answer: string }
export interface Sheet {
  groups: { name: string; tone: number; art: string; items: SheetItem[] }[];
  quiz: SheetQuiz[];
  quizDate: string;
}

const LINE = /^\d+\. \[([^\]]+)\]\((\/deal\/(\d+)\/)\) — (.+)$/;
const DUE = /, (?:\d{4}년 )?\d+월 \d+일(?: (?:오전|오후|낮|밤) \d+시(?: \d+분)?)? 마감$/;
const ANSWER = /(?:^|, )정답 ['‘"]?(.+?)['’"]?(?=, (?:인스타그램|유튜브|네이버|카카오톡|페이스북)|$)/;
const TONES = [/커피|빵|카페/, /치킨|배달|버거|피자/, /상품권|포인트/, /퀴즈|정답/];
/** 한 줄에 들어가는 참여 방법의 글자 수. 넘으면 해야 하는 일만 짧게 적는다 */
const HOW = 24;

/** 「A 5명·B 10명」 → [A 5명, B 10명] */
const prizes = (prize: string) => prize.split(/(?<=\d\s?명)\s*[·+,]\s*/);
const count = (s: string) => Number(s.match(/(\d[\d,]*)\s?명/)?.[1]?.replace(/,/g, '') ?? 0);

function itemOf(line: RegExpMatchArray, lead: boolean): SheetItem {
  const [, prize, href, no, rest] = line as unknown as [string, string, string, string, string];
  const id = Number(no);
  const event = byId(id);
  const parts = prizes(prize);
  const several = parts.length > 1;
  const total = parts.reduce((n, p) => n + count(p), 0);
  const first = several && lead ? parts[0]! : prize;
  const people = several && !lead ? `${total.toLocaleString('ko-KR')}명` : (first.match(/(?:총\s*)?\d[\d,]*\s?명$/)?.[0] ?? '');
  const name = phoneName(first.slice(0, people && !several ? first.length - people.length : undefined).replace(/\s?(?:총\s*)?\d[\d,]*\s?명$/, '').trim());
  const org = event?.org ?? '';
  let how = rest.replace(DUE, '');
  const answer = how.match(ANSWER)?.[1] ?? '';
  for (const o of [org, phoneOrg(org), org.split(' ')[0]!]) if (o.length > 1 && how.startsWith(`${o} `)) how = how.slice(o.length + 1);
  how = how.replace(/^(?:인스타그램|유튜브) (?=팔로우|구독|좋아요)/, '').replace(/ (?:참여|제출|응답)$/, '');
  if (how.length > HOW && event) how = steps(event).join('·') || how;
  const deadline = event?.deadline ?? '';
  const ended = !event || isClosed(event);
  const [, m, d] = deadline.split('-').map(Number);
  return {
    id, href, ended, deadline, answer,
    name: keepDot(name),
    people,
    extra: several && lead ? keepDot(parts.slice(1).join('·')) : '',
    how: keepDot(how),
    org: phoneOrg(org),
    due: !ended && deadline !== BUILD_DATE ? `${m}.${d} 마감` : '',
  };
}

/** 분야마다 두세 줄인 글만 티켓으로 만든다. 모양이 다른 글은 null (글 화면 그대로) */
export function daySheet(body: string, quiz: { date: string; slots: QuizSlot[] } | null): Sheet | null {
  const parts = body.split(/^## /m).slice(1).filter((p) => !p.startsWith('저라면'));
  const used = new Set<string>();
  const groups = parts.map((p, i) => {
    const [title = '', ...lines] = p.split(/\r?\n/);
    const rows = lines.map((l) => l.match(LINE)).filter((m) => m !== null);
    const tone = TONES.findIndex((re) => re.test(title));
    const group = { name: title.replace(/ TOP \d+$/, '').trim(), tone: tone < 0 ? i % TONES.length : tone, art: '', items: rows.map((m, n) => itemOf(m, n === 0)) };
    // 그림이 겹치면 분야 이름으로 고른다
    const tries = [rows[0]?.[1] ?? '', title, ['커피', '치킨', '상품권', '네이버페이'][group.tone]!].map(dailyArt);
    group.art = tries.find((a) => !used.has(a)) ?? tries[0]!;
    used.add(group.art);
    return group;
  });
  if (groups.length < 2 || groups.some((g) => g.items.length < 2 || g.items.length > 3)) return null;
  const rows = quiz ? entryRows(quiz.slots, 4) : [];
  return {
    groups,
    quizDate: quiz?.date ?? '',
    quiz: rows.length < 4 ? [] : rows.map((r) => {
      const app = appOf({ name: r.name, answer: r.answer } as QuizSlot) ?? 'rest';
      const label = APPTECH_APPS.find((a) => a.key === app)?.label ?? '기타';
      return { app, label, href: r.href, answer: r.answer, name: r.name.replace(/^(?:토스|캐시워크|신한|KB)\s*/, '').replace(/ 문제$/, '') };
    }),
  };
}
