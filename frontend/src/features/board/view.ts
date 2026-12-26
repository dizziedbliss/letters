// The camera: which part of the endless board is on screen. Kept outside React, so panning and
// zooming move one CSS transform instead of re-rendering everything drawn.
//
// "World" = the board's own units. "Screen" = CSS pixels from the board's top-left corner.
//   screen = world * zoom + (x, y)

export interface Camera {
  x: number;
  y: number;
  zoom: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export const MIN_ZOOM = 0.05;
export const MAX_ZOOM = 8;
/** Far enough to never feel an edge, near enough that browsers still draw accurately. */
const FAR = 500_000;

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

export const toWorld = (c: Camera, p: Point): Point => ({ x: (p.x - c.x) / c.zoom, y: (p.y - c.y) / c.zoom });

export function clampCamera(c: Camera): Camera {
  const zoom = clamp(c.zoom, MIN_ZOOM, MAX_ZOOM);
  return { x: clamp(c.x, -FAR * zoom, FAR * zoom), y: clamp(c.y, -FAR * zoom, FAR * zoom), zoom };
}

/** Zoom by `factor`, keeping whatever is under `at` (screen) exactly where it is. */
export function zoomAt(c: Camera, at: Point, factor: number): Camera {
  const zoom = clamp(c.zoom * factor, MIN_ZOOM, MAX_ZOOM);
  const k = zoom / c.zoom;
  return { x: at.x - (at.x - c.x) * k, y: at.y - (at.y - c.y) * k, zoom };
}

/** The part of the world a screen of this size shows. */
export const visibleBox = (c: Camera, width: number, height: number): Box => ({
  left: -c.x / c.zoom,
  top: -c.y / c.zoom,
  right: (width - c.x) / c.zoom,
  bottom: (height - c.y) / c.zoom,
});

/** The camera that shows all of `box`, centred, never closer than 100%. */
export function fitBox(box: Box, width: number, height: number, margin = 90): Camera {
  const w = Math.max(1, box.right - box.left);
  const h = Math.max(1, box.bottom - box.top);
  const room = (side: number) => Math.max(side - margin * 2, side / 2);
  const zoom = clamp(Math.min(room(width) / w, room(height) / h), MIN_ZOOM, 1);
  return {
    x: width / 2 - ((box.left + box.right) / 2) * zoom,
    y: height / 2 - ((box.top + box.bottom) / 2) * zoom,
    zoom,
  };
}

export const overlaps = (a: Box, b: Box) => a.left <= b.right && a.right >= b.left && a.top <= b.bottom && a.bottom >= b.top;
export const contains = (outer: Box, inner: Box) =>
  outer.left <= inner.left && outer.right >= inner.right && outer.top <= inner.top && outer.bottom >= inner.bottom;
export const grow = (b: Box, dx: number, dy: number): Box => ({ left: b.left - dx, top: b.top - dy, right: b.right + dx, bottom: b.bottom + dy });

/** The smallest box around all of them, or null for none. */
export function unionBox(boxes: Iterable<Box>): Box | null {
  let out: Box | null = null;
  for (const b of boxes) {
    out = out
      ? { left: Math.min(out.left, b.left), top: Math.min(out.top, b.top), right: Math.max(out.right, b.right), bottom: Math.max(out.bottom, b.bottom) }
      : b;
  }
  return out;
}

export interface View {
  get(): Camera;
  /** Jump there now (and stop any glide or animation). */
  set(c: Camera): void;
  /** Ease there. */
  flyTo(c: Camera): void;
  /** Keep sliding after a flick, slowing down. Speed in px per ms. */
  glide(vx: number, vy: number): void;
  stop(): void;
  subscribe(fn: () => void): () => void;
}

const FLY_MS = 260;
const GLIDE_KEEP = 0.996; // speed left after each ms of a glide
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function createView(start: Camera): View {
  let camera = clampCamera(start);
  let frame = 0;
  const listeners = new Set<() => void>();

  const apply = (c: Camera) => {
    camera = clampCamera(c);
    listeners.forEach((fn) => fn());
  };
  const stop = () => {
    cancelAnimationFrame(frame);
    frame = 0;
  };

  return {
    get: () => camera,
    set(c) {
      stop();
      apply(c);
    },
    flyTo(to) {
      stop();
      if (calm()) return apply(to);
      const from = camera;
      const t0 = performance.now();
      const step = (now: number) => {
        const t = clamp((now - t0) / FLY_MS, 0, 1);
        const e = 1 - (1 - t) ** 3;
        // zoom eases by ratio, so it feels even at any scale
        apply({ x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, zoom: from.zoom * (to.zoom / from.zoom) ** e });
        frame = t < 1 ? requestAnimationFrame(step) : 0;
      };
      frame = requestAnimationFrame(step);
    },
    glide(vx, vy) {
      stop();
      if (calm()) return;
      let last = performance.now();
      const step = (now: number) => {
        const dt = clamp(now - last, 0, 40);
        last = now;
        apply({ ...camera, x: camera.x + vx * dt, y: camera.y + vy * dt });
        const keep = GLIDE_KEEP ** dt;
        vx *= keep;
        vy *= keep;
        frame = Math.hypot(vx, vy) > 0.02 ? requestAnimationFrame(step) : 0;
      };
      frame = requestAnimationFrame(step);
    },
    stop,
    subscribe(fn) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
  };
}
