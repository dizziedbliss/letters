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

/** Height of the pile area under the board, in cells. */
export const TRAY = 2.6;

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

/** All pieces in a loose pile under the board, in id order (id = row * cols + col). */
export function scatter(cols: number, rows: number): PieceDto[] {
  return Array.from({ length: cols * rows }, (_, id) => ({
    row: Math.floor(id / cols),
    col: id % cols,
    x: -0.2 + Math.random() * (cols - 0.6),
    y: rows + 0.5 + Math.random() * (TRAY - 1.4),
    placed: false,
  }));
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
  rows: number;
}

/**
 * Centre-crop the photo to `cols` x `rows` squares' worth of shape (rows follows the photo's
 * proportions) and shrink it, so every piece can use it as a background. Returns a blob URL.
 */
export async function cropToBoard(file: Blob, cols: number): Promise<CroppedPhoto> {
  const bmp = await createImageBitmap(file); // applies the photo's rotation (EXIF) for us
  try {
    const rows = Math.min(8, Math.max(2, Math.round((cols * bmp.height) / bmp.width)));
    const want = cols / rows;
    let sw = bmp.width;
    let sh = bmp.width / want;
    if (sh > bmp.height) {
      sh = bmp.height;
      sw = bmp.height * want;
    }
    const outW = Math.min(1600, Math.round(sw));
    const outH = Math.round((outW * rows) / cols);
    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas unavailable');
    ctx.fillStyle = '#fff'; // transparent PNGs would otherwise turn black in a JPEG
    ctx.fillRect(0, 0, outW, outH);
    ctx.drawImage(bmp, (bmp.width - sw) / 2, (bmp.height - sh) / 2, sw, sh, 0, 0, outW, outH);
    const blob = await new Promise<Blob>((res, rej) =>
      canvas.toBlob((b) => (b ? res(b) : rej(new Error('encode failed'))), 'image/jpeg', 0.9),
    );
    return { url: URL.createObjectURL(blob), blob, rows };
  } finally {
    bmp.close();
  }
}

/** How many rows a photo of this shape gets when cut `cols` wide. */
export function rowsFor(cols: number, w: number, h: number): number {
  return Math.min(8, Math.max(2, Math.round((cols * h) / w)));
}
