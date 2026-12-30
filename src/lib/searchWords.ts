/**
 * 메인 검색의 찾는 규칙 (pages/index.astro 가 쓴다. 2026-12-30 사용자 결정).
 * 띄어쓰기·기호·대소문자를 가리지 않고, 많이 쓰는 줄임말과 금액 적는 법을 같게 본다.
 */

/** [사람들이 치는 말, 자료에 적힌 말] — 많이 쓰는 것만 둔다 */
const SAME: [string[], string[]][] = [
  [['네이버페이', '네페', 'n페이', 'npay', '네이버패이'], ['네이버페이', 'npay', 'n페이']],
  [['메가커피', '메가mgc커피', '메가엠지씨커피'], ['메가커피', '메가mgc커피']],
  [['스벅'], ['스타벅스']],
  [['배달의민족', '배민'], ['배달의민족', '배민']],
  [['문상'], ['문화상품권']],
  [['올영'], ['올리브영']],
  [['기프트콘', '깊티', '기프티쿠폰'], ['기프티콘']],
  [['비비큐', 'bbq'], ['bbq', '비비큐']],
  [['한전'], ['한국전력']],
  [['파리바게트', '파바'], ['파리바게뜨']],
  [['베스킨라빈스', '배라', '베라'], ['배스킨라빈스']],
  [['지에스25'], ['gs25']],
  [['씨유'], ['cu']],
  [['토지주택공사', 'lh'], ['토지주택공사', 'lh']],
  [['철도공사', '코레일'], ['철도공사', '코레일']],
];
const NAMES = new Set(SAME.flat(2));
/** 다른 말과 같이 치면 빼고 찾는 말 */
const FILLER = new Set(['이벤트', '경품', '응모']);

/** 글자와 숫자만 남긴다. 5,000원·5000원·5천원은 같은 말이 된다. 숫자끼리는 붙지 않게 | 로 가른다 */
export const flat = (v: string): string =>
  v
    .normalize('NFC')
    .toLowerCase()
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
  const out = new Set([w]);
  for (const [says, finds] of SAME) {
    // 「배라」가 「지배라인」에 걸리지 않게 두 글자 줄임말은 말 전체가 같을 때만 본다
    const say = says.find((s) => (s.length > 2 ? w.includes(s) : w === s));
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
const inside = (w: string, h: Hay): boolean => {
  const text = w.length > 2 ? h.tight : h.hay;
  // 숫자로 시작하면 「5만원」이 「15만원」에 걸리지 않게 앞에 숫자가 없는 자리만
  if (!/^\d/.test(w)) return text.includes(w);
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
