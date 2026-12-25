// The kinds of things on the board: what each one saves, where it is, and how it's moved and resized.
import { strokeBox, touchesStroke, pointToSegment, type StrokeDoc } from './stroke';
import type { BoardItem } from './store';
import type { Box, Point } from './view';

/** A box on the board, turned around its middle. */
export interface Frame {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Degrees, clockwise. */
  rot?: number;
}

export type ShapeName = 'square' | 'circle' | 'triangle' | 'diamond';

/** Everything with a box. Which fields matter depends on the kind. */
export interface BoxDoc extends Frame {
  /** note, shape, text: its words. section: its title. */
  text?: string;
  color?: string;
  /** text: letter height */
  size?: number;
  shape?: ShapeName;
  /** table: rows of words; all rows are as tall, all columns as wide */
  cells?: string[][];
  /** stamp */
  emoji?: string;
  /** image: a media reference ("storage:...") or a GIF's address */
  src?: string;
}

/** arrow and tape: from (x, y) to (x + dx, y + dy). */
export interface LineDoc {
  x: number;
  y: number;
  dx: number;
  dy: number;
  color: string;
  size: number;
}

export type Doc = StrokeDoc | BoxDoc | LineDoc;

const BOXED = new Set(['note', 'shape', 'text', 'section', 'table', 'stamp', 'image']);
export const isBoxed = (kind: string) => BOXED.has(kind);
export const isLine = (kind: string) => kind === 'arrow' || kind === 'tape';
/** False for a kind from a newer version of the site: it's kept, but this version can't show it. */
export const isKnown = (kind: string) => kind === 'stroke' || isBoxed(kind) || isLine(kind);
export const hasWords = (kind: string) => kind === 'note' || kind === 'shape' || kind === 'text' || kind === 'section' || kind === 'table';
/** These keep their proportions when resized. */
const keepsShape = (kind: string) => kind === 'image' || kind === 'stamp' || kind === 'stroke';

const rad = (deg = 0) => (deg * Math.PI) / 180;
export function turn(p: Point, deg = 0): Point {
  const c = Math.cos(rad(deg));
  const s = Math.sin(rad(deg));
  return { x: p.x * c - p.y * s, y: p.x * s + p.y * c };
}
export const middleOf = (f: Frame): Point => ({ x: f.x + f.w / 2, y: f.y + f.h / 2 });

/** The frame the selection is drawn around. */
export function frameOf(kind: string, doc: Doc): Frame {
  if (isBoxed(kind)) return doc as BoxDoc;
  const b = boxOf(kind, doc);
  return { x: b.left, y: b.top, w: b.right - b.left, h: b.bottom - b.top };
}

const boxes = new WeakMap<Doc, Box>();
/** The upright world box it fits in. */
export function boxOf(kind: string, doc: Doc): Box {
  if (kind === 'stroke') return strokeBox(doc as StrokeDoc);
  let box = boxes.get(doc);
  if (!box) {
    if (isLine(kind)) {
      const d = doc as LineDoc;
      const pad = d.size * (kind === 'arrow' ? 3 : 0.5);
      box = { left: Math.min(d.x, d.x + d.dx) - pad, top: Math.min(d.y, d.y + d.dy) - pad, right: Math.max(d.x, d.x + d.dx) + pad, bottom: Math.max(d.y, d.y + d.dy) + pad };
    } else {
      const f = doc as BoxDoc;
      const m = middleOf(f);
      const c = Math.abs(Math.cos(rad(f.rot)));
      const s = Math.abs(Math.sin(rad(f.rot)));
      const hw = (f.w * c + f.h * s) / 2;
      const hh = (f.w * s + f.h * c) / 2;
      box = { left: m.x - hw, top: m.y - hh, right: m.x + hw, bottom: m.y + hh };
    }
    boxes.set(doc, box);
  }
  return box;
}

export const TAB_H = 34; // a section's name tab, above its box

/** Is the thing under this point? `slack` = how near counts, in world units. */
export function hits(kind: string, doc: Doc, p: Point, slack: number): boolean {
  if (kind === 'stroke') return touchesStroke(doc as StrokeDoc, p, p, slack);
  if (isLine(kind)) {
    const d = doc as LineDoc;
    return pointToSegment(p, d, { x: d.x + d.dx, y: d.y + d.dy }) <= slack + d.size / 2;
  }
  const f = doc as BoxDoc;
  const m = middleOf(f);
  const q = turn({ x: p.x - m.x, y: p.y - m.y }, -(f.rot ?? 0));
  const dx = Math.abs(q.x) - f.w / 2;
  const dy = Math.abs(q.y) - f.h / 2;
  if (kind === 'section') {
    // grab a section by its tab or its edge; inside is just board
    const onTab = q.y < -f.h / 2 && q.y > -f.h / 2 - TAB_H && q.x > -f.w / 2 && q.x < -f.w / 2 + Math.min(f.w, 40 + (f.text?.length ?? 0) * 11);
    return onTab || (Math.max(dx, dy) < slack && Math.max(dx, dy) > -slack);
  }
  return dx <= slack / 2 && dy <= slack / 2;
}

