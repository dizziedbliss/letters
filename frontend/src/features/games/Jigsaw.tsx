import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { JigsawGame, JigsawStats } from '../../utils/api';
import { Scoreboard } from './Scoreboard';
import type { LiveStatus } from '../../lib/live';
import { PAD, isBig, sideFor, trayFor, piecePath, type Cut, type PieceDto } from './jigsaw';
import type { JigsawEvent } from './useJigsawRoom';
import { useZoomPan } from './useZoomPan';

interface PieceState extends PieceDto {
  id: number;
  z: number;
}

const SNAP = 0.35;
const CELL = 64; // px per piece at 100% zoom; zooming only scales the table
const MOVE_MS = 50; // how often a drag is sent to the other phone
const CURSOR_MS = 3000; // their cursor fades if it stops moving this long
const HOLD_MS = 4000; // a piece they grabbed frees up if we hear nothing for this long

const fmt = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

/** Present when playing together: how to reach the other person and the saved puzzle. */
export interface CoopLink {
  gameId: string;
  send(e: JigsawEvent): void;
  listen(fn: (e: JigsawEvent) => void): () => void;
  /** Save where a piece was let go. */
  save(piece: number, x: number, y: number, placed: boolean): Promise<void>;
  /** The saved puzzle as it is now (to catch up after the phone slept). */
  refetch(): Promise<JigsawGame | null>;
  /** Who has placed how much. */
  stats(): Promise<JigsawStats>;
}

interface JigsawProps {
  url: string;
  cut: Cut;
  initial: PieceDto[];
  /** Time already on the clock when this opened (joining a puzzle in progress). */
  elapsedMs?: number;
  coop?: CoopLink;
  /** Written next to their cursor */
  partnerName?: string;
  /** Connection to the other person's phone (together only) */
  live?: LiveStatus;
  /** Solo only: reshuffle the same photo. */
  onAgain?: () => void;
  onNewPhoto: () => void;
}

interface PieceViewProps {
  id: number;
  url: string;
  cut: Cut;
  cell: number;
  row: number;
  col: number;
  left: number;
  top: number;
  z: number;
  placed: boolean;
  theirs: boolean;
}

/** One piece. Memoised: with 1000 of them, only the one being moved may redraw. */
const Piece = React.memo(function Piece({ id, url, cut, cell, row, col, left, top, z, placed, theirs }: PieceViewProps) {
  const { cols, rows } = cut;
  const size = (1 + 2 * PAD) * cell;
  // shadows on hundreds of pieces make phones crawl
  const shadow = isBig(cols * rows) ? undefined : 'drop-shadow(0 2px 3px rgba(0,0,0,0.4))';
  return (
    <div
      data-piece={id}
      className={`absolute ${placed ? 'pointer-events-none' : theirs ? 'cursor-not-allowed' : 'cursor-grab active:cursor-grabbing'}`}
      style={{
        left,
        top,
        width: size,
        height: size,
        zIndex: z,
        pointerEvents: placed ? 'none' : undefined,
        transition: placed
          ? 'left 0.12s ease-out, top 0.12s ease-out'
          : theirs
            ? 'left 0.06s linear, top 0.06s linear' // smooths their drag between updates
            : undefined,
        filter: placed ? undefined : theirs ? 'drop-shadow(0 0 5px #00D8FF)' : shadow,
      }}
    >
      <div
        className="w-full h-full"
        style={{
          touchAction: 'none', // a finger on a piece drags it; between pieces it scrolls
          clipPath: `path('${piecePath(cut, row, col, cell)}')`,
          backgroundImage: `url(${url})`,
          backgroundSize: `${cols * cell}px ${rows * cell}px`,
          backgroundPosition: `${(PAD - col) * cell}px ${(PAD - row) * cell}px`,
        }}
      />
    </div>
  );
});

