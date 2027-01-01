/**
 * 메인 검색의 찾는 규칙 (pages/index.astro 가 쓴다. 2026-12-30 사용자 결정).
 * 띄어쓰기·기호·대소문자를 가리지 않고, 많이 쓰는 줄임말과 금액 적는 법을 같게 본다.
 */

/** [사람들이 치는 말, 자료에 적힌 말] — 많이 쓰는 것만 둔다 */
const SAME: [string[], string[]][] = [
  [['네이버페이', '네페', 'n페이', 'npay', '네이버패이'], ['네이버페이', 'npay', 'n페이']],
  [['메가커피', '메가mgc커피', '메가엠지씨커피'], ['메가커피', '메가mgc커피']],
  [['스벅'], ['스타벅스', '스벅']],
  [['이디야커피'], ['이디야']],
  [['할리스커피'], ['할리스']],
  [['컴포즈커피'], ['컴포즈']],
  [['백다방'], ['빽다방']],
  [['배달의민족', '배민'], ['배달의민족', '배민']],
  [['맥날', '맥도널드'], ['맥도날드']],
  [['교촌치킨'], ['교촌']],
  [['굽네치킨'], ['굽네']],
  [['bhc치킨', '비에이치씨'], ['bhc']],
  [['비비큐', 'bbq'], ['bbq', '비비큐']],
  [['던킨도너츠', '던킨도넛'], ['던킨']],
  [['파리바게트', '파바'], ['파리바게뜨']],
  [['뚜레주르'], ['뚜레쥬르']],
  [['베스킨라빈스', '배라', '베라'], ['배스킨라빈스']],
  [['지에스25'], ['gs25']],
  [['씨유', 'cu편의점'], ['cu']],
  [['문상'], ['문화상품권']],
  [['컬쳐랜드', '컬처랜드'], ['컬쳐랜드', '컬처랜드', '문화상품권']],
  [['도서상품권'], ['도서상품권', '도서문화상품권']],
  [['올영'], ['올리브영', '올영']],
  [['기프트콘', '깊티', '기프티쿠폰'], ['기프티콘']],
  [['예스24', 'yes24'], ['예스24', 'yes24']],
  [['cgv', '씨지브이'], ['cgv', '씨지브이']],
  [['카카오페이', '카페이'], ['카카오페이']],
  [['토스페이', 'toss'], ['토스']],
  [['인스타그램', 'instagram'], ['인스타']],
  [['유투브', 'youtube'], ['유튜브']],
  [['skt', 'sk텔레콤'], ['skt', 'sk텔레콤']],
  [['케이티'], ['kt']],
  [['엘지유플러스', 'lgu플러스', '유플러스'], ['유플러스']],
  [['엘지전자'], ['lg전자']],
  [['엘지'], ['lg']],
  [['국민은행'], ['국민은행', 'kb']],
  [['기업은행', 'ibk'], ['기업은행', 'ibk']],
  [['한전'], ['한국전력']],
  [['토지주택공사', 'lh', 'lh공사'], ['토지주택공사', 'lh']],
  [['철도공사', '코레일'], ['철도공사', '코레일']],
  [['행안부'], ['행정안전부']],
  [['복지부'], ['보건복지부']],
  [['질병청'], ['질병관리청']],
  [['식약처'], ['식품의약품안전처', '식약처']],
  [['국토부'], ['국토교통부']],
  [['문체부'], ['문화체육관광부']],
  [['중기부'], ['중소벤처기업부']],
  [['과기부', '과기정통부'], ['과학기술정보통신부']],
  [['서울시'], ['서울시', '서울특별시']],
  ...['부산', '대구', '인천', '광주', '대전', '울산'].map((c): [string[], string[]] => [[`${c}시`], [`${c}시`, `${c}광역시`]]),
];
const NAMES = new Set(SAME.flat(2));
/** 다른 말과 같이 치면 빼고 찾는 말 */
const FILLER = new Set(['이벤트', '경품', '응모']);

/** 글자와 숫자만 남긴다. 5,000원·5000원·5천원은 같은 말이 된다. 숫자끼리는 붙지 않게 | 로 가른다 */
export const flat = (v: string): string =>
  v
    .normalize('NFC')
    .toLowerCase()
    .replace(/u\s*\+/g, '유플러스')
    .replace(/(\d),(?=\d{3}(?!\d))/g, '$1')
    .replace(/(\d)[^\p{L}\p{N}]+(?=\d)/gu, '$1|')
    .replace(/[^\p{L}\p{N}|]/gu, '')
    .replace(/(\d+)만(\d)천원/g, '$1$2천원')
    .replace(/(\d+)0000원/g, '$1만원')
    .replace(/(\d+)000원/g, '$1천원');

