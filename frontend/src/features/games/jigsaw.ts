// Jigsaw geometry: which edges stick out, the piece outline, and cropping the photo to the board.
// Everything is measured in "cells" (one cell = one square of the finished picture) until drawn.

/** 1 = tab sticks out, -1 = socket, 0 = flat border. */
export type Edge = 0 | 1 | -1;

export interface Cut {
  cols: number;
  rows: number;
  /** h[r][c]: the edge between piece (r,c) and (r,c+1), as seen from (r,c). */
  h: Edge[][];
  /** v[r][c]: the edge between piece (r,c) and (r+1,c), as seen from (r,c). */
  v: Edge[][];
}

/** A piece's box extends this far (in cells) past its cell on every side, to hold its tabs. */
export const PAD = 0.3;

/** Loose pieces are laid out on a loose grid this many cells apart, then nudged and shuffled. */
const SLOT = 0.9;
const perRow = (cols: number) => Math.floor((cols - 0.3) / SLOT) + 1;

/** Height of the pile area under the board, in cells: enough for every piece to have its own spot. */
export const trayFor = (cols: number, rows: number) => Math.ceil((cols * rows) / perRow(cols)) * SLOT + 0.7;

/** One piece as saved and shared: where it sits, in cells from the board's top-left. */
export interface PieceDto {
  row: number;
  col: number;
  x: number;
  y: number;
  placed: boolean;
}

/** The part of a cut that has to be saved (cols and rows are stored beside it). */
export type CutDto = Pick<Cut, 'h' | 'v'>;

/**
 * All pieces spread out under the board (id = row * cols + col). Every piece gets its own spot
 * on a loose grid, in random order, so neighbours in the picture aren't neighbours on the table.
 */
export function scatter(cols: number, rows: number): PieceDto[] {
  const n = cols * rows;
  const per = perRow(cols);
  const slots = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [slots[i], slots[j]] = [slots[j], slots[i]];
  }
  const jitter = () => (Math.random() - 0.5) * 0.2;
  return Array.from({ length: n }, (_, id) => {
    const slot = slots[id];
    return {
      row: Math.floor(id / cols),
      col: id % cols,
      x: -0.3 + (slot % per) * ((cols - 0.3) / Math.max(1, per - 1)) + jitter(),
      y: rows + 0.5 + Math.floor(slot / per) * SLOT + jitter(),
      placed: false,
    };
  });
}

const flip = (): Edge => (Math.random() < 0.5 ? 1 : -1);

export function makeCut(cols: number, rows: number): Cut {
  return {
    cols,
    rows,
    h: Array.from({ length: rows }, () => Array.from({ length: cols - 1 }, flip)),
    v: Array.from({ length: rows - 1 }, () => Array.from({ length: cols }, flip)),
  };
}

interface Pt {
  x: number;
  y: number;
}

/** One side of a piece, from a to b, bulging along n (unit outward normal) by `sign`. */
function side(a: Pt, b: Pt, n: Pt, sign: Edge, size: number): string {
  if (sign === 0) return `L ${b.x} ${b.y}`;
  // u runs along the side (0..1), v is how far it bulges (in cells). The shape is
  // symmetric in u, so a tab and its neighbour's socket line up exactly.
  const p = (u: number, v: number) =>
    `${a.x + (b.x - a.x) * u + n.x * v * size * sign} ${a.y + (b.y - a.y) * u + n.y * v * size * sign}`;
  return (
    `L ${p(0.36, 0)} ` +
    `C ${p(0.4, 0.04)} ${p(0.28, 0.1)} ${p(0.34, 0.18)} ` +
    `C ${p(0.4, 0.26)} ${p(0.6, 0.26)} ${p(0.66, 0.18)} ` +
    `C ${p(0.72, 0.1)} ${p(0.6, 0.04)} ${p(0.64, 0)} ` +
    `L ${b.x} ${b.y}`
  );
}

