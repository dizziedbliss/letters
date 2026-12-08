import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

const MAX = 3;
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

interface Options {
  /** The table's size at scale 1, in px. */
  w: number;
  h: number;
  /** Smallest scale: the whole table on screen. */
  min: number;
  /** The box has been measured: centre the table in it. */
  ready: boolean;
  /** A second finger landed: let go of whatever the first one picked up. */
  onPinch: () => void;
}

/**
 * Zoom for a scrolling box: mouse wheel, pinch and buttons, always keeping the spot under the
 * pointer or fingers still. One finger pans natively; a mouse drags the empty table.
 * The content is scaled with a CSS transform, so zooming redraws nothing.
 */
export function useZoomPan({ w, h, min, ready, onPinch }: Options) {
  const view = useRef<HTMLDivElement>(null); // the scrolling box
  const [chosen, setChosen] = useState<number | null>(null);
  const scale = clamp(chosen ?? min, min, MAX);
  const now = useRef({ scale, min, w, h, onPinch });
  /** The table point that must end up at (fx, fy) in the box after the next scale is drawn. */
  const anchor = useRef<{ x: number; y: number; fx: number; fy: number } | null>(null);

  /** Zoom by `factor` around a screen point, then shift by (dx, dy) screen px. */
  const zoom = useCallback(
    (factor: number, clientX?: number, clientY?: number, dx = 0, dy = 0) => {
      const el = view.current;
      if (!el) return;
      const c = now.current;
      const r = el.getBoundingClientRect();
      const fx = clientX === undefined ? el.clientWidth / 2 : clientX - r.left;
      const fy = clientY === undefined ? el.clientHeight / 2 : clientY - r.top;
      const next = clamp(c.scale * factor, c.min, MAX);
      // where that point is on the table (there's half a box of spare room on every side)
      const x = (el.scrollLeft + fx - dx - el.clientWidth / 2) / c.scale;
      const y = (el.scrollTop + fy - dy - el.clientHeight / 2) / c.scale;
      anchor.current = { x, y, fx, fy };
      c.scale = next;
      setChosen(next);
    },
    [],
  );

  useLayoutEffect(() => {
    now.current = { scale, min, w, h, onPinch };
    const el = view.current;
    const a = anchor.current;
    anchor.current = null;
    if (!el || !a) return;
    el.scrollLeft = a.x * scale + el.clientWidth / 2 - a.fx;
    el.scrollTop = a.y * scale + el.clientHeight / 2 - a.fy;
  });

  /** Put the middle of the table in the middle of the box, at scale `s`. */
  const centre = useCallback((s: number) => {
    const el = view.current;
    if (el) el.scrollTo((now.current.w * s) / 2, (now.current.h * s) / 2);
  }, []);

  const centred = useRef(false);
  useLayoutEffect(() => {
    if (!ready || centred.current) return;
    centred.current = true;
    centre(min);
  }, [ready, min, centre]);

  // These need { passive: false } to stop the browser doing its own zoom, so no React props
  useEffect(() => {
    const el = view.current;
    if (!el) return;
    let last: { d: number; x: number; y: number } | null = null;
    const two = (t: TouchList) => ({
      d: Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY),
      x: (t[0].clientX + t[1].clientX) / 2,
      y: (t[0].clientY + t[1].clientY) / 2,
    });
    const start = (e: TouchEvent) => {
      if (e.touches.length !== 2) return;
      e.preventDefault();
      now.current.onPinch();
      last = two(e.touches);
    };
    const move = (e: TouchEvent) => {
      if (e.touches.length !== 2 || !last) return;
      e.preventDefault();
      const t = two(e.touches);
      zoom(t.d / last.d, t.x, t.y, t.x - last.x, t.y - last.y);
      last = t;
    };
    const end = (e: TouchEvent) => {
      if (e.touches.length < 2) last = null;
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const px = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY; // some mice count in lines
      // a trackpad pinch arrives as ctrl+wheel with small steps, so it counts for more
      zoom(Math.exp(-clamp(px, -120, 120) / (e.ctrlKey ? 100 : 500)), e.clientX, e.clientY);
    };
    el.addEventListener('touchstart', start, { passive: false });
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', end);
    el.addEventListener('touchcancel', end);
    el.addEventListener('wheel', wheel, { passive: false });
    return () => {
      el.removeEventListener('touchstart', start);
      el.removeEventListener('touchmove', move);
      el.removeEventListener('touchend', end);
      el.removeEventListener('touchcancel', end);
      el.removeEventListener('wheel', wheel);
    };
  }, [zoom]);

  /** Back to the whole table. */
  const fit = useCallback(() => {
    const el = view.current;
    if (!el) return;
    const c = now.current;
    anchor.current = { x: c.w / 2, y: c.h / 2, fx: el.clientWidth / 2, fy: el.clientHeight / 2 };
    c.scale = c.min;
    setChosen(c.min);
    centre(c.min); // in case it was already at that scale, and nothing redraws
  }, [centre]);

  return { view, scale, zoom, fit };
}