export interface Ask {
  /** 낱말마다 받아 줄 말들 */
  words: string[][];
  /** 띄어쓰기를 없애고 통째로 본 말들 */
  whole: string[];
}
const variants = (w: string): string[] => {
  // 「5000」처럼 단위 없이 친 금액은 「5,000원」으로도 찾는다
  if (/^[1-9]\d*000$/.test(w)) return [w, flat(`${w}원`)];
  const out = new Set([w]);
  // 말 전체가 줄임말이면 그 이름으로만 찾는다 (「문상」이 「방문상담」에 걸리지 않게)
  const exact = SAME.find(([says]) => says.includes(w));
  if (exact) return exact[1];
  for (const [says, finds] of SAME) {
    // 두 글자 줄임말은 말 전체가 같을 때만(위) 본다. 「배라」가 「지배라인」에 걸리지 않게
    const say = says.find((s) => (s.length > 2 && w.includes(s)));
    if (say) for (const f of finds) out.add(w.replace(say, f));
  }
  return [...out];
};

/** 친 말 → 찾을 말. 찾을 말이 없으면(빈칸, 치기 시작한 낱자) null */
export function askOf(text: string): Ask | null {
  // 「스타벅ㅅ」처럼 덜 친 낱자는 떼고 본다
  const all = text.normalize('NFC').replace(/([\d만천])\s+(?=[만천원](?!\p{L}))/gu, '$1').split(/\s+/).map((w) => flat(w.replace(/[ㄱ-ㅎㅏ-ㅣ]+$/, ''))).filter((w) => /[^|]/.test(w));
  // 「네이버 페이」 「메가 커피」처럼 띄어 친 이름은 한 낱말로 본다
  for (let i = 0; i + 1 < all.length; i += 1) if (NAMES.has(all[i]! + all[i + 1]!)) all.splice(i, 2, all[i]! + all[i + 1]!);
  const real = all.filter((w) => !FILLER.has(w));
  const words = real.length ? real : all;
  if (!words.length) return null;
  // 「치킨쿠폰」 「스타벅스이벤트」처럼 붙여 친 한 낱말은 뒷말을 갈라서도 찾는다
  const tail = words.length === 1 && !NAMES.has(words[0]!) ? words[0]!.match(/^(.{2,})(쿠폰|상품권|기프티콘|퀴즈|이벤트|경품|응모)$/) : null;
  if (tail) return { words: (FILLER.has(tail[2]!) ? [tail[1]!] : [tail[1]!, tail[2]!]).map(variants), whole: [words[0]!] };
  // 기호로 이은 두 글자 이름(S&B)은 적은 그대로도 본다
  const raw = text.trim().toLowerCase();
  if (words.length === 1 && words[0]!.length <= 2 && raw !== words[0]) return { words: [[...variants(words[0]!), raw]], whole: [] };
  return { words: words.map(variants), whole: words.length > 1 ? variants(flat(words.join(' '))).filter((w) => w.length > 2) : [] };
}

export interface Hay {
  /** 띄어쓰기가 남은 글 (두 글자까지는 여기서 찾는다. 붙인 글에서는 「신한 전자」가 「한전」으로 걸린다) */
  hay: string;
  tight: string;
}
export const hayOf = (parts: string[]): Hay => ({
  hay: parts.join(' ').normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim(),
  tight: parts.map(flat).join('|'),
});
/** 「한줄」로 「한 줄」도 찾는다. 두 글자가 다 홀로 선 낱말일 때만 (「신한 전자」는 「한전」이, 「내 일상」은 「내일」이 아니다) */
const apart = (w: string, text: string): boolean => {
  const alone = (c?: string) => !/[\p{L}\p{N}]/u.test(c || '');
  for (let at = text.indexOf(`${w[0]} ${w[1]}`); at >= 0; at = text.indexOf(`${w[0]} ${w[1]}`, at + 1)) if (alone(text[at - 1]) && alone(text[at + 3])) return true;
  return false;
};
const inside = (w: string, h: Hay): boolean => {
  // 기호가 든 말(S&B)은 기호를 뺀 글에 없으므로 적은 그대로의 글에서 찾는다
  const text = w.length > 2 && !/[^\p{L}\p{N}|]/u.test(w) ? h.tight : h.hay;
  // 숫자로 시작하면 「5만원」이 「15만원」에 걸리지 않게 앞에 숫자가 없는 자리만
  if (!/^\d/.test(w)) return text.includes(w) || (w.length === 2 && apart(w, text));
  for (let at = text.indexOf(w); at >= 0; at = text.indexOf(w, at + 1)) if (!/\d/.test(text[at - 1] || '')) return true;
  return false;
};
export const hits = (ask: Ask, h: Hay): boolean => ask.words.every((w) => w.some((v) => inside(v, h))) || ask.whole.some((v) => inside(v, h));

