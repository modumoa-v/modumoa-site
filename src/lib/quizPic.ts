/**
 * 퀴즈 정답 옆의 그림 — 정답과 문제 이름에 나오는 낱말로 고른다. 그림은 src/assets/prize/*.svg.
 * 날마다 새로 그리지 않아도 되게, 맞는 낱말이 없으면 앱과 순서에 따라 정해 둔 그림을 쓴다.
 * 브라우저에서 새 정답을 합칠 때(scripts/quiz-live.ts)도 쓰므로 그림 파일은 여기서 불러오지 않는다 (pages/quiz-pics.svg.ts).
 * 위에 적은 것부터 본다: 물건 이름이 먼저, 회사 이름이나 퀴즈 종류는 뒤에.
 */
const WORDS: [string, RegExp][] = [
  // 물건
  ['dryer', /드라이(?:어|기)/],
  ['straightener', /고데기|매직기/],
  ['airpump', /에어\s?펌프|공기\s?주입/],
  ['humidifier', /가습기/],
  ['purifier', /공기\s?청정기/],
  ['heater', /온풍기|히터|난로|전기\s?요/],
  ['fan', /선풍기|서큘레이터/],
  ['massager', /마사지|안마/],
  ['powerbank', /보조\s?배터리/],
  ['charger', /충전/],
  ['earbuds', /버즈|에어팟|이어폰/],
  ['headphone', /헤드폰|헤드셋/],
  ['watch', /워치|시계/],
  ['tablet', /태블릿|아이패드/],
  ['laptop', /노트북|맥북/],
  ['robotvac', /로봇\s?청소기/],
  ['vacuum', /청소기/],
  ['airfryer', /에어\s?프라이어/],
  ['ricecooker', /밥솥/],
  ['coffeemachine', /커피\s?머신/],
  ['fridge', /냉장고/],
  ['washer', /세탁기|건조기/],
  ['monitor', /모니터|텔레비전|\bTV\b/],
  ['speaker', /스피커/],
  ['camera', /카메라/],
  ['phone', /갤럭시|아이폰|스마트폰|폴드|플립/],
  ['travel', /캐리어|여행/],
  ['plane', /항공/],
  ['bag', /가방|리코백|숄더백|토트백|파우치/],
  ['wallet', /지갑/],
  ['shoes', /운동화|신발|스니커즈|구두/],
  ['socks', /양말/],
  ['padding', /패딩|점퍼/],
  ['clothes', /티셔츠|니트|의류|자켓/],
  ['blanket', /이불|담요/],
  ['pillow', /베개/],
  ['toothbrush', /칫솔|치약|구강/],
  ['shampoo', /샴푸|바디워시|두피/],
  ['perfume', /방향제|향수|디퓨저/],
  ['maskpack', /마스크\s?팩/],
  ['cosmetics', /앰플|세럼|크림|화장품|스킨|에센스|콜라겐|PDRN/],
  ['tissue', /화장지|휴지|티슈/],
  ['detergent', /세제|세탁/],
  ['pan', /프라이팬|냄비\s?세트/],
  ['tumbler', /텀블러|보온병/],
  ['umbrella', /우산/],
  ['car', /자동차|차량/],
  // 먹을 것
  ['ginseng', /홍삼|인삼|녹용/],
  ['stew', /부대\s?찌개|찌개|전골|밀키트|국밥|탕(?!수육|후루)/],
  ['chicken', /치킨|텐더|닭/],
  ['egg', /계란|달걀/],
  ['jam', /버터|잼/],
  ['honey', /꿀|알룰로스|시럽/],
  ['candy', /구미|젤리|사탕|캔디/],
  ['chocolate', /초콜릿|초코/],
  ['cookie', /쿠키|비스킷/],
  ['snack', /과자|스낵/],
  ['bread', /빵|베이커리|베이글/],
  ['cake', /케이크/],
  ['pizza', /피자/],
  ['burger', /버거/],
  ['ramen', /라면/],
  ['noodle', /국수|우동|파스타/],
  ['dumpling', /만두/],
  ['kimchi', /김치/],
  ['rice', /쌀|햇반|즉석밥/],
  ['meat', /한우|갈비|삼겹|스테이크|고기/],
  ['fish', /생선|연어|참치|굴비|고등어/],
  ['vegetable', /샐러드|채소|야채/],
  ['nuts', /견과|아몬드|호두/],
  ['fruit', /사과|딸기|감귤|귤|과일/],
  ['icecream', /아이스크림|빙수/],
  ['coffee', /커피|아메리카노|라떼|투썸|스타벅스|메가\s?MGC|컴포즈|이디야/i],
  ['milk', /우유|요거트/],
  ['tea', /녹차|홍차|차\s?세트/],
  ['water', /생수|정수기/],
  ['wine', /와인/],
  ['vitamin', /비타민|유산균|락토핏|영양제|오메가|밸런스|헬씨/],
  // 뜻이 있는 정답
  ['clock', /(?:오전|오후)?\s?\d{1,2}시(?:\s|$|~)/],
  ['reserve', /예약/],
  ['kiosk', /오더|키오스크|주문/],
  ['bird', /반려새|앵무|철새|참새|까치/],
  ['pet', /반려|강아지|고양이/],
  ['point', /포인트|적립/],
  ['tree', /나무|트리|숲/],
  ['flower', /꽃/],
  ['tower', /타워|전망대|\d+m$/],
  ['trophy', /랭킹|우승|챔피언/],
  ['tax', /소득공제|세액|연말정산|정산|세금|환급/],
  ['message', /문자|소셜링|메시지|카톡/],
  ['heart', /사랑|친숙|마음|하트/],
  ['frame', /갤러리|미술|전시/],
  ['giftcard', /상품권|기프티콘/],
  ['shop', /음식점|식당|안심업소|가게/],
  ['megaphone', /페스티벌|축제|행사|세일/],
  ['globe', /^(?:호주|일본|미국|중국|영국|프랑스|독일|스페인|이탈리아|캐나다|브라질|대만|쿠바|멕시코)$/],
  // 회사와 퀴즈 종류
  ['shield', /인증서?|본인확인|보안/],
  ['chart', /증권|주식|연금|투자|펀드|ETF|하이닉스|삼성전자/],
  ['gat', /한국사|조선|고려/],
  ['baseball', /야구|구단|랜더스|히어로즈|트레이드|타자|투수|홈런/],
  ['oks', /^[Oo○]$/],
  ['xs', /^[Xx×]$/],
  ['scale', /^\d+(?:\.\d+)?\s?(?:g|kg|톤)$/],
  ['bank', /은행|뱅킹|핀테크|예산|정부/],
  ['ticket', /체험권|관람권|이용권|티켓/],
  ['robot', /AI|로봇/],
  ['tag', /^[\d,.]+\s?(?:%|원|만원|만\s?원)?$|할인|특가|클리어런스/],
  ['pay', /페이|KB Pay/i],
];
const SPARE = ['puzzlecheck', 'bulb', 'luckybox'];
/** 고를 수 있는 그림 이름 전부 */
export const QUIZ_PICS = [...new Set([...WORDS.map(([name]) => name), ...SPARE])];

