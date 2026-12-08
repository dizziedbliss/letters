/**
 * The realm's own symbols, drawn on a 64 × 64 grid: flat fills, an ink outline, lilac, pink and cyan,
 * and a cat in nearly all of them. Each is plain path data, so the same art is drawn by React as an
 * <svg> (HUD) and by Path2D on a canvas (tile faces). No emoji anywhere in the game.
 */

export interface Layer {
  /** SVG path data. */
  d: string;
  fill?: string;
  stroke?: string;
  /** Stroke width in grid units. */
  w?: number;
  /** Place the layer: [x, y, scale]. */
  m?: readonly [number, number, number];
}
export type Art = readonly Layer[];

export const INK = '#110e2a';
const PAPER = '#f2eeff';
const LILAC = '#c8a8ff';
const PINK = '#ff7ad9';
const CYAN = '#7fe3ff';
const GOLD = '#ffd36a';
const STONE = '#b9b2dc';
const NIGHT = '#2a2550';

const line = (d: string, w = 2.4): Layer => ({ d, stroke: INK, w });
const shape = (d: string, fill: string, w = 2.4): Layer => ({ d, fill, stroke: INK, w });
const flat = (d: string, fill: string): Layer => ({ d, fill });
const dot = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
const place = (art: Art, x: number, y: number, s: number): Art => art.map((l) => ({ ...l, m: [x, y, s] }));
/** Wider strokes for art drawn small, so the ink line survives the scale. */
const bold = (art: Art, k: number): Art => art.map((l) => (l.stroke ? { ...l, w: (l.w ?? 2.4) * k } : l));

// ---- the cat face every sticker and several tiles are built from ----

const HEAD = 'M11 30L12 9Q12 7 14 8L26 17Q32 15.5 38 17L50 8Q52 7 52 9L53 30Q54 52 32 53Q10 52 11 30Z';
const WHISKERS = 'M5 36L17 38M5 43L17 41M59 36L47 38M59 43L47 41';
const NOSE = 'M29.5 38L34.5 38L32 41.5Z';
const SMILE = 'M32 41.5Q32 45 28 45.5M32 41.5Q32 45 36 45.5';

function cat(fur: string, eyes: Art, mouth: Art, extra: Art = []): Art {
  return [
    shape(HEAD, fur),
    flat('M15.5 13L23 18.5L15.5 24.5Z', PINK),
    flat('M48.5 13L41 18.5L48.5 24.5Z', PINK),
    line(WHISKERS, 1.5),
    ...eyes,
    shape(NOSE, PINK, 1.5),
    ...mouth,
    ...extra,
  ];
}

const blush: Art = [flat(dot(17, 40, 3.2), PINK), flat(dot(47, 40, 3.2), PINK)];
const heart = (x: number, y: number) =>
  `M${x} ${y + 6}L${x - 5.5} ${y + 0.5}Q${x - 7} ${y - 3} ${x - 4} ${y - 4}Q${x - 1} ${y - 4.5} ${x} ${y - 1.5}Q${x + 1} ${y - 4.5} ${x + 4} ${y - 4}Q${x + 7} ${y - 3} ${x + 5.5} ${y + 0.5}Z`;

