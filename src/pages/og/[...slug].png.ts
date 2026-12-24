import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { APIRoute, GetStaticPaths } from 'astro';
import satori from 'satori';
import { Resvg } from '@resvg/resvg-js';
import { BUILD_DATE, formatMonthDay } from '../../lib/events';
import { HUBS, HUB_COUNTS } from '../../lib/hubs';
import { dailyPosts, guidePosts, hasOwnOg, dailyLabel } from '../../lib/content';
import { homeCard } from '../../lib/ogHome';
import { SITE } from '../../lib/site';

/**
 * 공유 미리보기(OG) 이미지를 빌드 때 PNG 로 만든다 (1200×630). 런타임 코드는 없다.
 *   /og/default.png · /og/page/<탭>.png · /og/hub/<slug>.png · /og/deal-type/<유형>.png
 *   /og/daily/<글>.png (최근 글만) · /og/guides/<글>.png
 */
type Card = {
  label: string;
  title: string;
  sub?: string;
  tone?: 'emerald' | 'sky' | 'violet' | 'amber' | 'rose';
  /** 메인 공유 그림 (lib/ogHome.ts) */
  home?: boolean;
};

const TONES: Record<NonNullable<Card['tone']>, [string, string]> = {
  emerald: ['#059669', '#2563eb'],
  sky: ['#0284c7', '#4f46e5'],
  violet: ['#7c3aed', '#2563eb'],
  amber: ['#d97706', '#dc2626'],
  rose: ['#e11d48', '#9333ea'],
};

const DEAL_TYPES: Record<string, Card> = {
  naverpay: { label: '이벤트', title: '네이버페이 포인트 이벤트', sub: '정답·참여 방법·마감일 정리', tone: 'emerald' },
  gifticon: { label: '이벤트', title: '기프티콘 증정 이벤트', sub: '정답·참여 방법·마감일 정리', tone: 'amber' },
  giftcard: { label: '이벤트', title: '상품권 증정 이벤트', sub: '정답·참여 방법·마감일 정리', tone: 'rose' },
  cash: { label: '이벤트', title: '상금·현금 지급 이벤트', sub: '참여 방법·마감일 정리', tone: 'violet' },
  goods: { label: '이벤트', title: '경품 증정 이벤트', sub: '참여 방법·마감일 정리', tone: 'sky' },
  etc: { label: '이벤트', title: '이벤트 참여 방법·마감일', sub: '경품·조건·발표일 정리', tone: 'emerald' },
};

const PAGES: Record<string, Card> = {
  daily: { label: '오늘의 정리', title: '퀴즈 정답 · 오늘 마감 이벤트', sub: '매일 아침 갱신', tone: 'emerald' },
  quiz: { label: '오늘의 퀴즈 정답', title: '토스 · 캐시워크 앱테크 퀴즈 정답', sub: '앱별로 매일 정리', tone: 'sky' },
  guides: { label: '혜택 가이드', title: '지원금 · 환급금 · 웰컴키트', sub: '받는 순서와 공식 창구', tone: 'violet' },
  parking: { label: '금융 비교', title: '파킹통장 금리 비교', sub: '내 금액 기준 실효 금리 순위', tone: 'sky' },
  cards: { label: '금융 비교', title: '신용카드 신규 캐시백 비교', sub: '이용 조건·연회비·마감일', tone: 'rose' },
  calc: { label: '계산기', title: '세후 이자 · 지원금 계산기', sub: '금액만 넣으면 실수령액 계산', tone: 'violet' },
};

export const getStaticPaths: GetStaticPaths = async () => {
  const cards: { slug: string; card: Card }[] = [
    { slug: 'default', card: { label: '', title: '', home: true } },
    ...Object.entries(PAGES).map(([k, card]) => ({ slug: `page/${k}`, card })),
    ...Object.entries(DEAL_TYPES).map(([k, card]) => ({ slug: `deal-type/${k}`, card })),
    ...HUBS.map((h) => ({ slug: `hub/${h.slug}`, card: { label: '모아보기', title: h.heading, sub: `${HUB_COUNTS[h.slug]}건 · ${formatMonthDay(BUILD_DATE)} 기준`, tone: 'emerald' as const } })),
  ];
  for (const p of (await dailyPosts()).filter(hasOwnOg)) {
    cards.push({ slug: `daily/${p.id}`, card: { label: dailyLabel(p), title: p.data.title, sub: p.data.date.replace(/-/g, '.'), tone: p.data.kind === 'quiz-answers' ? 'violet' : 'amber' } });
  }
  for (const g of await guidePosts()) {
    cards.push({ slug: `guides/${g.id}`, card: { label: g.data.category, title: g.data.title, sub: '혜택 가이드', tone: 'violet' } });
  }
  return cards.map(({ slug, card }) => ({ params: { slug }, props: card }));
};

// 글꼴은 빌드할 때 한 번만 읽는다 (빌드는 저장소 루트에서 실행된다)
const font = (name: string) => readFileSync(resolve(process.cwd(), 'src/assets/fonts', name));
const FONTS = [
  { name: 'Pretendard', data: font('Pretendard-Bold.otf'), weight: 700 as const, style: 'normal' as const },
  { name: 'Pretendard', data: font('Pretendard-Regular.otf'), weight: 400 as const, style: 'normal' as const },
];

/** 사이트 아이콘 (scripts/gen-icons.mjs 가 만든 것) */
const ICON = `data:image/png;base64,${readFileSync(resolve(process.cwd(), 'public/icon-192.png')).toString('base64')}`;

const h = (style: Record<string, unknown>, children?: unknown) => ({ type: 'div', props: { style: { display: 'flex', ...style }, children } });

export const GET: APIRoute = async ({ props }) => {
  const { label, title, sub, tone = 'emerald', home } = props as Card;
  const [from, to] = TONES[tone];
  const size = title.length > 34 ? 54 : title.length > 22 ? 64 : 76;

  const tree = home ? homeCard() : h(
    { width: '100%', height: '100%', backgroundImage: `linear-gradient(135deg, ${from}, ${to})`, fontFamily: 'Pretendard' },
    h({ flex: 1, margin: 48, flexDirection: 'column', justifyContent: 'space-between', padding: 52, borderRadius: 36, backgroundColor: '#ffffff' }, [
      h({ flexDirection: 'column' }, [
        h({ alignSelf: 'flex-start', padding: '10px 22px', borderRadius: 999, backgroundColor: '#ecfdf5', color: '#047857', fontSize: 28, fontWeight: 700 }, label),
        h({ marginTop: 28, color: '#0f172a', fontSize: size, fontWeight: 700, lineHeight: 1.22, letterSpacing: '-0.02em' }, title),
        sub ? h({ marginTop: 20, color: '#475569', fontSize: 34, fontWeight: 400 }, sub) : null,
      ]),
      h({ alignItems: 'center', justifyContent: 'space-between' }, [
        h({ alignItems: 'center', color: '#0f172a', fontSize: 36, fontWeight: 700 }, [
          { type: 'img', props: { src: ICON, width: 56, height: 56, style: { marginRight: 16 } } },
          SITE.name,
        ]),
        h({ color: '#94a3b8', fontSize: 26, fontWeight: 400 }, SITE.tagline),
      ]),
    ]),
  );

  const svg = await satori(tree as never, { width: 1200, height: 630, fonts: FONTS });
  const png = new Resvg(svg, { fitTo: { mode: 'width', value: 1200 } }).render().asPng();
  return new Response(new Uint8Array(png), { headers: { 'Content-Type': 'image/png' } });
};