/** 정답에서 먼저 찾고(문제가 여러 개라 답이 여럿이면 건너뛴다), 없으면 문제 이름에서 찾는다. 둘 다 없으면 줄의 순서(at)대로 정해 둔 그림을 쓴다 */
export function quizPic(title: string, answer: string, at = 0): string {
  const find = (v: string) => WORDS.find(([, re]) => re.test(v))?.[0];
  const one = answer.includes(', ') ? '' : answer.trim();
  // 숫자나 O·X 뿐인 답은 무슨 문제인지가 더 잘 보인다
  const plain = /^(?:[\d,.]+\s?\S{0,3}|[OXox○×])$/.test(one);
  // 「한국사 매일퀴즈」 「쏠야구」 처럼 퀴즈가 정해진 것은 이름을 따른다
  const kind = /한국사/.test(title) ? 'gat' : /야구/.test(title) && !/^[^\d]*(?:호주|일본|미국)$/.test(one) ? 'baseball' : undefined;
  return kind ?? (plain ? (find(title.replace(/퀴즈|쏠페이|SOL페이|KB\s?Pay|스타뱅킹/gi, '')) ?? find(one)) : one ? find(one) : undefined) ?? find(title.replace(/SOL페이|스타뱅킹/g, '')) ?? SPARE[at % SPARE.length];
}