export const CATS = {
  'cat-happy': cat(PAPER, [line('M18 31Q22 26 26 31M38 31Q42 26 46 31', 2.8)], [line(SMILE, 2)], blush),
  'cat-laugh': cat(
    LILAC,
    [line('M18 27L26 31L18 35M46 27L38 31L46 35', 2.8)],
    [shape('M24 41Q32 56 40 41Z', '#7a1f4f', 2.2), flat('M28 49Q32 53 36 49Q32 46 28 49Z', PINK)],
    [flat('M12 36Q8 42 12 44Q16 42 12 36Z', CYAN), flat('M52 36Q48 42 52 44Q56 42 52 36Z', CYAN)],
  ),
  'cat-shock': cat(
    CYAN,
    [shape(dot(22, 31, 5.6), PAPER, 2), flat(dot(22, 31, 2.2), INK), shape(dot(42, 31, 5.6), PAPER, 2), flat(dot(42, 31, 2.2), INK)],
    [shape('M32 43Q27 43 27 48Q27 53 32 53Q37 53 37 48Q37 43 32 43Z', '#7a1f4f', 2)],
  ),
  'cat-love': cat(PAPER, [flat(heart(22, 29), PINK), line(heart(22, 29), 1.6), flat(heart(42, 29), PINK), line(heart(42, 29), 1.6)], [line(SMILE, 2)], blush),
  'cat-smug': cat(
    PAPER,
    [line('M17 29L27 29M37 29L47 29', 2.6), flat('M18 29.5Q22 35.5 26 29.5Z', INK), flat('M38 29.5Q42 35.5 46 29.5Z', INK)],
    [line('M27 46Q33 48 38 42', 2)],
  ),
  'cat-cry': cat(
    CYAN,
    [line('M18 30Q22 34 26 30M38 30Q42 34 46 30', 2.6)],
    [line('M27 47Q32 42 37 47', 2)],
    [flat('M19 33Q16 44 19 50Q23 44 22 33Z', '#4fb8ff'), flat('M45 33Q42 44 45 50Q49 44 47 33Z', '#4fb8ff')],
  ),
  'cat-angry': cat(
    PINK,
    [line('M15 24L27 30M49 24L37 30', 3), flat(dot(22, 33.5, 2.6), INK), flat(dot(42, 33.5, 2.6), INK)],
    [line('M27 47Q32 42 37 47', 2)],
  ),
  'cat-sleepy': cat(
    CYAN,
    [line('M18 31Q22 34.5 26 31M38 31Q42 34.5 46 31', 2.6)],
    [shape(dot(32, 46, 2), '#7a1f4f', 1.6)],
    [line('M46 8L54 8L46 17L54 17', 2.4)],
  ),
} satisfies Record<string, Art>;

const D6: Art = [
  shape('M10 18Q10 12 16 12H48Q54 12 54 18V50Q54 56 48 56H16Q10 56 10 50Z', PAPER),
  shape('M10 18L12 3Q13 1 15 2L26 12', LILAC),
  shape('M54 18L52 3Q51 1 49 2L38 12', LILAC),
  flat(dot(22, 24, 4), INK), flat(dot(42, 24, 4), INK), flat(dot(32, 34, 4), PINK),
  flat(dot(22, 44, 4), INK), flat(dot(42, 44, 4), INK),
];

const PAW: Art = [
  shape('M32 30Q42 30 44 40Q47 51 38 53Q32 51 26 53Q17 51 20 40Q22 30 32 30Z', PINK),
  shape('M12 30Q6 29 6 24Q6 17 12 18Q17 20 17 26Q17 30 12 30Z', PINK),
  shape('M25 20Q19 19 19 13Q19 7 25 8Q30 10 30 16Q30 20 25 20Z', PINK),
  shape('M39 20Q33 19 34 13Q34 7 39 8Q45 9 45 15Q45 20 39 20Z', PINK),
  shape('M52 30Q58 29 58 24Q58 17 52 18Q47 20 47 26Q47 30 52 30Z', PINK),
];

export const STICKERS: Record<string, Art> = { ...CATS, 'cat-dice': D6, 'cat-paw': PAW };
export type StickerId = keyof typeof STICKERS;
/** Every sticker, in the order the full grid shows them. */
export const STICKER_IDS = Object.keys(STICKERS);
/** The six in the quick tray. */
export const QUICK_STICKERS = ['cat-laugh', 'cat-love', 'cat-shock', 'cat-smug', 'cat-cry', 'cat-dice'];

// ---- the board's symbols ----

