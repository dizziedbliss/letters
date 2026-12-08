import * as THREE from 'three';
import { REALMS, placeOf, type Tile } from '../board';
import { drawArt } from '../art/draw';
import { TILE_ART } from '../art/symbols';

const DISPLAY = '"Bebas Neue", Anton, Impact, sans-serif';
const SANS = 'Outfit, system-ui, sans-serif';

/** Wait for the web fonts the canvases draw with, so tiles don't bake in a fallback font. */
export function fontsReady(): Promise<void> {
  if (!document.fonts) return Promise.resolve();
  return Promise.all([
    document.fonts.load(`400 40px ${DISPLAY}`),
    document.fonts.load(`600 24px ${SANS}`),
  ]).then(() => undefined, () => undefined);
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const words = text.toUpperCase().split(' ');
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const tryLine = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(tryLine).width > maxW && cur) {
      lines.push(cur);
      cur = w;
    } else cur = tryLine;
  }
  if (cur) lines.push(cur);
  return lines;
}

/** A tile face, drawn flat like an anime cel: pale paper, the realm's colour band, name and price. */
export function tileTexture(tile: Tile): THREE.CanvasTexture {
  const { w, d } = placeOf(tile.i);
  const W = 256;
  const H = Math.round((W * d) / w);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  const corner = w === d;

  ctx.fillStyle = corner ? '#ddd7f3' : '#ece8f8';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(40,30,90,0.18)';
  ctx.lineWidth = 3;
  ctx.strokeRect(10, 10, W - 20, H - 20);

  let top = 26;
  if (tile.realm) {
    const band = Math.round(H * 0.19);
    ctx.fillStyle = REALMS[tile.realm].color;
    ctx.fillRect(0, 0, W, band);
    // a run of slashes across the band, the poster motif from the UI
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    for (let x = W - 92; x < W - 14; x += 16) {
      ctx.beginPath();
      ctx.moveTo(x, band - 14);
      ctx.lineTo(x + 8, band - 14);
      ctx.lineTo(x + 16, 14);
      ctx.lineTo(x + 8, 14);
      ctx.fill();
    }
    ctx.fillStyle = '#07061a';
    ctx.fillRect(0, band, W, 4);
    top = band + 26;
  }

  const glyph = TILE_ART[tile.kind];
  if (glyph) {
    // as big as the face allows: the name sits above or below, so the symbol fills the middle
    const size = corner ? 124 : 186;
    drawArt(ctx, glyph, (W - size) / 2, corner ? H * 0.35 - size / 2 : H * 0.5 - size / 2, size);
  }

  ctx.fillStyle = '#17123a';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  // Corners name themselves in as big a face as fits two lines
  let font = corner ? 48 : 38;
  ctx.font = `400 ${font}px ${DISPLAY}`;
  let lines = wrap(ctx, tile.name, W - 34);
  while (corner && lines.length > 2 && font > 30) {
    font -= 2;
    ctx.font = `400 ${font}px ${DISPLAY}`;
    lines = wrap(ctx, tile.name, W - 34);
  }
  const lh = Math.round(font * 0.96);
  const nameTop = corner ? H * 0.6 : glyph ? 26 : top;
  lines.forEach((l, k) => ctx.fillText(l, W / 2, nameTop + k * lh));

  const price = tile.price ?? tile.tax;
  if (price) {
    ctx.font = `600 24px ${SANS}`;
    ctx.fillStyle = tile.tax ? '#d23a78' : '#6a4fd8';
    ctx.fillText(`${tile.tax ? '−' : ''}${price} GP`, W / 2, H - 50);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

const PIPS: Record<number, [number, number][]> = {
  1: [[0.5, 0.5]],
  2: [[0.28, 0.28], [0.72, 0.72]],
  3: [[0.25, 0.25], [0.5, 0.5], [0.75, 0.75]],
  4: [[0.28, 0.28], [0.72, 0.28], [0.28, 0.72], [0.72, 0.72]],
  5: [[0.26, 0.26], [0.74, 0.26], [0.5, 0.5], [0.26, 0.74], [0.74, 0.74]],
  6: [[0.28, 0.24], [0.72, 0.24], [0.28, 0.5], [0.72, 0.5], [0.28, 0.76], [0.72, 0.76]],
};

/** One face of a die: pale moonstone with ink pips, and a pink heart-pip for the one. */
export function dieFace(n: number): THREE.CanvasTexture {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f2eeff';
  ctx.fillRect(0, 0, S, S);
  for (const [x, y] of PIPS[n]) {
    ctx.beginPath();
    ctx.arc(x * S, y * S, n === 1 ? 17 : 11, 0, Math.PI * 2);
    ctx.fillStyle = n === 1 ? '#e2459b' : '#1c1440';
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
