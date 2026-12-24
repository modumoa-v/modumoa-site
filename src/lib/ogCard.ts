/**
 * 카카오톡 등에 뜨는 공유 카드 그림(1200×630)의 모양과 내용. 그림은 src/pages/og/[...slug].png.ts 가 빌드 때 만든다.
 * 색 바탕에 종이 티켓 한 장이 온전히 놓인 모양이다. 카톡에서 폭 260px 로 줄어도 티켓으로 읽히게 윤곽과 홈을 크게 그린다.
 * 메신저가 가운데만 정사각형으로 자르기도 하므로 제목은 가운데 630px 안에 둔다. 지난 숫자가 남지 않게 날마다 바뀌는 건수는 넣지 않는다.
 */
import { createHash } from 'node:crypto';
import self from './ogCard.ts?raw';
import { dailyLabel, guideShort, hasOwnOg, type DailyPost, type GuidePost } from './content';
import { PAGE_ITEMS, byId, isClosed, type EventItem } from './events';
import { guidePic } from './guidePic';
import { HUBS } from './hubs';
import { dealShare } from './ogText';
import { prizeOf } from './prize';

export interface Card {
  /** 크게 적는 말 */
  title: string;
  /** 뜯는 조각에 적는 짧은 말 (당첨 인원 · 화면 종류). 늘 한 줄이다 */
  tag: string;
  /** 제목 아래 한 줄 (주최) */
  by?: string;
  /** src/assets/prize/*.svg 의 이름 */
  pic: string;
  color: string;
}

const PAPER = '#fffefa';
const INK = '#232320';
const CORAL = '#e74724';
const [PEACH, YELLOW, MINT, SKY, BLUE, LILAC, ORCHID, PINK] = ['#ffbc9d', '#ffdb70', '#99e5c3', '#93dfe0', '#aaccfa', '#cdbfff', '#ebbdf0', '#ffb9cd'];

/* ---------- 카드 내용 ---------- */

/** 메뉴 화면 — /og/page/<이름>.png */
export const PAGE_CARDS: Record<string, Card> = {
  daily: { title: '오늘의 이벤트 정리', tag: '매일', pic: 'calendar', color: YELLOW },
  quiz: { title: '오늘의 퀴즈 정답', tag: '정답', pic: 'puzzle', color: MINT },
  'quiz-toss': { title: '토스 퀴즈 정답', tag: '정답', pic: 'puzzle', color: BLUE },
  'quiz-cashwalk': { title: '캐시워크 퀴즈 정답', tag: '정답', pic: 'puzzle', color: PEACH },
  'quiz-shinhan': { title: '신한 쏠 퀴즈 정답', tag: '정답', pic: 'puzzle', color: SKY },
  'quiz-kb': { title: 'KB 퀴즈 정답', tag: '정답', pic: 'puzzle', color: LILAC },
  guides: { title: '생활 혜택 가이드', tag: '가이드', pic: 'book', color: MINT },
  parking: { title: '파킹통장 금리 비교', tag: '비교', pic: 'gold', color: SKY },
  cards: { title: '신용카드 캐시백 비교', tag: '비교', pic: 'cards', color: LILAC },
  calc: { title: '연봉·이자·육아휴직 계산기', tag: '계산기', pic: 'cash', color: YELLOW },
  'calc-salary': { title: '연봉 실수령액 계산기', tag: '계산기', pic: 'wallet', color: YELLOW },
  'calc-interest': { title: '예금·적금 세후 이자 계산기', tag: '계산기', pic: 'gold', color: SKY },
  'calc-leave': { title: '육아휴직 급여 계산기', tag: '계산기', pic: 'calendar', color: PINK },
  'calc-childbirth': { title: '출산·육아 지원금 계산기', tag: '계산기', pic: 'baby', color: MINT },
};

const HUB_LOOK: Record<string, [string, string]> = {
  today: ['calendar', YELLOW],
  'this-week': ['calendar', MINT],
  'no-login': ['ticket', YELLOW],
  '10sec': ['phone', PEACH],
  quiz: ['puzzle', MINT],
  survey: ['stationery', YELLOW],
  'high-reward': ['gold', LILAC],
  naverpay: ['pay', MINT],
  gifticon: ['coupon', LILAC],
  instagram: ['camera', PINK],
  youtube: ['monitor', PEACH],
  contest: ['medal', SKY],
  vote: ['sticker', BLUE],
};
/** 모아보기 — /og/hub/<slug>.png */
export const HUB_CARDS: Record<string, Card> = Object.fromEntries(
  HUBS.map((h) => [h.slug, { title: h.heading, tag: '모아보기', pic: HUB_LOOK[h.slug]?.[0] ?? 'giftset', color: HUB_LOOK[h.slug]?.[1] ?? MINT }]),
);