const curled: Art = [
  line('M8 8H56', 2.6),
  line('M16 8V16M48 8V16', 1.8),
  shape('M12 20Q12 16 16 16H48Q52 16 52 20V52Q52 56 48 56H16Q12 56 12 52Z', LILAC),
  // a cat curled up on the sign, tail over its nose
  shape('M17 48Q15 35 32 34Q49 35 47 48Q41 52 32 52Q23 52 17 48Z', PAPER),
  shape('M19 38Q17 28 24 27Q31 28 29 37Z', PAPER),
  shape('M20 29L19 21L25 26M28 29L29 21L24 26', PAPER, 1.8),
  line('M21.5 34Q23.5 36 25.5 34', 1.6),
  line('M45 47Q50 53 38 52Q30 51 33 46', 2.6),
];

const waystone: Art = [
  flat('M8 58Q32 53 56 58Z', '#6f6ab3'),
  shape('M17 56L15 31Q15 25 19 21L21 8L30 18H34L43 8L45 21Q49 25 49 31L47 56Z', STONE),
  line('M32 27L39 36L32 45L25 36Z', 3),
  { d: 'M32 27L39 36L32 45L25 36Z', stroke: CYAN, w: 1.2 },
  line('M10 58H54', 2.4),
];

const guild: Art = [
  flat('M27 8H37V10H35V22Q50 30 50 42Q50 56 32 56Q14 56 14 42Q14 30 29 22V10H27Z', '#dff6ff'),
  flat('M15 40Q32 33 49 40Q51 56 32 56Q13 56 15 40Z', PINK),
  shape('M27 8H37V10H35V22Q50 30 50 42Q50 56 32 56Q14 56 14 42Q14 30 29 22V10H27Z', 'none'),
  shape('M19 30L15 21L26 26Z', LILAC, 1.8),
  shape('M45 30L49 21L38 26Z', LILAC, 1.8),
  flat(dot(26, 45, 2.2), INK), flat(dot(38, 45, 2.2), INK),
  line('M29 49Q32 52 35 49', 1.6),
  shape('M28 5H36V9H28Z', '#e6c48a', 2),
];

const sparkle = (x: number, y: number, r: number, fill: string): Layer =>
  shape(`M${x} ${y - r}Q${x + 1} ${y - 1} ${x + r} ${y}Q${x + 1} ${y + 1} ${x} ${y + r}Q${x - 1} ${y + 1} ${x - r} ${y}Q${x - 1} ${y - 1} ${x} ${y - r}Z`, fill, 1.6);

const fate: Art = [
  shape('M18 26L16 11L28 19Q32 18 36 19L48 11L46 26Z', LILAC),
  shape(dot(32, 38, 17), '#ddc8ff'),
  line('M24 38Q27 34 30 38M34 38Q37 34 40 38', 2),
  shape('M30 44H34L32 47Z', PINK, 1.2),
  line('M32 47Q32 50 29 50.5M32 47Q32 50 35 50.5', 1.6),
  sparkle(9, 14, 6, PINK),
  sparkle(55, 22, 5, CYAN),
  sparkle(52, 52, 4, PINK),
];

const bounty: Art = [
  shape('M16 14H48V50Q48 54 44 54H20Q16 54 16 50Z', '#f6edcf'),
  shape('M10 12Q10 8 14 8H50Q54 8 54 12Q54 16 50 16H14Q10 16 10 12Z', '#e6d3a0'),
  shape('M10 52Q10 48 14 48H50Q54 48 54 52Q54 56 50 56H14Q10 56 10 52Z', '#e6d3a0'),
  line('M21 25H43M21 31H43M21 37H33', 1.8),
  shape(dot(44, 43, 8), PINK, 2),
  flat(dot(44, 45, 3), PAPER),
  flat(dot(39.5, 41, 1.3), PAPER), flat(dot(42, 38.5, 1.3), PAPER), flat(dot(46, 38.5, 1.3), PAPER), flat(dot(48.5, 41, 1.3), PAPER),
];

