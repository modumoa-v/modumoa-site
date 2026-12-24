/**
 * 메인 공유 그림(/og/default.png)의 모양. 화면별 카드(lib/ogCard.ts)와 같은 티켓 한 장이다.
 * 메신저가 가운데만 정사각형으로 잘라 보여 줘도 글자가 남게 가운데에 모은다.
 * 숫자·날짜는 넣지 않는다 — 메신저가 그림을 오래 저장해 두어 지난 날짜가 보이게 되기 때문이다.
 */
import { MARK, spark, ticketBack } from './ogCard';

const CORAL = '#e74724';
const INK = '#232320';

/** 선물 상자와 티켓 */
const GIFT = `<g stroke="#232320" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"><g transform="rotate(-7 142 125)"><path d="M139 73C105 73 80 55 85 37 C89 22 109 24 121 36 C134 48 139 73 139 73Z" fill="#ffdb70"/><path d="M139 73C166 73 195 55 191 35 C187 19 168 24 156 36 C146 47 139 73 139 73Z" fill="#ffdb70"/><path d="M110 45Q123 52 131 66 M169 44Q156 55 148 67" fill="none" stroke-width="4"/><rect x="67" y="87" width="148" height="104" rx="10" fill="#fffefa"/><path d="M67 109H215V127H67Z" fill="#ffbc9d" stroke="none"/><path d="M124 85H157V191H124Z" fill="#e74724"/><rect x="57" y="68" width="168" height="42" rx="9" fill="#ffdb70"/><path d="M124 68H157V110H124Z" fill="#e74724"/><rect x="127" y="53" width="25" height="22" rx="8" fill="#e74724"/></g><g transform="rotate(13 213 140)"><path d="M172 109H266Q273 109 273 116V129 A10 10 0 0 0 273 149V163 Q273 170 266 170H172 Q165 170 165 163V149 A10 10 0 0 0 165 129V116 Q165 109 172 109Z" fill="#cdbfff"/><path d="M246 115V164" stroke-width="3.5" stroke-dasharray="5 6"/><path d="M204 122L209 133L221 135 L212 143L214 155L204 149 L193 155L195 143L186 135 L198 133Z" fill="#fffefa" stroke-width="3.8"/></g><path d="M42 103L26 96M45 120L26 124 M227 53L241 40M238 66L257 63" fill="none" stroke-width="4.5"/></g>`;
/** 글자 밑에 깔 티켓과 그림 (pages/og/[...slug].png.ts 가 끼운다) */
export const homeArt = `${ticketBack('#99e5c3')}<svg x="445" y="53" width="310" height="208" viewBox="0 0 310 210">${GIFT}${spark(49, 57, 38, '#fffefa')}${spark(272, 92, 31, '#ffdb70')}</svg><g transform="translate(359 273) scale(1.05)">${MARK}</g>`;

const line = (top: number, style: Record<string, unknown>, text: string) => ({
  type: 'div',
  props: { style: { display: 'flex', position: 'absolute', left: 285, top, width: 630, justifyContent: 'center', fontWeight: 700, whiteSpace: 'nowrap', ...style }, children: text },
});
export const homeCard = () => ({
  type: 'div',
  props: {
    style: { display: 'flex', position: 'relative', width: 1200, height: 630, fontFamily: 'Pretendard', color: INK },
    children: [
      line(269, { left: 347, color: CORAL, fontSize: 113, letterSpacing: '-0.075em', lineHeight: 1 }, '모두모아'),
      line(410, { fontSize: 58, letterSpacing: '-0.05em', lineHeight: 1.18 }, '무료 경품 이벤트'),
      line(478, { fontSize: 58, letterSpacing: '-0.05em', lineHeight: 1.18 }, '퀴즈 정답 모음'),
    ],
  },
});