/** 경품 종류의 색 — global.css 의 --tint 와 같다. 「기타」의 회색은 카드에서 흐려 보여 번호에 따라 네 색에서 고른다 */
const TINT: Record<string, string> = { coffee: YELLOW, pay: MINT, voucher: LILAC, food: PEACH, tech: BLUE };
const REST = [SKY, PINK, ORCHID, BLUE];
/** 이벤트 상세(진행 중) — /og/deal/<번호>.png */
export function dealCard(it: EventItem): Card {
  const { name, people, org, pic } = dealShare(it);
  return { title: name, tag: people || '경품', by: org || undefined, pic, color: TINT[prizeOf(it.reward)] ?? REST[it.id % REST.length] };
}

/** 마감된 상세는 경품 그림마다 한 장을 같이 쓴다 (빌드 시간) — /og/deal/closed-<그림>.png */
const closedCard = (pic: string): Card => ({ title: '마감된 이벤트', tag: '마감', pic, color: '#e1ded4' });

/** 이벤트 상세에 쓰는 그림 전부: [파일 이름, 내용] */
export const DEAL_CARDS: [string, Card][] = [
  ...PAGE_ITEMS.filter((it) => !isClosed(it)).map((it): [string, Card] => [String(it.id), dealCard(it)]),
  ...[...new Set(PAGE_ITEMS.filter(isClosed).map((it) => dealShare(it).pic))].map((pic): [string, Card] => [`closed-${pic}`, closedCard(pic)]),
];
const DEAL_SRC = new Map(DEAL_CARDS);

/** 정리 글 — 「12월 24일 이벤트 정리」에 회차만 이름표로 붙인다 */
export const dailyHead = (p: DailyPost): string => p.data.title.split(' — ')[0].replace(/\s*\d+개$/, '');
export function dailyCard(p: DailyPost): Card {
  // 큰 이벤트 하나를 다룬 글은 그 경품의 그림과 색을 쓴다
  const only = p.data.kind === 'event' ? byId(p.data.event_ids[0]) : undefined;
  if (only) return { ...dealCard(only), title: dailyHead(p), by: undefined };
  const round = dailyLabel(p).match(/\d+차$/)?.[0];
  return { title: dailyHead(p).replace(/\s*\d+차$/, ''), tag: round ?? '매일', pic: 'calendar', color: round === '2차' ? MINT : round === '3차' ? PEACH : YELLOW };
}

const GUIDE_COLORS: Record<string, string> = { '이벤트 참여': YELLOW, '당첨된 뒤': PEACH, '지원금·환급': MINT, '돈 관리': SKY };
export const guideCard = (g: GuidePost): Card => ({ title: guideShort(g), tag: '가이드', pic: guidePic(g.id), color: GUIDE_COLORS[g.data.category] ?? LILAC });

/* ---------- 주소 ---------- */

const PICS = import.meta.glob<string>('../assets/prize/*.svg', { query: '?raw', import: 'default', eager: true });
const picSvg = (name: string): string => {
  const svg = PICS[`../assets/prize/${name}.svg`];
  if (!svg) throw new Error(`공유 카드의 그림이 없습니다: ${name}`);
  return svg.trim();
};

/** 그림의 모양이나 글자가 바뀌면 주소(?v=)도 바뀐다 — 메신저가 저장해 둔 옛 그림을 계속 쓰지 않게 */
const src = (path: string, card: Card): string => `${path}?v=${createHash('md5').update(self + picSvg(card.pic) + JSON.stringify(card)).digest('hex').slice(0, 6)}`;

export const pageOg = (key: string): string => src(`/og/page/${key}.png`, PAGE_CARDS[key]);
export const hubOg = (slug: string): string => src(`/og/hub/${slug}.png`, HUB_CARDS[slug]);
export function dealOg(it: EventItem): string {
  const file = isClosed(it) ? `closed-${dealShare(it).pic}` : String(it.id);
  return src(`/og/deal/${file}.png`, DEAL_SRC.get(file)!);
}
export const guideOg = (g: GuidePost): string => src(`/og/guides/${g.id}.png`, guideCard(g));
export const dailyOg = (p: DailyPost): string => (hasOwnOg(p) ? src(`/og/daily/${p.id}.png`, dailyCard(p)) : pageOg('daily'));

/* ---------- 모양 ---------- */