const tax: Art = [
  ...place(cat(PAPER, [line('M18 31Q22 34.5 26 31M38 31Q42 34.5 46 31', 2.6)], [line(SMILE, 2)]), 5, 14, 0.82),
  shape('M17 20L19 6L26 13L32 3L38 13L45 6L47 20Z', GOLD),
  flat(dot(32, 14, 2), PINK),
];

const dungeon: Art = [
  shape('M10 58V28Q10 6 32 6Q54 6 54 28V58Z', '#4a4488'),
  ...place(cat(PAPER, [shape(dot(22, 31, 4.2), CYAN, 1.8), flat(dot(22, 31, 1.6), INK), shape(dot(42, 31, 4.2), CYAN, 1.8), flat(dot(42, 31, 1.6), INK)], [line(SMILE, 2)]), 9.5, 14, 0.7),
  line('M21 7V58M32 6V58M43 7V58', 5.2),
  { d: 'M21 7V58M32 6V58M43 7V58', stroke: STONE, w: 2.6 },
  line('M10 58H54', 2.6),
];

const rest: Art = [
  shape('M10 56L30 48M10 48L30 56', '#8a6a9a', 2.6),
  shape('M12 50Q6 40 14 28Q14 36 18 34Q18 24 24 17Q32 30 28 48Z', GOLD),
  flat('M17 50Q14 43 19 37Q21 42 24 42Q24 47 22 50Z', PINK),
  shape('M32 56Q30 42 44 40Q58 40 58 50Q58 56 52 56Z', PAPER),
  shape('M32 52Q29 46 34 43Q40 43 40 50Z', PAPER, 2),
  shape('M33 45L33 39L38 43', PAPER, 1.6),
  line('M34 49Q36 51 38 49', 1.5),
  line('M44 10L52 10L44 19L52 19', 2.2),
];

const seized: Art = [
  ...place(cat(PAPER, [flat(dot(22, 31, 2.6), INK), flat(dot(42, 31, 2.6), INK)], [line(SMILE, 2)]), -3, 12, 0.8),
  shape('M13 31Q13 13 22.5 13Q32 13 32 31Z', STONE),
  shape('M11 31H34V35H11Z', '#8c86b8', 2),
  line('M22.5 14V30', 1.8),
  line('M48 35Q52 28 56 35', 2),
  shape('M46 35H58V53H46Z', GOLD, 2),
  flat('M49 39H55V49H49Z', PINK),
];

export const TILE_ART: Record<string, Art> = { start: curled, waystone, guild, fate, bounty, tax, dungeon, rest, seized };

// ---- small marks ----

const KEEP_BODY = 'M10 56V26H16V20H22V26H26V14H38V26H42V20H48V26H54V56Z';
export const MARKS: Record<'tower' | 'keep' | 'coin' | 'fate' | 'bounty', Art> = {
  tower: bold(
    [shape('M20 58V16H27V22H31V16H37V22H41V16H44V58Z', STONE), shape('M27 58V44Q32 38 37 44V58Z', NIGHT, 2)],
    1.6,
  ),
  keep: bold(
    [shape(KEEP_BODY, STONE), shape('M27 56V42Q32 36 37 42V56Z', NIGHT, 2), shape('M32 14V3L42 7L32 9', PINK, 1.8)],
    1.6,
  ),
  coin: [shape(dot(32, 32, 24), GOLD), shape(dot(32, 36, 7), '#e8a93c', 1.8), flat(dot(24.5, 26, 2.6), '#e8a93c'), flat(dot(32, 22.5, 2.6), '#e8a93c'), flat(dot(39.5, 26, 2.6), '#e8a93c')],
  fate: bold([sparkle(32, 32, 24, LILAC), sparkle(14, 14, 8, PINK), sparkle(50, 50, 8, CYAN)], 1.5),
  bounty: bold(bounty, 1.4),
};
