import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { APIRoute, GetStaticPaths } from 'astro';
import satori from 'satori';
import { Resvg } from '@resvg/resvg-js';
import { dailyPosts, guidePosts, hasOwnOg } from '../../lib/content';
import { DEAL_CARDS, HUB_CARDS, PAGE_CARDS, cardArt, cardTree, dailyCard, guideCard, type Card } from '../../lib/ogCard';
import { homeArt, homeCard } from '../../lib/ogHome';

/**
 * 공유 미리보기(OG) 그림을 빌드 때 PNG 로 만든다 (1200×630, 이벤트 상세는 800×420). 런타임 코드는 없다. 모양과 내용은 lib/ogCard.ts, 메인만 lib/ogHome.ts.
 *   /og/default.png · /og/page/<화면>.png · /og/hub/<slug>.png · /og/deal/<번호>.png (마감되면 closed-<그림>.png)
 *   /og/daily/<글>.png (최근 글만) · /og/guides/<글>.png
 */
export const getStaticPaths: GetStaticPaths = async () => {
  const cards: [string, Card | null][] = [
    ['default', null],
    ...Object.entries(PAGE_CARDS).map(([k, card]): [string, Card] => [`page/${k}`, card]),
    ...Object.entries(HUB_CARDS).map(([k, card]): [string, Card] => [`hub/${k}`, card]),
    ...(await dailyPosts()).filter(hasOwnOg).map((p): [string, Card] => [`daily/${p.id}`, dailyCard(p)]),
    ...(await guidePosts()).map((g): [string, Card] => [`guides/${g.id}`, guideCard(g)]),
    ...DEAL_CARDS.map(([k, card]): [string, Card] => [`deal/${k}`, card]),
  ];
  return cards.map(([slug, card]) => ({ params: { slug }, props: { card } }));
};

// 글꼴은 빌드할 때 한 번만 읽는다 (빌드는 저장소 루트에서 실행된다)
const font = (name: string) => readFileSync(resolve(process.cwd(), 'src/assets/fonts', name));
const FONTS = [
  { name: 'Pretendard', data: font('Pretendard-Bold.otf'), weight: 700 as const, style: 'normal' as const },
  { name: 'Pretendard', data: font('Pretendard-Regular.otf'), weight: 400 as const, style: 'normal' as const },
];

export const GET: APIRoute = async ({ props, params }) => {
  const card = props.card as Card | null;
  // 1,000장이 넘는 상세는 작게 만든다 (빌드 시간). 크기는 BaseLayout 의 og:image:width 와 같아야 한다
  const small = params.slug!.startsWith('deal/');
  const text = await satori((card ? cardTree(card) : homeCard()) as never, { width: 1200, height: 630, fonts: FONTS });
  const svg = text.replace(/^<svg[^>]*>/, (open) => open + (card ? cardArt(card) : homeArt));
  // satori 가 글자를 모두 선으로 바꿔 주므로 컴퓨터의 글꼴은 읽지 않는다 (읽으면 한 장에 0.3초가 더 든다)
  const png = new Resvg(svg, { fitTo: { mode: 'width', value: small ? 800 : 1200 }, font: { loadSystemFonts: false } }).render().asPng();
  return new Response(new Uint8Array(png), { headers: { 'Content-Type': 'image/png' } });
};
