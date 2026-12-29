/** 완료 도장 — 폰 「오늘의 정리」(DayStamps.astro)와 PC 정리 글(ArticleBody.astro)이 같이 쓴다. 색은 쓰는 곳의 color 와 --pad */
const point = (r: number, deg: number) => `${(50 + r * Math.sin((deg * Math.PI) / 180)).toFixed(1)} ${(50 - r * Math.cos((deg * Math.PI) / 180)).toFixed(1)}`;
/** 테두리 다섯 가지 (100×100) */
const SHAPES = {
  ticket: 'M13 20h74q4 0 4 4v15a11 11 0 0 0 0 22v15q0 4-4 4H13q-4 0-4-4V61a11 11 0 0 0 0-22V24q0-4 4-4z',
  round: 'M50 9a41 41 0 0 1 0 82 41 41 0 0 1 0-82z',
  hexa: `M${[0, 60, 120, 180, 240, 300].map((d) => point(44, d)).join('L')}z`,
  wavy: `M${point(38, 0)}${Array.from({ length: 12 }, (_, i) => `Q${point(49, i * 30 + 15)} ${point(38, i * 30 + 30)}`).join('')}z`,
  square: 'M25 13h50q12 0 12 12v50q0 12-12 12H25q-12 0-12-12V25q0-12 12-12z',
};
/** 자리마다 찍히는 테두리 */
export const STAMPS: (keyof typeof SHAPES)[] = ['ticket', 'round', 'hexa', 'wavy', 'square', 'round', 'hexa', 'ticket', 'wavy', 'round', 'ticket', 'square'];
/** 잉크가 덜 묻은 자국 */
const worn = Array.from({ length: 30 }, (_, i) => `M${8 + ((i * 37) % 85)} ${8 + ((i * 23) % 84)}l${1 + (i % 3)} ${i % 2 ? 0.8 : -0.6}`).join('');
export const STAMP_SPRITE =
  Object.entries(SHAPES)
    .map(([id, d]) => `<symbol id="st-${id}" viewBox="0 0 100 100"><path d="${d}" fill="var(--pad)" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/><path d="${d}" transform="translate(8 8) scale(.84)" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></symbol>`)
    .join('') + `<symbol id="st-worn" viewBox="0 0 100 100"><path d="${worn}" fill="none" stroke="#fffefb" stroke-width="1.3" stroke-linecap="round"/></symbol>`;
