/**
 * 폰 카드의 경품 그림 — 경품 문구에서 가장 먼저 나오는 낱말로 고른다. 그림은 src/assets/prize/*.svg.
 * 같은 자리에서 여러 낱말이 맞으면 위에 적은 것을 쓴다 (「커피머신」은 커피가 아니라 커피머신).
 */
const WORDS: [string, RegExp][] = [
  ['coffeemachine', /커피\s?머신|에스프레소\s?머신/],
  ['icecoffee', /아이스\s?(아메리카노|라떼|커피)|아아/],
  ['icecream', /배스킨|베스킨|아이스크림|빙수|설빙|파인트/],
  ['cake', /(투썸\S*\s(\S+\s)?)?(스초생|떠먹는|케이크|케익|스트로베리\s?초콜릿)|롤케이크|카페모카롤|티라미수|슈톨렌/],
  ['coffee', /커피|아메리카노|라떼|스타벅스|스벅|투썸|메가\s?MGC|컴포즈|빽다방|이디야|할리스|카페/],
  ['juice', /주스|스무디|에이드/],
  ['tea', /공차|홍차|녹차|밀크티|차\s?세트/],
  ['drink', /음료|콜라|탄산/],
  ['point', /포인트|마일리지/],
  ['pay', /네이버\s?페이|N\s?페이|NPay|카카오\s?페이|토스(?!트)|페이/i],
  ['gold', /골드\s?바|순금|금\s?\d|황금열쇠/],
  ['cash', /현금|상금|사례비|\d\s?만\s?원$/],
  ['chicken', /치킨|BBQ|BHC|교촌|굽네|뿌링클|맘스터치|푸라닭|노랑통닭/i],
  ['burger', /버거|맥도날드|롯데리아|와퍼/],
  ['pizza', /피자|도미노/],
  ['donut', /도넛|도너츠|던킨|크리스피/],
  ['sandwich', /토스트|샌드위치|서브웨이|에그드랍/],
  ['bread', /파리바게|뚜레쥬르|베이커리|베이글|빵|성심당/],
  ['chocolate', /초콜릿|초콜렛|페레로/],
  ['snack', /과자|간식|스낵|팝콘/],
  ['meat', /한우|갈비|삼겹|아웃백|스테이크|고기/],
  ['ramen', /라면|컵라면/],
  ['rice', /쌀|햇반|도시락/],
  ['fruit', /과일|사과|딸기|감귤|귤|한라봉/],
  ['cosmetics', /올리브영|달바|화장품|크림|세럼|에센스|선크림|스킨케어/],
  ['perfume', /퍼퓸|향수|디퓨저|캔들/],
  ['lipstick', /립밤|립스틱|틴트/],
  ['convenience', /CU|GS\s?25|세븐일레븐|이마트24|편의점/],
  ['department', /신세계(?!\s*(?:커피|기프티콘))|현대백화점|롯데백화점|백화점/],
  ['delivery', /배달의?\s?민족|배민|요기요|쿠팡이츠|배달/],
  ['movie', /CGV|롯데시네마|메가박스|영화|시사회|예매권/],
  ['ticket', /초대권|입장권|이용권|관람권|티켓|공연|뮤지컬/],
  ['hotel', /숙박권|호텔|리조트|객실/],
  ['plane', /항공권|여행/],
  ['book', /도서|책|교보문고|문화상품권/],
  ['calendar', /달력|캘린더|다이어리/],
  ['watch', /워치/],
  ['earbuds', /에어팟|버즈|이어폰/],
  ['headphone', /헤드폰|헤드셋/],
  ['tablet', /아이패드|태블릿|갤럭시\s*탭/],
  ['laptop', /맥북|노트북/],
  ['phone', /아이폰|iPhone|갤럭시(?!\s*(?:워치|버즈|탭|북))|스마트폰/],
  ['keyboard', /키보드/],
  ['monitor', /모니터|TV|스탠바이미/],
  ['speaker', /스피커|JBL/],
  ['handheld', /닌텐도|스위치|PS5|플레이스테이션/],
  ['powerbank', /보조배터리|충전기/],
  ['camera', /카메라/],
  ['vacuum', /청소기|다이슨/],
  ['tumbler', /텀블러|보온병/],
  ['mug', /머그|컵/],
  ['umbrella', /우산/],
  ['blanket', /담요|이불/],
  ['doll', /인형/],
  ['keyring', /키링/],
  ['figure', /피규어/],
  ['photocard', /포토\s?카드|포카/],
  ['autograph', /사인|싸인/],
  ['sticker', /스티커|이모티콘/],
  ['bag', /가방|에코백|파우치/],
  ['clothes', /티셔츠|후드|의류|자켓|카디건/],
  ['socks', /양말/],
  ['toothbrush', /치약|칫솔/],
  ['shampoo', /샴푸|바디워시|샤워젤/],
  ['tissue', /휴지|티슈|물티슈/],
  ['vitamin', /비타민|영양제|유산균|효소|홍삼|건강식품/],
  ['pet', /사료|반려|강아지|고양이|펫/],
  ['samplekit', /키트|체험분|샘플|본품/],
  ['coupon', /기프티콘|모바일\s?쿠폰|쿠폰|교환권|기프트콘/],
  ['giftcard', /상품권|온누리|금액권|기프트\s?카드|다이소/],
  ['giftset', /선물|세트|박스|BOX|굿즈|꾸러미|경품/i],
];
export type PicName = string;