/** 글자 폭(글자 크기의 배수) — Pretendard Bold 에서 잰 값. 줄을 우리가 나눠야 낱말 가운데서 끊기지 않는다 */
const GAP = -0.045;
const widthOf = (s: string): number =>
  [...s].reduce((w, c) => w + GAP + (/[가-힣]/.test(c) ? 0.86 : /[ .,:;·'!|ijlI]/.test(c) ? 0.3 : /[()[\]\-/ftr"]/.test(c) ? 0.42 : /[MW%@mw]/.test(c) ? 0.93 : /[A-Z0-9+=&]/.test(c) ? 0.68 : /[a-z]/.test(c) ? 0.6 : 0.9), 0);

/** 낱말 단위로 줄을 채운다. 「외」와 숫자 뒤의 단위는 앞말에 붙이고, loose 면 「·」「+」「/」 뒤에서도 끊는다 */
function fill(text: string, max: number, loose: boolean): string[] {
  const lines: string[] = [];
  const glued = text.replace(/ (외|등|각)$/, '\u00a0$1').replace(/(\d) (?=(?:만|천|원|명|개|잔|매|월)(?:\s|$))/g, '$1\u00a0');
  for (const word of glued.split(loose ? /(?<= )|(?<=[·+/])(?! )/ : /(?<= )/)) {
    const last = lines.at(-1);
    if (last !== undefined && widthOf((last + word).trimEnd()) <= max) lines[lines.length - 1] = last + word;
    else lines.push(word);
  }
  return lines.map((l) => l.trim());
}

/** 가장 크게 들어가는 글자 크기와, 줄 길이가 고르게 나뉜 줄들 */
export function fit(title: string, width: number, height: number): { size: number; lines: string[] } {
  for (const size of [108, 100, 92, 84, 76, 68, 60, 54, 48, 42]) {
    const max = width / size;
    for (const loose of [false, true]) {
      let lines = fill(title, max, loose);
      if (lines.length * size * 1.12 > height || lines.some((l) => widthOf(l) > max)) continue;
      // 줄 수를 늘리지 않는 가장 좁은 폭 — 마지막 줄에 한 낱말만 남지 않게
      for (let w = max; w > max * 0.4; w -= 0.1) {
        const next = fill(title, w, loose);
        if (next.length > lines.length || next.some((l) => widthOf(l) > w)) break;
        lines = next;
      }
      return { size, lines };
    }
  }
  return { size: 42, lines: [`${[...title].slice(0, 32).join('')}…`] };
}

const EDGE = 1154;
/**
 * 절취선 자리. 제목이 넓게 쓰도록 오른쪽 조각은 좁게 두고, 「1,080명」처럼 긴 말일 때만 왼쪽으로 당긴다
 * (줄을 바꾸거나 글자를 작게 줄이지 않고 한 줄에 크게 넣으려고)
 */
const tearOf = (tag: string): number => Math.max(866, Math.min(930, Math.floor(EDGE - 48 - widthOf(tag) * 62)));
const shape = (t: number): string => `M82 70H${t - 44}A44 44 0 0 0 ${t + 44} 70H1118Q${EDGE} 70 ${EDGE} 106V514Q${EDGE} 550 1118 550H${t + 44}A44 44 0 0 0 ${t - 44} 550H82Q46 550 46 514V106Q46 70 82 70Z`;
const BARS = [0, 9, 19, 32, 40, 53, 60, 76, 86, 93, 108, 115, 125, 139, 150, 160, 168, 179, 194, 201, 216, 224, 232, 248, 259, 269, 276, 291, 302, 309, 324].map((x, i) => `<path d="M${x} 0v136h${[4, 3, 9, 3, 5, 3, 11][i % 7]}V0Z"/>`).join('');
/** 색 바탕 위의 종이 티켓 한 장: 굵은 먹선, 단색 그림자, 뜯는 조각만 바탕과 같은 색 */
export const ticketBack = (color: string, tag: string): string => {
  const t = tearOf(tag);
  const bar = (t + EDGE) / 2 - 76;
  return `<path fill="${color}" d="M0 0h1200v630H0Z"/><path d="${shape(t)}" transform="translate(10 13)" fill="${INK}" stroke="${INK}" stroke-width="7" stroke-linejoin="round"/><path d="${shape(t)}" fill="${PAPER}"/><path d="M${t} 114A44 44 0 0 0 ${t + 44} 70H1118Q${EDGE} 70 ${EDGE} 106V514Q${EDGE} 550 1118 550H${t + 44}A44 44 0 0 0 ${t} 506Z" fill="${color}"/><path d="${shape(t)}" fill="none" stroke="${INK}" stroke-width="7" stroke-linejoin="round"/><path d="M${t} 132V488" stroke="${INK}" stroke-width="5.5" stroke-dasharray="13 15" stroke-linecap="round"/><path d="M${bar} 377h152" stroke="${INK}" stroke-width="4" stroke-linecap="round"/><g fill="${INK}" transform="translate(${bar} 406) scale(.455)">${BARS}</g>`;
};
/** 그림 옆의 반짝임 (가운데 x, y, 크기) */
export const spark = (x: number, y: number, size: number, fill: string): string =>
  `<path transform="translate(${x - size / 2} ${y - size / 2}) scale(${size / 50})" d="M24 3C22 19 17 23 3 26C17 29 22 34 24 49C27 34 31 29 45 26C31 23 27 19 24 3Z" fill="${fill}" stroke="${INK}" stroke-width="3.8" stroke-linejoin="round"/>`;
/** 사이트 아이콘과 같은 표시 (100×100) */
export const MARK = `<rect width="100" height="100" rx="24" fill="${CORAL}"/><path d="M13 26H33L50 50V75H13V60A7 7 0 0 0 13 46Z" fill="${PAPER}"/><path d="M50 50L67 26H87V46A7 7 0 0 0 87 60V75H50Z" fill="${YELLOW}"/>`;

const LEFT = 306;
/** 제목·주최의 크기와 자리 — 로고, 제목, 주최를 한 묶음으로 티켓 가운데에 세운다 */
function place({ title, by, tag }: Card) {
  const width = tearOf(tag) - 34 - LEFT;
  const { size, lines } = fit(title, width, by ? 276 : 330);
  const bySize = by ? Math.min(39, Math.floor(width / widthOf(by))) : 0;
  const titleHeight = lines.length * size * 1.1;
  const top = 310 - (40 + 22 + titleHeight + (by ? 18 + 44 : 0)) / 2;
  return { size, lines, bySize, top, titleTop: top + 62, titleHeight, byTop: top + 62 + titleHeight + 18 };
}

/** 글자 밑에 깔 티켓과 경품 그림. satori 를 거치면 그림을 다시 풀어 읽느라 느려서 SVG 에 바로 끼운다 */
export const cardArt = (card: Card): string =>
  `${ticketBack(card.color, card.tag)}<path d="M80 262l-16-8M76 282l-19 3" fill="none" stroke="${INK}" stroke-width="4.5" stroke-linecap="round"/>${picSvg(card.pic).replace('<svg ', '<svg x="78" y="210" width="200" height="200" ')}${spark(88, 212, 32, YELLOW)}${spark(276, 404, 32, YELLOW)}<g transform="translate(${LEFT + 3} ${place(card).top}) scale(.4)">${MARK}</g>`;

const box = (style: Record<string, unknown>, children?: unknown) => ({ type: 'div', props: { style: { display: 'flex', ...style }, children } });
/** 뜯는 조각의 말 — 길면 글자를 줄여 늘 한 줄로 둔다 */
export const stub = (text: string) => {
  const left = tearOf(text);
  return box({ position: 'absolute', left, top: 180, width: EDGE - left, height: 170, alignItems: 'center', justifyContent: 'center', fontSize: Math.min(82, Math.floor((EDGE - left - 44) / widthOf(text))), fontWeight: 700, letterSpacing: `${GAP}em`, lineHeight: 1, whiteSpace: 'nowrap' }, text);
};

export function cardTree(card: Card) {
  const { size, lines, bySize, top, titleTop, titleHeight, byTop } = place(card);
  const row = { position: 'absolute', left: LEFT, alignItems: 'center', whiteSpace: 'nowrap', letterSpacing: `${GAP}em` };
  return box({ position: 'relative', width: 1200, height: 630, fontFamily: 'Pretendard', color: INK }, [
    box({ ...row, left: LEFT + 52, top, height: 40, color: CORAL, fontSize: 38, fontWeight: 700, letterSpacing: '-0.062em', lineHeight: 1 }, '모두모아'),
    box(
      { ...row, top: titleTop, height: titleHeight, flexDirection: 'column', alignItems: 'flex-start', fontSize: size, fontWeight: 700, lineHeight: 1.1 },
      lines.map((l) => box({}, l.replace(/\u00a0/g, ' '))),
    ),
    card.by ? box({ ...row, left: LEFT + 3, top: byTop, height: 44, fontSize: bySize, fontWeight: 700, lineHeight: 1 }, card.by) : null,
    stub(card.tag),
  ]);
}