/** The CSS `clip-path: path(...)` outline of piece (r,c), in pixels, for a cell of `size` px. */
export function piecePath(cut: Cut, r: number, c: number, size: number): string {
  const { cols, rows, h, v } = cut;
  const top: Edge = r === 0 ? 0 : ((-v[r - 1][c]) as Edge);
  const right: Edge = c === cols - 1 ? 0 : h[r][c];
  const bottom: Edge = r === rows - 1 ? 0 : v[r][c];
  const left: Edge = c === 0 ? 0 : ((-h[r][c - 1]) as Edge);

  const o = PAD * size;
  const tl = { x: o, y: o };
  const tr = { x: o + size, y: o };
  const br = { x: o + size, y: o + size };
  const bl = { x: o, y: o + size };

  return (
    `M ${tl.x} ${tl.y} ` +
    side(tl, tr, { x: 0, y: -1 }, top, size) +
    ' ' +
    side(tr, br, { x: 1, y: 0 }, right, size) +
    ' ' +
    side(br, bl, { x: 0, y: 1 }, bottom, size) +
    ' ' +
    side(bl, tl, { x: -1, y: 0 }, left, size) +
    ' Z'
  );
}

export interface CroppedPhoto {
  url: string;
  blob: Blob;
}

/** How the photo sits in the frame: zoom (1 = the most that fits) and the centre, in photo pixels. */
export interface Crop {
  z: number;
  cx: number;
  cy: number;
}

export type Shape = 'photo' | 'square' | 'portrait' | 'wide';
export const SHAPES: { id: Shape; label: string }[] = [
  { id: 'photo', label: 'AS IS' },
  { id: 'square', label: 'SQUARE' },
  { id: 'portrait', label: 'TALL' },
  { id: 'wide', label: 'WIDE' },
];

/** Rows for a puzzle `cols` wide, in the chosen shape (the photo's own shape for 'photo'). */
export function rowsFor(cols: number, shape: Shape, w: number, h: number): number {
  const ratio = shape === 'square' ? 1 : shape === 'portrait' ? 3 / 4 : shape === 'wide' ? 4 / 3 : w / h; // width / height
  return Math.min(8, Math.max(2, Math.round(cols / ratio)));
}

/** The part of the photo (w x h px) a frame of this width/height ratio shows. */
export function cropRect(w: number, h: number, aspect: number, crop: Crop | null) {
  const bw = w / h > aspect ? h * aspect : w; // biggest rectangle of that shape that fits
  const bh = bw / aspect;
  const z = crop?.z ?? 1;
  const sw = bw / z;
  const sh = bh / z;
  const cx = Math.min(w - sw / 2, Math.max(sw / 2, crop?.cx ?? w / 2));
  const cy = Math.min(h - sh / 2, Math.max(sh / 2, crop?.cy ?? h / 2));
  return { sx: cx - sw / 2, sy: cy - sh / 2, sw, sh };
}

/**
 * Cut the chosen part of the photo into the board's shape and shrink it, so every piece can
 * use it as a background. Returns a blob (to upload) and a blob URL (to draw).
 */
export async function cropToBoard(file: Blob, cols: number, rows: number, crop: Crop | null): Promise<CroppedPhoto> {
  const bmp = await createImageBitmap(file); // applies the photo's rotation (EXIF) for us
  try {
    const { sx, sy, sw, sh } = cropRect(bmp.width, bmp.height, cols / rows, crop);
    const outW = Math.min(1600, Math.round(sw));
    const outH = Math.round((outW * rows) / cols);
    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas unavailable');
    ctx.fillStyle = '#fff'; // transparent PNGs would otherwise turn black in a JPEG
    ctx.fillRect(0, 0, outW, outH);
    ctx.drawImage(bmp, sx, sy, sw, sh, 0, 0, outW, outH);
    const blob = await new Promise<Blob>((res, rej) =>
      canvas.toBlob((b) => (b ? res(b) : rej(new Error('encode failed'))), 'image/jpeg', 0.9),
    );
    return { url: URL.createObjectURL(blob), blob };
  } finally {
    bmp.close();
  }
}
