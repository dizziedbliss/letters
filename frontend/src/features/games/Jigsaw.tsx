import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { JigsawGame, JigsawStats } from '../../utils/api';
import { Scoreboard } from './Scoreboard';
import type { LiveStatus } from '../../lib/live';
import { PAD, clamp, fits, isBig, tableFor, piecePath, type Cut, type PieceDto } from './jigsaw';
import type { JigsawEvent } from './useJigsawRoom';
import { useZoomPan } from './useZoomPan';

interface PieceState extends PieceDto {
  id: number;
  z: number;
}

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

/** Clicked into a slot on the board, whether or not it's the right one. */
const inSlot = (x: number, y: number, { cols, rows }: Cut) =>
  Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < cols && y < rows;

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
  /** In a slot: lies flat. Looks the same right or wrong, so it gives nothing away. */
  seated: boolean;
  theirs: boolean;
}

/** One piece. Memoised: with 1000 of them, only the one being moved may redraw. */
const Piece = React.memo(function Piece({ id, url, cut, cell, row, col, left, top, z, seated, theirs }: PieceViewProps) {
  const { cols, rows } = cut;
  const size = (1 + 2 * PAD) * cell;
  const path = piecePath(cut, row, col, cell);
  // shadows on hundreds of pieces make phones crawl
  const shadow = isBig(cols * rows) ? undefined : 'drop-shadow(0 2px 3px rgba(0,0,0,0.4))';
  return (
    <div
      data-piece={id}
      className={`absolute pointer-events-none ${theirs ? 'cursor-not-allowed' : 'cursor-grab active:cursor-grabbing'}`}
      style={{
        left,
        top,
        width: size,
        height: size,
        zIndex: z,
        transition: seated
          ? 'left 0.12s ease-out, top 0.12s ease-out'
          : theirs
            ? 'left 0.06s linear, top 0.06s linear' // smooths their drag between updates
            : undefined,
        filter: seated ? undefined : theirs ? 'drop-shadow(0 0 5px #00D8FF)' : shadow,
      }}
    >
      <div
        className="w-full h-full pointer-events-auto" // only the cut shape catches the pointer
        style={{
          touchAction: 'none', // a finger on a piece drags it; between pieces it scrolls
          clipPath: `path('${path}')`,
          backgroundImage: `linear-gradient(135deg, rgba(255,255,255,0.28), rgba(255,255,255,0) 45%, rgba(0,0,0,0.2)), url(${url})`,
          backgroundSize: `100% 100%, ${cols * cell}px ${rows * cell}px`,
          backgroundPosition: `0 0, ${(PAD - col) * cell}px ${(PAD - row) * cell}px`,
        }}
      >
        {/* a bevel: light catches the top-left edge, the bottom-right falls in shadow */}
        <svg width={size} height={size} className="block" fill="none" aria-hidden="true">
          <path d={path} stroke="rgba(0,0,0,0.5)" strokeWidth="3" transform="translate(-1.2 -1.2)" />
          <path d={path} stroke="rgba(255,255,255,0.75)" strokeWidth="3" transform="translate(1.2 1.2)" />
        </svg>
      </div>
    </div>
  );
});

/** The piece boundaries drawn on the empty board, for anyone who wants the help. */
const Outlines = React.memo(function Outlines({ cut, cell }: { cut: Cut; cell: number }) {
  return (
    <svg width={cut.cols * cell} height={cut.rows * cell} fill="none" aria-hidden="true" className="block overflow-visible">
      {Array.from({ length: cut.cols * cut.rows }, (_, id) => {
        const r = Math.floor(id / cut.cols);
        const c = id % cut.cols;
        return (
          <path
            key={id}
            d={piecePath(cut, r, c, cell)}
            transform={`translate(${(c - PAD) * cell} ${(r - PAD) * cell})`}
            stroke="rgba(17,17,20,0.28)"
            vectorEffect="non-scaling-stroke"
          />
        );
      })}
    </svg>
  );
});

