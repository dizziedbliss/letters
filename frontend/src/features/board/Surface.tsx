import React, { startTransition, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { FriendCursor, FriendSelection } from './Friend';
import { createGestures } from './gestures';
import { attachInput } from './input';
import { boxOf, isKnown, type Doc } from './items';
import { ItemView } from './ItemView';
import type { Live } from './live';
import { Selection } from './Selection';
import { draftPath, HIGHLIGHT_OPACITY, type Draft } from './stroke';
import type { Board, BoardItem } from './store';
import { NONE, type Ui } from './ui';
import { contains, grow, overlaps, visibleBox, type Box, type View } from './view';

interface SurfaceProps {
  board: Board;
  view: View;
  ui: Ui;
  live: Live;
}

const DOTS = 24; // world units between background dots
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

const CURSORS: Partial<Record<string, string>> = { select: 'default', hand: 'grab', eraser: RING, text: 'text' };

/** The board itself: everything on it, and the hands-on part (input.ts, gestures.ts). */
export const Surface: React.FC<SurfaceProps> = ({ board, view, ui, live }) => {
  const root = useRef<HTMLDivElement>(null);
  const world = useRef<HTMLDivElement>(null);
  const over = useRef<HTMLDivElement>(null);
  const ink = useRef<HTMLCanvasElement>(null);
  const { items } = useSyncExternalStore(board.subscribe, board.get);
  const { tool, selected, editing, cell, moved, ghost, marquee, fading, fresh } = useSyncExternalStore(ui.subscribe, ui.get);
  const { friend } = useSyncExternalStore(live.subscribe, live.get);
  // Only what's near the screen is in the page. This is a bit bigger than the screen, so small moves don't change it.
  const [near, setNear] = useState<Box | null>(null);
  const [grabbing, setGrabbing] = useState(false);

  // Follow the camera without re-rendering
  useEffect(() => {
    let box: Box | null = null;
    let still: number | undefined;
    const follow = () => {
      const c = view.get();
      const el = world.current!;
      const place = `translate(${c.x}px, ${c.y}px) scale(${c.zoom})`;
      el.style.transform = place;
      over.current!.style.transform = place;
      over.current!.style.setProperty('--zoom', String(c.zoom));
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
    const canvas = ink.current!;
    const ctx = canvas.getContext('2d')!;
    let draft: Draft | null = null;
    let theirs: Draft | null = null;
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
      const c = view.get();
      ctx.setTransform(c.zoom * dpr, 0, 0, c.zoom * dpr, c.x * dpr, c.y * dpr);
      theirs = live.pen().draft;
      for (const d of [theirs, draft]) {
        if (!d) continue;
        ctx.globalAlpha = d.pen === 'highlighter' ? HIGHLIGHT_OPACITY : 1;
        ctx.fillStyle = d.color;
        ctx.fill(new Path2D(draftPath(d)));
      }
    };
    const repaint = () => {
      frame ||= requestAnimationFrame(paint);
    };

    const press = createGestures({
      board,
      view,
      ui,
      // Cleared on the next frame, by when the finished stroke is on the page: no blink between them
      onDraft: (d) => {
        draft = d;
        live.draw(d);
        repaint();
      },
    });
    const detach = attachInput(root.current!, view, { press, onGrab: setGrabbing });
    // The other person's pen, and our own pointer on its way to them
    const followPen = () => {
      if (theirs || live.pen().draft) repaint();
    };
    const offs = [live.onPaint(followPen), view.subscribe(followPen)];
    const el = root.current!;
    const point = (e: PointerEvent) => e.isPrimary && live.point({ x: e.clientX, y: e.clientY });
    const lift = (e: PointerEvent) => e.isPrimary && e.pointerType === 'touch' && live.lift();
    const leave = (e: PointerEvent) => e.pointerType !== 'touch' && live.point(null);
    el.addEventListener('pointerdown', point);
    el.addEventListener('pointermove', point);
    el.addEventListener('pointerup', lift);
    el.addEventListener('pointercancel', lift);
    el.addEventListener('pointerleave', leave);
    return () => {
      el.removeEventListener('pointerdown', point);
      el.removeEventListener('pointermove', point);
      el.removeEventListener('pointerup', lift);
      el.removeEventListener('pointercancel', lift);
      el.removeEventListener('pointerleave', leave);
      offs.forEach((off) => off());
      detach();
      cancelAnimationFrame(frame);
    };
  }, [board, view, ui, live]);

  const theirMoved = friend?.moved;
  const docOf = (i: BoardItem) => moved.get(i.id) ?? theirMoved?.get(i.id) ?? (i.doc as Doc);
  const shown = useMemo(
    () => (near ? items.filter((i) => isKnown(i.kind) && (moved.has(i.id) || theirMoved?.has(i.id) || overlaps(boxOf(i.kind, i.doc as Doc), near))) : []),
    [items, near, moved, theirMoved],
  );
  const picked = useMemo(() => items.filter((i) => selected.has(i.id)), [items, selected]);
  const theirSelected = friend?.selected ?? NONE;
  const theirPicked = useMemo(() => (theirSelected.size ? items.filter((i) => theirSelected.has(i.id)) : []), [items, theirSelected]);

  return (
    <div
      ref={root}
      role="application"
      aria-label="Board"
      className="absolute inset-0 overflow-hidden touch-none select-none bg-white data-space:cursor-grab!"
      style={{
        cursor: grabbing && tool !== 'select' ? 'grabbing' : (CURSORS[tool] ?? 'crosshair'),
        backgroundImage: 'radial-gradient(circle, rgba(30,30,30,0.16) 1px, transparent 1.4px)',
        WebkitTouchCallout: 'none',
      }}
    >
      <div ref={world} className="absolute left-0 top-0 origin-top-left pointer-events-none">
        {shown.map((i) => (
          <ItemView key={i.id} id={i.id} kind={i.kind} doc={docOf(i)} fading={fading.has(i.id)} editing={editing === i.id} cell={editing === i.id ? cell : undefined} fresh={fresh === i.id} board={board} ui={ui} />
        ))}
        {friend?.ghost && <ItemView id="their-ghost" kind={friend.ghost.kind} doc={friend.ghost.doc} board={board} ui={ui} />}
        {ghost && <ItemView id="ghost" kind={ghost.kind} doc={ghost.doc} board={board} ui={ui} />}
      </div>
      <canvas ref={ink} className="absolute inset-0 w-full h-full pointer-events-none" />
      <div ref={over} className="absolute left-0 top-0 origin-top-left pointer-events-none">
        <FriendSelection items={theirPicked} docOf={docOf} />
        <Selection items={picked} docOf={docOf} typing={editing !== null} />
        {marquee && (
          <div
            className="absolute border-brand-purple bg-brand-purple/8 border-solid"
            style={{ left: marquee.left, top: marquee.top, width: marquee.right - marquee.left, height: marquee.bottom - marquee.top, borderWidth: 'calc(1px / var(--zoom))' }}
          />
        )}
        {friend && <FriendCursor live={live} friend={friend} />}
      </div>
    </div>
  );
};