// ── 한/영을 바꾸지 않고 친 말 (spdlqjvpdl → 네이버페이) ──
const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const JUNG = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ';
const JONG = ['', ...'ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ'];
const KEYS = Object.fromEntries([...'rRseEfaqQtTdwWczxvgkoiOjpuPhynbml'].map((k, i) => [k, 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎㅏㅐㅑㅒㅓㅔㅕㅖㅗㅛㅜㅠㅡㅣ'[i]!]));
const PAIR: Record<string, string> = { ㅗㅏ: 'ㅘ', ㅗㅐ: 'ㅙ', ㅗㅣ: 'ㅚ', ㅜㅓ: 'ㅝ', ㅜㅔ: 'ㅞ', ㅜㅣ: 'ㅟ', ㅡㅣ: 'ㅢ', ㄱㅅ: 'ㄳ', ㄴㅈ: 'ㄵ', ㄴㅎ: 'ㄶ', ㄹㄱ: 'ㄺ', ㄹㅁ: 'ㄻ', ㄹㅂ: 'ㄼ', ㄹㅅ: 'ㄽ', ㄹㅌ: 'ㄾ', ㄹㅍ: 'ㄿ', ㄹㅎ: 'ㅀ', ㅂㅅ: 'ㅄ' };
/** 온전한 한글이 되지 않으면(BBQ, CGV) 빈 글 */
export function fromKeys(text: string): string {
  if (!/^[a-z\s]{4,40}$/i.test(text.trim())) return '';
  const words = text.trim().split(/\s+/).map((w) => {
    const s = [...w].map((k) => KEYS[k] ?? KEYS[k.toLowerCase()] ?? '');
    let out = '';
    for (let i = 0; i < s.length; ) {
      const c = CHO.indexOf(s[i]!);
      if (c < 0 || !s[i]) return '';
      let v = s[++i] ?? '';
      if (!v || !JUNG.includes(v)) return '';
      i += 1;
      if (PAIR[v + (s[i] ?? '')] && JUNG.includes(s[i]!)) v = PAIR[v + s[i++]]!;
      let t = '';
      const vowel = (n: number) => Boolean(s[n]) && JUNG.includes(s[n]!);
      if (s[i] && !vowel(i) && !vowel(i + 1) && JONG.includes(s[i]!)) {
        t = s[i++]!;
        const two = PAIR[t + (s[i] ?? '')];
        if (two && !vowel(i) && !vowel(i + 1)) (t = two), (i += 1);
      }
      out += String.fromCharCode(0xac00 + (c * 21 + JUNG.indexOf(v)) * 28 + JONG.indexOf(t));
    }
    return out;
  });
  return words.every(Boolean) ? words.join(' ') : '';
}

/** 한 글자만 다른 말 (넣기·빼기·바꾸기) */
const near = (a: string, b: string): boolean => {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i += 1;
  let x = a.length - 1;
  let y = b.length - 1;
  while (x >= i && y >= i && a[x] === b[y]) (x -= 1), (y -= 1);
  return x - i < 1 && y - i < 1;
};
/** 하나도 없을 때 물어볼 말. 자료에 두 번 넘게 나온 네 글자 이상의 말 가운데 한 글자만 다른 것 */
export function meantOf(text: string, hays: string[]): string {
  const word = flat(text);
  if (word.length < 4 || word.length > 12 || /\d/.test(word) || /\s/.test(text.trim())) return '';
  const seen = new Map<string, number>();
  for (const h of hays) for (const w of new Set(h.split(/[^\p{L}\p{N}]+/u))) if (w.length > 2 && near(word, w)) seen.set(w, (seen.get(w) ?? 0) + 1);
  const [best] = [...seen].filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1]);
  return best ? best[0] : '';
}
