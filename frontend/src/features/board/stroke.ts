// Pen strokes: how one is recorded, saved, drawn and hit by the eraser.
import { getStroke } from 'perfect-freehand';
import type { Box, Point } from './view';

/** A marker's line swells and thins with speed or pressure; a highlighter is flat and see-through. */
export type Pen = 'marker' | 'highlighter';
export const HIGHLIGHT_OPACITY = 0.38;

/** What's saved for a stroke. Points are offsets from (x, y), so moving one is just a new x, y. */
export interface StrokeDoc {
  pen: Pen;
  x: number;
  y: number;
  color: string;
  size: number;
  /** dx, dy, dx, dy, ... */
  points: number[];
  /** One 0..1 value per point, only from a real stylus. Otherwise speed decides the thickness. */
  pressure?: number[];
}

/** A stroke still being drawn, in world units. */
export interface Draft {
  pen: Pen;
  color: string;
  size: number;
  stylus: boolean;
  points: [x: number, y: number, pressure: number][];
}

/** Longer scribbles are saved as several strokes: each stays quick to redraw, and small to save. */
export const MAX_POINTS = 2000;

/** Add a point unless it's too close to the last one to matter. True if it was added. */
export function addPoint(d: Draft, p: Point, pressure: number, minGap: number): boolean {
  const last = d.points.at(-1);
  if (last && Math.hypot(p.x - last[0], p.y - last[1]) < minGap) return false;
  d.points.push([p.x, p.y, pressure]);
  return true;
}

const rounder = (digits: number) => {
  const k = 10 ** digits;
  return (n: number) => Math.round(n * k) / k;
};
const cents = rounder(2);

/** `zoom` is how close you were drawing: fine work up close keeps finer points. */
export function toDoc(d: Draft, zoom: number): StrokeDoc {
  const r = rounder(zoom > 2 ? 2 : 1);
  const [x, y] = d.points[0].map(r);
  const doc: StrokeDoc = { pen: d.pen, x, y, color: d.color, size: d.size, points: d.points.flatMap((p) => [r(p[0] - x), r(p[1] - y)]) };
  if (d.stylus && d.pen === 'marker') doc.pressure = d.points.map((p) => cents(p[2]));
  return doc;
}

/** The outline to fill, as an SVG path. */
function outline(points: number[][], size: number, pen: Pen, stylus: boolean): string {
  const flat = pen === 'highlighter';
  const o = getStroke(points, { size, thinning: flat ? 0 : 0.55, smoothing: 0.5, streamline: 0.45, simulatePressure: !flat && !stylus, last: true });
  if (o.length < 3) return '';
  let d = `M${cents(o[0][0])} ${cents(o[0][1])}Q`;
  for (let i = 0; i < o.length; i++) {
    const a = o[i];
    const b = o[(i + 1) % o.length];
    d += `${cents(a[0])} ${cents(a[1])} ${cents((a[0] + b[0]) / 2)} ${cents((a[1] + b[1]) / 2)} `;
  }
  return `${d}Z`;
}

export const draftPath = (d: Draft) => outline(d.points, d.size, d.pen, d.stylus);

const pointsOf = (s: StrokeDoc) => {
  const out: number[][] = [];
  for (let i = 0; i + 1 < s.points.length; i += 2) out.push([s.points[i], s.points[i + 1], s.pressure?.[i / 2] ?? 0.5]);
  return out;
};

const paths = new WeakMap<number[], { size: number; d: string }>();
/** Path of a saved stroke, relative to its (x, y). Moving or recolouring one keeps its path. */
export function strokePath(s: StrokeDoc): string {
  const had = paths.get(s.points);
  if (had?.size === s.size) return had.d;
  const d = outline(pointsOf(s), s.size, s.pen, !!s.pressure);
  paths.set(s.points, { size: s.size, d });
  return d;
}

const boxes = new WeakMap<StrokeDoc, Box>();
/** The world box a stroke fits in, its thickness included. */
export function strokeBox(s: StrokeDoc): Box {
  let box = boxes.get(s);
  if (!box) {
    box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
    for (let i = 0; i + 1 < s.points.length; i += 2) {
      box.left = Math.min(box.left, s.x + s.points[i] - s.size);
      box.right = Math.max(box.right, s.x + s.points[i] + s.size);
      box.top = Math.min(box.top, s.y + s.points[i + 1] - s.size);
      box.bottom = Math.max(box.bottom, s.y + s.points[i + 1] + s.size);
    }
    boxes.set(s, box);
  }
  return box;
}

export function pointToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = dx * dx + dy * dy;
  const t = len ? Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

const side = (a: Point, b: Point, p: Point) => Math.sign((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x));

function segmentGap(a: Point, b: Point, c: Point, d: Point): number {
  if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) return 0; // they cross
  return Math.min(pointToSegment(a, c, d), pointToSegment(b, c, d), pointToSegment(c, a, b), pointToSegment(d, a, b));
}

/** Did an eraser of this radius, moving from `a` to `b`, touch the stroke? */
export function touchesStroke(s: StrokeDoc, a: Point, b: Point, radius: number): boolean {
  const box = strokeBox(s);
  if (Math.min(a.x, b.x) - radius > box.right || Math.max(a.x, b.x) + radius < box.left) return false;
  if (Math.min(a.y, b.y) - radius > box.bottom || Math.max(a.y, b.y) + radius < box.top) return false;
  const at = (i: number): Point => ({ x: s.x + s.points[i], y: s.y + s.points[i + 1] });
  const reach = radius + s.size / 2;
  let prev = at(0);
  for (let i = 0; i + 1 < s.points.length; i += 2) {
    const next = at(i);
    if (segmentGap(a, b, prev, next) <= reach) return true;
    prev = next;
  }
  return false;
}