export const Jigsaw: React.FC<JigsawProps> = ({ url, cut, initial, elapsedMs = 0, coop, partnerName, live, onAgain, onNewPhoto }) => {
  const { cols, rows } = cut;
  const areaRef = useRef<HTMLDivElement>(null);
  const pan = useRef<{ x: number; y: number } | null>(null); // mouse dragging the empty table
  const pointer = useRef({ x: 0, y: 0 });
  const scroller = useRef(0);
  const [width, setWidth] = useState(0);
  const [vh, setVh] = useState(() => window.innerHeight);
  const [pieces, setPieces] = useState<PieceState[]>(() =>
    // any order, so the heap isn't stacked row by row
    initial.map((p, id) => ({ ...p, id, z: inSlot(p.x, p.y, cut) ? 1 : 2 + ((id * 7919) % initial.length) })),
  );
  const [outlines, setOutlines] = useState(false);
  /** Pieces the other person is holding right now */
  const [held, setHeld] = useState<ReadonlySet<number>>(new Set());
  const zTop = useRef(2 + initial.length);
  const drag = useRef<{ id: number; grabX: number; grabY: number; x: number; y: number; from: { x: number; y: number; placed: boolean }; sent: number } | null>(null);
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

  const cell = CELL;
  const table = tableFor(cols, rows, cut.dump);
  const areaW = (table.right - table.left) * cell;
  const areaH = (table.bottom - table.top) * cell;
  const bx = -table.left * cell;
  const by = -table.top * cell;
  // never past what the server accepts (see move_piece), or the drop would not be saved
  const xMin = Math.max(table.left, -44.9);
  const xMax = Math.min(table.right - 1, 94.9);
  const yMax = Math.min(table.bottom - 1, 149.9);

  const boxH = Math.max(320, vh - (coop ? 235 : 170)); // the rest of the screen
  const whole = width ? Math.min(width / areaW, boxH / areaH, 160 / CELL) : 1; // everything on screen
  // opens showing the whole table; zoom and drag from there
  const { view: viewRef, scale, zoom, fit } = useZoomPan({
    w: areaW,
    h: areaH,
    min: whole,
    ready: width > 0,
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

  // Take the saved state as the truth (except the piece in our hand)
  const syncFromServer = useCallback(() => {
    coop
      ?.refetch()
      .then((g) => {
        if (!g || g.id !== coop.gameId) return;
        const mine = drag.current?.id;
        setPieces((ps) => ps.map((p) => (p.id === mine || !g.pieces[p.id] ? p : { ...p, ...g.pieces[p.id], z: inSlot(g.pieces[p.id].x, g.pieces[p.id].y, cut) ? 1 : p.z })));
      })
      .catch(() => {});
  }, [coop, cut]);

  // Their moves
  useEffect(() => {
    if (!coop) return;
    const freeLater = (id: number) => {
      window.clearTimeout(holdTimers.current.get(id));
      holdTimers.current.set(
        id,
        window.setTimeout(() => {
          setHeld((h) => new Set([...h].filter((n) => n !== id)));
          syncFromServer(); // their drop never arrived: see where the piece really is
        }, HOLD_MS),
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
        setPieces((ps) => ps.map((p) => (p.id === e.piece ? { ...p, z, placed: false } : p)));
        freeLater(e.piece);
      } else if (e.type === 'move') {
        setPieces((ps) => ps.map((p) => (p.id === e.piece ? { ...p, x: e.x, y: e.y, placed: false } : p)));
        freeLater(e.piece);
      } else {
        window.clearTimeout(timers.get(e.piece));
        setHeld((h) => new Set([...h].filter((n) => n !== e.piece)));
        setPieces((ps) =>
          ps.map((p) =>
            p.id === e.piece
              ? { ...p, x: e.x, y: e.y, placed: e.placed, z: inSlot(e.x, e.y, cut) ? 1 : p.z }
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
  }, [coop, cut, syncFromServer]);

  // Coming back to the tab: catch up on anything missed while the phone slept
  useEffect(() => {
    if (!coop) return;
    const onVisible = () => {
      if (document.visibilityState === 'visible') syncFromServer();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [coop, syncFromServer]);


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
    const { x, y, placed } = d.from;
    setPieces((ps) => ps.map((q) => (q.id === d.id ? { ...q, x, y, placed, z: inSlot(x, y, cut) ? 1 : q.z } : q)));
    coop?.send({ type: 'drop', piece: d.id, x, y, placed });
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
    if (!p || done || held.has(p.id)) return; // a finished puzzle stays put
    const rect = areaRef.current!.getBoundingClientRect();
    el.setPointerCapture(e.pointerId);
    pointer.current = { x: e.clientX, y: e.clientY };
    drag.current = {
      id: p.id,
      grabX: ((e.clientX - rect.left) / scale - bx) / cell - p.x,
      grabY: ((e.clientY - rect.top) / scale - by) / cell - p.y,
      from: { x: p.x, y: p.y, placed: p.placed },
      x: p.x,
      y: p.y,
      sent: 0,
    };
    const z = ++zTop.current;
    setPieces((ps) => ps.map((q) => (q.id === p.id ? { ...q, z, placed: false } : q)));
    coop?.send({ type: 'grab', piece: p.id });
    scroller.current = requestAnimationFrame(autoScroll);
  };

  /** Put the held piece under the pointer. */
  const follow = () => {
    const d = drag.current;
    if (!d) return;
    const rect = areaRef.current!.getBoundingClientRect();
    d.x = clamp(((pointer.current.x - rect.left) / scale - bx) / cell - d.grabX, xMin, xMax);
    d.y = clamp(((pointer.current.y - rect.top) / scale - by) / cell - d.grabY, table.top, yMax);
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
    // Dropped over the board: click into the nearest slot if its shape fits (right place or not) and it's free
    const sx = Math.round(d.x) + 0; // + 0 turns -0 into 0
    const sy = Math.round(d.y) + 0;
    const snaps = inSlot(sx, sy, cut) && fits(cut, p.row, p.col, sy, sx) && !pieces.some((q) => q.id !== d.id && q.x === sx && q.y === sy);
    const x = snaps ? sx : d.x;
    const y = snaps ? sy : d.y;
    const placed = snaps && sx === p.col && sy === p.row;
    setPieces((ps) => ps.map((q) => (q.id === d.id ? { ...q, x, y, placed, z: snaps ? 1 : q.z } : q)));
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
      {/* holds its place, so the table doesn't jump when the first scores arrive */}
      {coop && <div className="min-h-[62px]">{stats && <Scoreboard stats={stats} />}</div>}

      <div className="flex items-center justify-end gap-2 mb-2 font-mono text-[11px] tracking-[0.15em]">
        <span className="mr-auto text-ink/50 hidden sm:inline">SCROLL OR PINCH TO ZOOM · DRAG THE TABLE TO MOVE</span>
        <button
          type="button"
          aria-pressed={outlines}
          onClick={() => setOutlines((o) => !o)}
          className={`h-10 px-3 border cursor-pointer ${outlines ? 'bg-ink text-white border-ink' : 'bg-white border-ink/25 hover:border-ink'}`}
        >
          OUTLINES
        </button>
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
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onDoubleClick={(e) => {
          if (!(e.target as HTMLElement).closest('[data-piece]')) zoom(2.5, e.clientX, e.clientY);
        }}
        className="w-full overflow-auto overscroll-contain border border-ink/15 cursor-grab active:cursor-grabbing [scrollbar-width:none]"
        style={{ height: boxH, touchAction: 'pan-x pan-y' }}
      >
        {/* half a box of spare room all round, so the table can be dragged anywhere at any zoom */}
        <div style={{ width: 'max-content', padding: `${boxH / 2}px ${width / 2}px` }}>
        {/* takes up the scaled size, so the box knows how far it can scroll */}
        <div className="overflow-clip" style={{ width: areaW * scale, height: areaH * scale }}>
          <div
            ref={areaRef}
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
              {outlines && (
                <div className="absolute pointer-events-none" style={{ left: bx, top: by }}>
                  <Outlines cut={cut} cell={cell} />
                </div>
              )}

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
                  seated={inSlot(p.x, p.y, cut)}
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