/** The top thing under a point. */
export function topAt(items: BoardItem[], p: Point, slack: number): BoardItem | null {
  for (let i = items.length - 1; i >= 0; i--) {
    if (isKnown(items[i].kind) && hits(items[i].kind, items[i].doc as Doc, p, slack)) return items[i];
  }
  return null;
}

/** Moving a section takes along whatever sits in it (by its middle). */
export function withContents(items: BoardItem[], ids: ReadonlySet<string>): Set<string> {
  const out = new Set(ids);
  for (const s of items) {
    if (s.kind !== 'section' || !ids.has(s.id)) continue;
    const b = boxOf(s.kind, s.doc as Doc);
    for (const i of items) {
      if (!isKnown(i.kind)) continue;
      const c = boxOf(i.kind, i.doc as Doc);
      const x = (c.left + c.right) / 2;
      const y = (c.top + c.bottom) / 2;
      if (x > b.left && x < b.right && y > b.top && y < b.bottom) out.add(i.id);
    }
  }
  return out;
}

/** Which cell of a table is under a point. */
export function cellAt(t: BoxDoc, p: Point): [number, number] {
  const m = middleOf(t);
  const q = turn({ x: p.x - m.x, y: p.y - m.y }, -(t.rot ?? 0));
  const cells = t.cells ?? [[]];
  const at = (n: number, size: number, count: number) => Math.min(count - 1, Math.max(0, Math.floor((n / size + 0.5) * count)));
  return [at(q.y, t.h, cells.length), at(q.x, t.w, cells[0].length)];
}

/** A table with this many rows and columns. Its cells keep their size; what no longer fits is dropped. */
export function regrid(t: BoxDoc, rows: number, cols: number): BoxDoc {
  const old = t.cells ?? [['']];
  const cells = Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => old[r]?.[c] ?? ''));
  return { ...t, cells, w: tidy((t.w / old[0].length) * cols), h: tidy((t.h / old.length) * rows) };
}

const tidy = (n: number) => Math.round(n * 100) / 100;
export const moveDoc = (doc: Doc, dx: number, dy: number): Doc => ({ ...doc, x: tidy(doc.x + dx), y: tidy(doc.y + dy) });

export type Corner = 'nw' | 'ne' | 'se' | 'sw';
const MIN = 16;

/** Drag a corner to `p`: the opposite corner stays put, also when the thing is turned. */
export function resizeDoc(kind: string, doc: Doc, corner: Corner, p: Point, lock: boolean): Doc {
  const f = frameOf(kind, doc);
  const sx = corner.endsWith('e') ? 1 : -1;
  const sy = corner.startsWith('s') ? 1 : -1;
  const m = middleOf(f);
  const away = turn({ x: (-sx * f.w) / 2, y: (-sy * f.h) / 2 }, f.rot);
  const fixed = { x: m.x + away.x, y: m.y + away.y };
  const v = turn({ x: p.x - fixed.x, y: p.y - fixed.y }, -(f.rot ?? 0));
  let w = Math.max(MIN, v.x * sx);
  let h = Math.max(MIN, v.y * sy);
  if (keepsShape(kind) || lock) {
    const k = Math.max(w / f.w, h / f.h);
    w = f.w * k;
    h = f.h * k;
  }
  if (kind === 'text') h = f.h; // its height follows its words
  const half = turn({ x: (sx * w) / 2, y: (sy * h) / 2 }, f.rot);
  const box = { x: tidy(fixed.x + half.x - w / 2), y: tidy(fixed.y + half.y - h / 2), w: tidy(w), h: tidy(h) };
  if (kind !== 'stroke') return { ...(doc as BoxDoc), ...box };

  const s = doc as StrokeDoc;
  const k = w / f.w;
  return { ...s, x: tidy(box.x + (s.x - f.x) * k), y: tidy(box.y + (s.y - f.y) * k), size: tidy(s.size * k), points: s.points.map((n) => tidy(n * k)) };
}

/** Turn it so its top points at `p`, easing onto every 15 degrees. */
export function turnDoc(doc: BoxDoc, p: Point): BoxDoc {
  const m = middleOf(doc);
  const deg = (Math.atan2(p.y - m.y, p.x - m.x) * 180) / Math.PI + 90;
  const step = Math.round(deg / 15) * 15;
  const rot = Math.abs(deg - step) < 4 ? step : Math.round(deg);
  return { ...doc, rot: ((rot % 360) + 360) % 360 };
}

/** The box dragged out from a to b. */
export const dragged = (a: Point, b: Point): Frame => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) });
