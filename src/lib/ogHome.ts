/**
 * 메인 공유 그림(/og/default.png)의 모양. 사이트 아이콘(public/favicon.svg)·메인 티켓과 같은 색을 쓴다.
 * 메신저가 가운데만 정사각형으로 잘라 보여 줘도 글자가 남게 가운데에 모은다.
 * 숫자·날짜는 넣지 않는다 — 메신저가 그림을 오래 저장해 두어 지난 날짜가 보이게 되기 때문이다.
 */
const CORAL = '#e74724';
const MINT = '#99e5c3';
const INK = '#232320';

const svg = (w: number, h: number, body: string) => `data:image/svg+xml;base64,${Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${body}</svg>`).toString('base64')}`;

/** 메인 화면의 티켓: 위아래 홈 · 점선 · 바코드 */
const ticket = (x: number, y: number, turn: number, fill: string, line: string) => {
  const bars = [0, 9, 15, 26, 32, 43, 53, 59, 70, 78].map((b, i) => `<rect x="${326 + b}" y="150" width="${i % 3 ? 3 : 6}" height="66" fill="${line}"/>`).join('');
  return `<g transform="translate(${x} ${y}) rotate(${turn})"><path d="M28 0H270a22 22 0 0 0 44 0H412a28 28 0 0 1 28 28V232a28 28 0 0 1-28 28H314a22 22 0 0 0-44 0H28a28 28 0 0 1-28-28V28A28 28 0 0 1 28 0Z" fill="${fill}"/><path d="M292 40V222" stroke="${line}" stroke-width="3" stroke-dasharray="3 10" stroke-linecap="round" opacity=".55"/><rect x="34" y="36" width="78" height="34" rx="9" fill="${line}"/><rect x="34" y="104" width="190" height="22" rx="11" fill="${line}" opacity=".85"/><rect x="34" y="144" width="132" height="16" rx="8" fill="${line}" opacity=".4"/>${bars}</g>`;
};

const BACK = svg(1200, 630, `<rect width="1200" height="630" fill="#fffefa"/>${ticket(-206, 92, -14, MINT, INK)}${ticket(-150, 440, 11, '#ffdb70', INK)}${ticket(962, 20, 13, '#ffb9a6', INK)}${ticket(948, 424, -12, CORAL, '#fffefa')}`);

const LOGO = svg(512, 512, `<defs><mask id="m" maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="512"><rect width="512" height="512" fill="#fff"/><circle cx="64" cy="256" r="32"/><circle cx="448" cy="256" r="32"/></mask><clipPath id="r"><rect x="256" width="256" height="512"/></clipPath></defs><rect width="512" height="512" rx="116" fill="${CORAL}"/><g mask="url(#m)" stroke-width="24" stroke-linejoin="round"><path d="M76 144 L164 144 L256 286 L348 144 L436 144 L436 368 L76 368 Z" fill="#fffefa" stroke="#fffefa"/><path clip-path="url(#r)" d="M76 144 L164 144 L256 286 L348 144 L436 144 L436 368 L76 368 Z" fill="#ffdb70" stroke="#ffdb70"/></g>`);

const box = (style: Record<string, unknown>, children?: unknown) => ({ type: 'div', props: { style: { display: 'flex', ...style }, children } });
const img = (src: string, width: number, height: number, style = {}) => ({ type: 'img', props: { src, width, height, style } });

export const homeCard = () =>
  box({ width: '100%', height: '100%', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', fontFamily: 'Pretendard', backgroundImage: `url(${BACK})`, backgroundSize: '1200px 630px' }, [
    box({ alignItems: 'center' }, [
      img(LOGO, 104, 104, { marginRight: 22 }),
      box({ color: CORAL, fontSize: 104, fontWeight: 700, letterSpacing: '-0.07em', lineHeight: 1 }, '모두모아'),
    ]),
    box({ marginTop: 44, color: INK, fontSize: 60, fontWeight: 700, letterSpacing: '-0.035em', lineHeight: 1.2 }, '무료 경품 이벤트'),
    box({ marginTop: 4, color: INK, fontSize: 60, fontWeight: 700, letterSpacing: '-0.035em', lineHeight: 1.2 }, '퀴즈 정답 모음'),
    box({ marginTop: 30, padding: '12px 28px', borderRadius: 999, backgroundColor: MINT, color: INK, fontSize: 30, fontWeight: 700, letterSpacing: '-0.02em' }, '마감일 · 참여 방법 · 정답을 한곳에'),
  ]);