/** 카드에 크게 적히는 첫 경품으로 고른다 — 뒤에 딸린 경품의 그림이 나오지 않게 */
export function picOf(reward: string): PicName {
  const shown = phoneName(reward);
  let best = 'giftset';
  let at = Infinity;
  for (const [name, re] of WORDS) {
    const i = shown.search(re);
    if (i >= 0 && i < at) [best, at] = [name, i];
  }
  return best;
}

const FILES = import.meta.glob<string>('../assets/prize/*.svg', { query: '?raw', import: 'default', eager: true });
/** 한 화면에서 쓰는 그림만 모아 <symbol> 로 만든다. 카드는 <use href="#g-이름"> 으로 부른다 */
export function picSprite(names: Iterable<PicName>, ink = false): string {
  return [...new Set(names)]
    .map((n) => {
      const svg = FILES[`../assets/prize/${n}.svg`]?.trim();
      if (!svg) throw new Error(`경품 그림이 없습니다: ${n}`);
      const [, attrs, body] = svg.match(/^<svg([^>]*)>([\s\S]*)<\/svg>$/)!;
      const symbol = `<symbol id="${ink ? 'k' : 'g'}-${n}"${attrs.replace(/\s(xmlns|width|height|class|role|aria-[a-z]+)="[^"]*"/g, '')}>${body}</symbol>`;
      // 도장으로 찍힌 그림(#k-이름): 선과 붉은 면은 잉크 색, 나머지 면은 도장 바탕색(--pad)
      return ink ? symbol.replace(/"#(?:232320|e74724)"/g, '"currentColor"').replace(/fill="#[0-9a-f]{6}"/g, 'fill="var(--pad)"') : symbol;
    })
    .join('');
}

/** 폰 카드에 쓰는 짧은 주최 이름 — 괄호와 「·」 뒤를 뗀다 (「농림축산식품부·농림수산식품교육문화정보원」 → 「농림축산식품부」) */
export function phoneOrg(org: string): string {
  if (org.length <= 12) return org;
  const flat = org.replace(/\s*\([^)]*\)/g, '').trim();
  const cut = flat.length > 12 ? flat.split(/[·,/]/)[0].trim() : flat;
  return cut.length >= 2 ? cut : org;
}