export const Jigsaw: React.FC<JigsawProps> = ({ url, cut, initial, elapsedMs = 0, coop, partnerName, live, onAgain, onNewPhoto }) => {
  const { cols, rows } = cut;
  const areaRef = useRef<HTMLDivElement>(null);
  const big = isBig(cols * rows);
  const pan = useRef<{ x: number; y: number } | null>(null); // mouse dragging the empty table
  const pointer = useRef({ x: 0, y: 0 });
  const scroller = useRef(0);
  const [width, setWidth] = useState(0);
  const [vh, setVh] = useState(() => window.innerHeight);
  const [pieces, setPieces] = useState<PieceState[]>(() =>
    initial.map((p, id) => ({ ...p, id, z: p.placed ? 1 : 2 })),
  );
  /** Pieces the other person is holding right now */
  const [held, setHeld] = useState<ReadonlySet<number>>(new Set());
  const zTop = useRef(2);
  const drag = useRef<{ id: number; grabX: number; grabY: number; x: number; y: number; from: { x: number; y: number }; sent: number } | null>(null);
  const holdTimers = useRef(new Map<number, number>());
  const [theirCursor, setTheirCursor] = useState<{ x: number; y: number } | null>(null);
  const cursorTimer = useRef<number | undefined>(undefined);
  const cursorSent = useRef(0);
  const [startedAt] = useState(() => Date.now() - elapsedMs);
  const [secs, setSecs] = useState(() => Math.floor(elapsedMs / 1000));
  /** The database's own time for a finished puzzle (both phones show the same one) */
  const [finalMs, setFinalMs] = useState<number | null>(null);

  const placedCount = pieces.filter((p) => p.placed).length;
  const done = placedCount === pieces.length;

  const tray = trayFor(cols, rows);
  const cell = CELL;
  const side = sideFor(cols, rows);
  const areaW = (cols + 2 * side + 0.8) * cell;
  const areaH = (rows + tray + 0.6) * cell;
  const bx = (areaW - cols * cell) / 2;
  const by = 0.3 * cell;
  // never past what the server accepts (see move_piece), or the drop would not be saved
  const xMin = Math.max(-bx / cell, -44.9);
  const xMax = Math.min((areaW - bx) / cell - 1, 94.9);
  const yMax = Math.min(areaH / cell - 0.3 - 1, 149.9);

  const boxMax = Math.max(320, vh - (coop ? 265 : 200)); // leaves room for the scores
  const whole = width ? Math.min(width / areaW, boxMax / areaH, 120 / CELL) : 1; // everything on screen
  // opens showing the whole table; zoom in from there
  const { view: viewRef, scale, zoom, fit } = useZoomPan({
    w: areaW,
    h: areaH,
    min: whole,
    initial: whole,
    onPinch: () => cancelDrag(),
  });

  useEffect(() => () => cancelAnimationFrame(scroller.current), []);

  useEffect(() => {
    const el = viewRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    const onResize = () => setVh(window.innerHeight);
    window.addEventListener('resize', onResize);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', onResize);
    };
  }, [viewRef]);

  useEffect(() => {
    if (done) return;
    const t = setInterval(() => setSecs(Math.floor((Date.now() - startedAt) / 1000)), 500);
    return () => clearInterval(t);
  }, [done, startedAt]);

  // Finished together: ask for the official time, so both of you see the same number
  useEffect(() => {
    if (!done || !coop) return;
    let live = true;
    let timer: number | undefined;
    // The other phone may still be saving its last piece: ask again a few times if it isn't there yet
    const ask = (triesLeft: number) =>
      coop
        .refetch()
        .then((g) => {
          if (!live) return;
          if (g?.durationMs != null) setFinalMs(g.durationMs);
          else if (triesLeft > 0) timer = window.setTimeout(() => ask(triesLeft - 1), 700);
        })
        .catch(() => {});
    ask(4);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [done, coop]);

  const [stats, setStats] = useState<JigsawStats | null>(null);
  // Re-count after every piece that clicks in (a moment later, so the other phone's save has landed)
  useEffect(() => {
    if (!coop) return;
    let live = true;
    const t = window.setTimeout(() => {
      coop
        .stats()
        .then((s) => live && setStats(s))
        .catch(() => {});
    }, 900);
    return () => {
      live = false;
      window.clearTimeout(t);
    };
  }, [coop, placedCount]);

  // Their moves
  useEffect(() => {
    if (!coop) return;
    const freeLater = (id: number) => {
      window.clearTimeout(holdTimers.current.get(id));
      holdTimers.current.set(
        id,
        window.setTimeout(() => setHeld((h) => new Set([...h].filter((n) => n !== id))), HOLD_MS),
      );
    };
    const timers = holdTimers.current;
    const off = coop.listen((e) => {
      if (e.type === 'fresh') return; // the page handles that
      if (e.type === 'cursor') {
        setTheirCursor({ x: e.x, y: e.y });
        window.clearTimeout(cursorTimer.current);
        cursorTimer.current = window.setTimeout(() => setTheirCursor(null), CURSOR_MS);
        return;
      }
      if (drag.current?.id === e.piece) return; // we have it; ours wins
      if (e.type === 'grab') {
        const z = ++zTop.current;
        setHeld((h) => new Set(h).add(e.piece));
        setPieces((ps) => ps.map((p) => (p.id === e.piece && !p.placed ? { ...p, z } : p)));
        freeLater(e.piece);
      } else if (e.type === 'move') {
        setPieces((ps) => ps.map((p) => (p.id === e.piece && !p.placed ? { ...p, x: e.x, y: e.y } : p)));
        freeLater(e.piece);
      } else {
        window.clearTimeout(timers.get(e.piece));
        setHeld((h) => new Set([...h].filter((n) => n !== e.piece)));
        setPieces((ps) =>
          ps.map((p) =>
            p.id === e.piece && !p.placed
              ? { ...p, x: e.x, y: e.y, placed: e.placed, z: e.placed ? 1 : p.z }
              : p,
          ),
        );
      }
    });
    return () => {
      off();
      window.clearTimeout(cursorTimer.current);
      setTheirCursor(null);
      timers.forEach((t) => window.clearTimeout(t));
      timers.clear();
      setHeld(new Set()); // their release timers are gone, so don't leave anything locked
    };
  }, [coop]);

  // Take the saved state as the truth (except the piece in our hand)
  const syncFromServer = useCallback(() => {
    coop
      ?.refetch()
      .then((g) => {
        if (!g || g.id !== coop.gameId) return;
        const mine = drag.current?.id;
        setPieces((ps) => ps.map((p) => (p.id === mine || !g.pieces[p.id] ? p : { ...p, ...g.pieces[p.id], z: g.pieces[p.id].placed ? 1 : p.z })));
      })
      .catch(() => {});
  }, [coop]);

  // Coming back to the tab: catch up on anything missed while the phone slept
  useEffect(() => {
    if (!coop) return;
    const onVisible = () => {
      if (document.visibilityState === 'visible') syncFromServer();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [coop, syncFromServer]);

  const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

  /** While a piece is held near the edge of the box, keep scrolling that way. */
  const autoScroll = () => {
    const view = viewRef.current;
    if (!drag.current || !view) return;
    const r = view.getBoundingClientRect();
    const { x, y } = pointer.current;
    const step = (at: number, lo: number, hi: number) => (at < lo + 40 ? -10 : at > hi - 40 ? 10 : 0);
    view.scrollBy(step(x, r.left, r.right), step(y, r.top, r.bottom));
    scroller.current = requestAnimationFrame(autoScroll);
  };

  /** Put the piece back where it was (a pinch started on top of it). */
  const cancelDrag = () => {
    const d = drag.current;
    drag.current = null;
    pan.current = null;
    cancelAnimationFrame(scroller.current);
    if (!d) return;
    const { x, y } = d.from;
    setPieces((ps) => ps.map((q) => (q.id === d.id ? { ...q, x, y } : q)));
    coop?.send({ type: 'drop', piece: d.id, x, y, placed: false });
  };

  // One set of handlers on the table, so a piece's props don't change when something else moves
  const down = (e: React.PointerEvent) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-piece]');
    const p = el && pieces[Number(el.dataset.piece)];
    if (drag.current) return;
    if (!el) {
      if (e.pointerType === 'mouse') {
        e.currentTarget.setPointerCapture(e.pointerId);
        pan.current = { x: e.clientX, y: e.clientY };
      }
      return;
    }
    if (!p || p.placed || held.has(p.id)) return;
    const rect = areaRef.current!.getBoundingClientRect();
    el.setPointerCapture(e.pointerId);
    pointer.current = { x: e.clientX, y: e.clientY };
    drag.current = {
      id: p.id,
      grabX: ((e.clientX - rect.left) / scale - bx) / cell - p.x,
      grabY: ((e.clientY - rect.top) / scale - by) / cell - p.y,
      from: { x: p.x, y: p.y },
      x: p.x,
      y: p.y,
      sent: 0,
    };
    const z = ++zTop.current;
    setPieces((ps) => ps.map((q) => (q.id === p.id ? { ...q, z } : q)));
    coop?.send({ type: 'grab', piece: p.id });
    scroller.current = requestAnimationFrame(autoScroll);
  };

  /** Put the held piece under the pointer. */
  const follow = () => {
    const d = drag.current;
    if (!d) return;
    const rect = areaRef.current!.getBoundingClientRect();
    d.x = clamp(((pointer.current.x - rect.left) / scale - bx) / cell - d.grabX, xMin, xMax);
    d.y = clamp(((pointer.current.y - rect.top) / scale - by) / cell - d.grabY, -0.3, yMax);
    const { id, x, y } = d;
    setPieces((ps) => ps.map((q) => (q.id === id ? { ...q, x, y } : q)));
    if (coop && performance.now() - d.sent > MOVE_MS) {
      d.sent = performance.now();
      coop.send({ type: 'move', piece: id, x, y });
    }
  };

  /** Show them where we're pointing (in cells, so it lands in the same spot on any screen). */
  const sendCursor = (e: React.PointerEvent) => {
    if (!coop || performance.now() - cursorSent.current < MOVE_MS) return;
    cursorSent.current = performance.now();
    const rect = areaRef.current!.getBoundingClientRect();
    coop.send({
      type: 'cursor',
      x: ((e.clientX - rect.left) / scale - bx) / cell,
      y: ((e.clientY - rect.top) / scale - by) / cell,
    });
  };

  const move = (e: React.PointerEvent) => {
    sendCursor(e);
    if (pan.current) {
      viewRef.current?.scrollBy(pan.current.x - e.clientX, pan.current.y - e.clientY);
      pan.current = { x: e.clientX, y: e.clientY };
    }
    if (!drag.current) return;
    pointer.current = { x: e.clientX, y: e.clientY };
    follow();
  };

  const up = () => {
    const d = drag.current;
    drag.current = null;
    pan.current = null;
    cancelAnimationFrame(scroller.current);
    if (!d) return;
    const p = pieces[d.id];
    const placed = Math.abs(d.x - p.col) < SNAP && Math.abs(d.y - p.row) < SNAP;
    const x = placed ? p.col : d.x;
    const y = placed ? p.row : d.y;
    setPieces((ps) => ps.map((q) => (q.id === d.id ? { ...q, x, y, placed, z: placed ? 1 : q.z } : q)));
    if (coop) {
      coop.send({ type: 'drop', piece: d.id, x, y, placed });
      // didn't save: pull the saved state back so what we see is what's real
      coop.save(d.id, x, y, placed).catch(syncFromServer);
    }
  };

  const shown = done && finalMs != null ? Math.floor(finalMs / 1000) : secs;
  const reconnecting = coop && live !== 'live';

  return (
    <div className="w-full">
      <div className="flex items-center justify-between font-mono text-[11px] tracking-[0.18em] text-ink/70 mb-3">
        <span>
          PLACED {placedCount}/{pieces.length}
        </span>
        {reconnecting && <span className="text-red-700">RECONNECTING…</span>}
        <span>{fmt(shown)}</span>
      </div>
      {stats && <Scoreboard stats={stats} />}

      <div className="flex items-center justify-end gap-2 mb-2 font-mono text-[11px] tracking-[0.15em]">
        <span className="mr-auto text-ink/50">PINCH, DOUBLE-TAP OR CTRL+SCROLL TO ZOOM</span>
        {[
          { label: 'Zoom out', text: '−', run: () => zoom(1 / 1.4) },
          { label: 'Show whole table', text: 'FIT', run: fit },
          { label: 'Zoom in', text: '+', run: () => zoom(1.4) },
        ].map((b) => (
          <button
            key={b.label}
            type="button"
            aria-label={b.label}
            onClick={b.run}
            className="min-w-10 h-10 px-2 bg-white border border-ink/25 hover:border-ink cursor-pointer"
          >
            {b.text}
          </button>
        ))}
      </div>

      <div
        ref={viewRef}
        onScroll={follow}
        className="w-full overflow-auto overscroll-contain border border-ink/15"
        style={{ height: big ? boxMax : areaH * whole + 2, touchAction: 'pan-x pan-y' }}
      >
        {/* takes up the scaled size, so the box knows how far it can scroll */}
        <div className="mx-auto overflow-clip" style={{ width: areaW * scale, height: areaH * scale }}>
          <div
            ref={areaRef}
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={up}
            onDoubleClick={(e) => {
              if (!(e.target as HTMLElement).closest('[data-piece]')) zoom(2.5, e.clientX, e.clientY);
            }}
            className="relative select-none"
            style={{ width: areaW, height: areaH, transform: `scale(${scale})`, transformOrigin: '0 0' }}
          >
          {width > 0 && (
            <>
              {/* the board: an empty frame, no hint of the picture */}
              <div
                aria-hidden="true"
                className="absolute border-2 border-dashed border-ink/25 bg-white"
                style={{ left: bx, top: by, width: cols * cell, height: rows * cell }}
              />

              {pieces.map((p) => (
                <Piece
                  key={p.id}
                  id={p.id}
                  url={url}
                  cut={cut}
                  cell={cell}
                  row={p.row}
                  col={p.col}
                  left={bx + (p.x - PAD) * cell}
                  top={by + (p.y - PAD) * cell}
                  z={p.z}
                  placed={p.placed}
                  theirs={held.has(p.id)}
                />
              ))}

              {theirCursor && (
                <div
                  aria-hidden="true"
                  className="absolute pointer-events-none"
                  style={{
                    left: bx + theirCursor.x * cell,
                    top: by + theirCursor.y * cell,
                    zIndex: 2147483647,
                    transform: `scale(${1 / scale})`, // same size however far we've zoomed
                    transformOrigin: '0 0',
                    transition: 'left 0.07s linear, top 0.07s linear',
                  }}
                >
                  <svg width="20" height="20" viewBox="0 0 20 20" className="block drop-shadow">
                    <path d="M1 1 L1 16 L5.5 12 L9 19 L12.5 17.5 L9 11 L15 10.5 Z" fill="#00D8FF" stroke="#111114" strokeWidth="1.5" />
                  </svg>
                  <span className="ml-3 inline-block whitespace-nowrap bg-brand-cyan text-black px-1.5 py-0.5 font-mono text-[10px] tracking-[0.1em]">
                    {(partnerName ?? 'them').toUpperCase()}
                  </span>
                </div>
              )}
            </>
          )}
          </div>
        </div>
      </div>

      {done && (
        <div
          role="status"
          className="fixed inset-0 z-50 grid place-items-center bg-ink/60 px-5"
          style={{ animation: 'fade-up 0.5s var(--ease-snap) both' }}
        >
          <div className="bg-white border-l-4 border-brand-purple p-6 max-w-sm w-full shadow-[6px_6px_0_rgba(97,0,216,0.35)]">
            <p className="font-mono text-[11px] tracking-[0.3em] text-ink/60">{coop ? 'COMPLETE // TOGETHER' : 'COMPLETE //'}</p>
            <h2 className="font-display uppercase text-4xl leading-none mt-1">Done in {fmt(shown)}</h2>
            {stats && (
              <div className="mt-4">
                <Scoreboard stats={stats} final />
              </div>
            )}
            <div className="flex gap-3 mt-5 font-mono text-[11px] tracking-[0.15em]">
              {onAgain && (
                <button
                  type="button"
                  onClick={onAgain}
                  className="flex-1 py-3 bg-brand-purple text-white cursor-pointer hover:bg-brand-purple-hover"
                >
                  SHUFFLE AGAIN
                </button>
              )}
              <button
                type="button"
                onClick={onNewPhoto}
                className={`flex-1 py-3 cursor-pointer ${
                  onAgain ? 'border border-ink/30 hover:bg-ink/5' : 'bg-brand-purple text-white hover:bg-brand-purple-hover'
                }`}
              >
                {onAgain ? 'NEW PHOTO' : 'NEW PUZZLE'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
