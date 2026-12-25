import React, { startTransition, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { attachInput } from './input';
import { draftPath, HIGHLIGHT_OPACITY, strokeBox, toDoc, touchesStroke, type Draft, type StrokeDoc } from './stroke';
import { StrokeView } from './StrokeView';
import type { Board } from './store';
import { isPen, type Ink, type Tool } from './tools';
import { contains, grow, overlaps, visibleBox, type Box, type View } from './view';

interface SurfaceProps {
  board: Board;
  view: View;
  tool: Tool;
  ink: Ink;
}

const DOTS = 24; // world units between background dots
const NOTHING: ReadonlySet<string> = new Set();
const RING = `url("data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22"><circle cx="11" cy="11" r="9" fill="rgba(255,255,255,.7)" stroke="#1e1e1e" stroke-width="1.5"/></svg>',
)}") 11 11, crosshair`;

/** Dots that stay a comfortable distance apart at any zoom. */
function dotGap(zoom: number) {
  let gap = DOTS * zoom;
  while (gap < 14) gap *= 2;
  while (gap > 60) gap /= 2;
  return gap;
}

/** The board itself: everything drawn, and the hands-on part (see input.ts). */
export const Surface: React.FC<SurfaceProps> = ({ board, view, tool, ink }) => {
  const root = useRef<HTMLDivElement>(null);
  const world = useRef<HTMLDivElement>(null);
  const live = useRef<HTMLCanvasElement>(null);
  const { items } = useSyncExternalStore(board.subscribe, board.get);
  // Only what's near the screen is in the page. This is a bit bigger than the screen, so small moves don't change it.
  const [near, setNear] = useState<Box | null>(null);
  const [fading, setFading] = useState(NOTHING);
  const [grabbing, setGrabbing] = useState(false);

  const hands = useRef({ tool, ink });
  useEffect(() => {
    hands.current = { tool, ink };
  }, [tool, ink]);

  // Follow the camera without re-rendering
  useEffect(() => {
    let box: Box | null = null;
    let still: number | undefined;
    const follow = () => {
      const c = view.get();
      const el = world.current!;
      el.style.transform = `translate(${c.x}px, ${c.y}px) scale(${c.zoom})`;
      // While moving, let the graphics card slide the picture; once still, redraw it sharp
      el.style.willChange = 'transform';
      clearTimeout(still);
      still = window.setTimeout(() => {
        el.style.willChange = 'auto';
      }, 160);
      const gap = dotGap(c.zoom);
      const bg = root.current!.style;
      bg.backgroundSize = `${gap}px ${gap}px`;
      bg.backgroundPosition = `${c.x % gap}px ${c.y % gap}px`;

      const seen = visibleBox(c, window.innerWidth, window.innerHeight);
      const w = seen.right - seen.left;
      if (!box || !contains(box, seen) || box.right - box.left > w * 5) {
        const next = grow(seen, w * 0.6, (seen.bottom - seen.top) * 0.6);
        box = next;
        // in the background: a thousand strokes coming into view must not hold up your fingers
        startTransition(() => setNear(next));
      }
    };
    follow();
    const off = view.subscribe(follow);
    window.addEventListener('resize', follow);
    return () => {
      off();
      clearTimeout(still);
      window.removeEventListener('resize', follow);
    };
  }, [view]);

  useEffect(() => {
    const canvas = live.current!;
    const ctx = canvas.getContext('2d')!;
    let draft: Draft | null = null;
    let frame = 0;
    const paint = () => {
      frame = 0;
      const dpr = window.devicePixelRatio || 1;
      const w = Math.round(window.innerWidth * dpr);
      const h = Math.round(window.innerHeight * dpr);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, w, h);
      if (!draft) return;
      const c = view.get();
      ctx.setTransform(c.zoom * dpr, 0, 0, c.zoom * dpr, c.x * dpr, c.y * dpr);
      ctx.globalAlpha = draft.pen === 'highlighter' ? HIGHLIGHT_OPACITY : 1;
      ctx.fillStyle = draft.color;
      ctx.fill(new Path2D(draftPath(draft)));
    };
    const repaint = () => {
      frame ||= requestAnimationFrame(paint);
    };

    let hit = new Set<string>();
    const detach = attachInput(root.current!, view, {
      tool: () => hands.current.tool,
      ink: () => hands.current.ink,
      // Cleared on the next frame, by when the finished stroke is on the page: no blink between them
      onDraft: (d) => {
        draft = d;
        repaint();
      },
      onStroke: (d) => {
        board.add('stroke', toDoc(d, view.get().zoom));
      },
      onErase: (a, b, radius) => {
        const before = hit.size;
        for (const item of board.get().items) {
          if (item.kind === 'stroke' && !hit.has(item.id) && touchesStroke(item.doc as StrokeDoc, a, b, radius)) hit.add(item.id);
        }
        if (hit.size > before) setFading(new Set(hit));
      },
      onEraseEnd: (remove) => {
        if (remove) board.remove(hit);
        hit = new Set();
        setFading(NOTHING);
      },
      onGrab: setGrabbing,
    });
    return () => {
      detach();
      cancelAnimationFrame(frame);
    };
  }, [board, view]);

  const shown = useMemo(
    () => (near ? items.filter((i) => i.kind === 'stroke' && overlaps(strokeBox(i.doc as StrokeDoc), near)) : []),
    [items, near],
  );

  return (
    <div
      ref={root}
      role="application"
      aria-label="Board"
      className="absolute inset-0 overflow-hidden touch-none select-none bg-white data-space:cursor-grab!"
      style={{
        cursor: grabbing ? 'grabbing' : tool === 'hand' ? 'grab' : isPen(tool) ? 'crosshair' : RING,
        backgroundImage: 'radial-gradient(circle, rgba(30,30,30,0.16) 1px, transparent 1.4px)',
        WebkitTouchCallout: 'none',
      }}
    >
      <div ref={world} className="absolute left-0 top-0 origin-top-left">
        {shown.map((i) => (
          <StrokeView key={i.id} stroke={i.doc as StrokeDoc} fading={fading.has(i.id)} />
        ))}
      </div>
      <canvas ref={live} className="absolute inset-0 w-full h-full pointer-events-none" />
    </div>
  );
};