/** 화면에 적을 때만 쓴다 — 줄이 가운뎃점 앞에서 끊겨 「·숙박권」으로 시작하지 않게 한다 (폭이 없는 글자) */
export const keepDot = (s: string): string => s.replace(/(\S)·/g, '$1\u2060·');
/** 경품 앞에 붙은 「참여자 중 추첨을 통해 총 100명에게」「1등 :」 — 경품 이름이 아니다 */
const LEAD = /^(?:[^,(]{0,14}(?:참여자|참가자|응모자)\s*중,?\s*)?(?:추첨(?:을 통해|하여)\s*)?(?:(?:총\s*)?\d[\d,]*\s*명(?:에게|께)\s*)?(?:\d등\s*[,:]\s*)?/;
/** 「신세계·이마트 상품권」처럼 파는 곳 이름만 앞에 있으면 거기서 끊지 않는다 */
const SHOP_ONLY = /^(?:신세계|신세계백화점|편의점|스타벅스)$/;
/** 폰 카드에 쓰는 짧은 경품 이름. 뒤에 다른 경품이 정말 더 있을 때만 첫 경품 뒤에 「등」을 붙인다 */
export function phoneName(name: string): string {
  const flat = name.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim().replace(LEAD, '');
  if (flat.length <= 16) return flat || name;
  // 책 제목 「『구백 살 사미, 오늘부터 중2』」 안에서는 끊지 않는다
  const ends = [...flat.matchAll(/\s?[+,/·](?!\d)|\s\d[\d,]*\s?명|\s외\s/g)].map((m) => m.index).filter((n) => n > 1 && !/[『「〈][^』」〉]*$/.test(flat.slice(0, n)));
  const cut = SHOP_ONLY.test(flat.slice(0, ends[0])) ? ends[1] : ends[0];
  if (!cut) return flat;
  const first = flat.slice(0, cut).replace(/\s*×$|\s+x$/, '').trim();
  const more = /[가-힣A-Za-z\d]/.test(flat.slice(cut).replace(/\d[\d,]*\s?분께[^·,+]*|\d[\d,]*\s?명씩?|총|추첨|증정|선착순|수량 미기재/g, ''));
  return more ? `${first} 등` : first;
}
/**
 * PC 한 줄에 다 못 적을 때의 경품 이름 — 첫 경품 뒤에 「외 2종」. 몇 가지인지 셀 수 없으면 「등」, 하나뿐이면 괄호만 뗀다.
 * 「, 」「 · 」처럼 띄어 쓴 구분이 있으면 그것만 센다 (「뿌링클+콜라 (5명), 커피 (30명)」 → 「뿌링클+콜라 외 1종」)
 */
export function wideName(name: string): string {
  const flat = name.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim().replace(LEAD, '').replace(/^\d등\s+/, '').replace(/\s(?:각\s)?\d[\d,]*\s?명씩?(?=\s*(?:[·,+/]|$))/g, '');
  if (/→|: /.test(flat)) return flat;
  const major = /\s*,\s+(?=\S)|\s+[·/+]\s+/;
  const parts = (major.test(flat) ? flat.split(major) : flat.split(/\s?[+,/·](?!\d)\s?/)).map((s) => s.trim()).filter((s) => /[가-힣A-Za-z]/.test(s) && !/^(?:총|추첨|증정|선착순)/.test(s));
  if (SHOP_ONLY.test(parts[0] ?? '') && parts.length > 1) parts.splice(0, 2, `${parts[0]}·${parts[1]}`);
  const first = (parts[0] ?? flat).replace(/\s*[×x]$/, '');
  if (parts.length < 2) return first;
  return flat.includes('…') || / 등$/.test(flat) ? `${first} 등` : `${first} 외 ${parts.length - 1}종`;
}
/** 18px 굵은 글씨의 폭 어림 (실제 폭에 맞춰 둔 값) */
export const widthOf = (s: string): number => [...s].reduce((w, c) => w + (/[가-힣]/.test(c) ? 14.6 : /\d/.test(c) ? 10.5 : /[a-z]/.test(c) ? 8.4 : /\s/.test(c) ? 3.5 : /[A-Z&+×%]/.test(c) ? 10.9 : 5.3), 0);
/**
 * 두 줄까지 적을 수 있는 자리의 경품 이름 — 다 들어가면 줄이지 않고, 넘칠 때만 첫 경품 뒤에 「등」을 붙인다.
 * room 은 18px 글씨로 잰 폭이고, 336 이면 360px 폰의 카드에서 두 줄에 들어간다. 자료에서 이미 잘린 문구(…)는 전부가 아니므로 줄인다.
 */
export function fitName(name: string, room = 336): string {
  const full = name.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim().replace(LEAD, '').replace(/\s\d[\d,]*\s?명씩?(?=\s*(?:[·,+/]|$))/g, '').replace(/\s+(?=[·,])/g, '').replace(/·\s+/g, '·');
  return full && !full.includes('…') && !/ 등$|\s[×x]$/.test(full) && widthOf(full) <= room ? full : phoneName(name);
}
