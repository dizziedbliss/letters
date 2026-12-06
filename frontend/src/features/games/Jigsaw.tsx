import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { JigsawGame } from '../../utils/api';
import type { LiveStatus } from '../../lib/live';
import { PAD, trayFor, piecePath, type Cut, type PieceDto } from './jigsaw';
import type { JigsawEvent } from './useJigsawRoom';

interface PieceState extends PieceDto {
  id: number;
  z: number;
}

const SNAP = 0.35;
const MOVE_MS = 50; // how often a drag is sent to the other phone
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
}

interface JigsawProps {
  url: string;
  cut: Cut;
  initial: PieceDto[];
  /** Time already on the clock when this opened (joining a puzzle in progress). */
  elapsedMs?: number;
  coop?: CoopLink;
  /** Connection to the other person's phone (together only) */
  live?: LiveStatus;
  /** Solo only: reshuffle the same photo. */
  onAgain?: () => void;
  onNewPhoto: () => void;
}

export const Jigsaw: React.FC<JigsawProps> = ({ url, cut, initial, elapsedMs = 0, coop, live, onAgain, onNewPhoto }) => {
  const { cols, rows } = cut;
  const areaRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [vh, setVh] = useState(() => window.innerHeight);
  const [pieces, setPieces] = useState<PieceState[]>(() =>
    initial.map((p, id) => ({ ...p, id, z: p.placed ? 1 : 2 })),
  );
  /** Pieces the other person is holding right now */
  const [held, setHeld] = useState<ReadonlySet<number>>(new Set());
  const zTop = useRef(2);
  const drag = useRef<{ id: number; grabX: number; grabY: number; x: number; y: number; sent: number } | null>(null);
  const holdTimers = useRef(new Map<number, number>());
  const [startedAt] = useState(() => Date.now() - elapsedMs);
  const [secs, setSecs] = useState(() => Math.floor(elapsedMs / 1000));
  /** The database's own time for a finished puzzle (both phones show the same one) */
  const [finalMs, setFinalMs] = useState<number | null>(null);

  const placedCount = pieces.filter((p) => p.placed).length;
  const done = placedCount === pieces.length;

  useEffect(() => {
    const el = areaRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    const onResize = () => setVh(window.innerHeight);
    window.addEventListener('resize', onResize);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', onResize);
    };
  }, []);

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

  const tray = trayFor(cols, rows);
  // One cell, in px: as big as fits both the width and what's left of the screen.
  const cell = Math.max(24, Math.floor(Math.min(width / (cols + 0.8), (vh - 150) / (rows + tray + 0.6), 120)));
  const bx = (width - cols * cell) / 2;
  const by = 0.3 * cell;
  const areaH = (rows + tray + 0.6) * cell;
  // never past what the server accepts (see move_piece), or the drop would not be saved
  const xMin = Math.max(-bx / cell, -3.9);
  const xMax = Math.min((width - bx) / cell - 1, 13.9);
  const yMax = Math.min(areaH / cell - 0.3 - 1, 15.9);

  const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

  const down = (e: React.PointerEvent, p: PieceState) => {
    if (p.placed || held.has(p.id)) return;
    const rect = areaRef.current!.getBoundingClientRect();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = {
      id: p.id,
      grabX: (e.clientX - rect.left - bx) / cell - p.x,
      grabY: (e.clientY - rect.top - by) / cell - p.y,
      x: p.x,
      y: p.y,
      sent: 0,
    };
    const z = ++zTop.current;
    setPieces((ps) => ps.map((q) => (q.id === p.id ? { ...q, z } : q)));
    coop?.send({ type: 'grab', piece: p.id });
  };

  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const rect = areaRef.current!.getBoundingClientRect();
    d.x = clamp((e.clientX - rect.left - bx) / cell - d.grabX, xMin, xMax);
    d.y = clamp((e.clientY - rect.top - by) / cell - d.grabY, -0.3, yMax);
    const { id, x, y } = d;
    setPieces((ps) => ps.map((q) => (q.id === id ? { ...q, x, y } : q)));
    if (coop && performance.now() - d.sent > MOVE_MS) {
      d.sent = performance.now();
      coop.send({ type: 'move', piece: id, x, y });
    }
  };

  const up = () => {
    const d = drag.current;
    drag.current = null;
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

  const size = (1 + 2 * PAD) * cell;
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

      <div
        ref={areaRef}
        className="relative w-full select-none"
        style={{ height: areaH, touchAction: 'none' }}
      >
        {width > 0 && (
          <>
            {/* the board: an empty frame, no hint of the picture */}
            <div
              aria-hidden="true"
              className="absolute border-2 border-dashed border-ink/25 bg-white"
              style={{ left: bx, top: by, width: cols * cell, height: rows * cell }}
            />

            {pieces.map((p) => {
              const theirs = held.has(p.id);
              return (
                <div
                  key={p.id}
                  onPointerDown={(e) => down(e, p)}
                  onPointerMove={move}
                  onPointerUp={up}
                  onPointerCancel={up}
                  className={
                    p.placed
                      ? 'absolute pointer-events-none'
                      : theirs
                        ? 'absolute cursor-not-allowed'
                        : 'absolute cursor-grab active:cursor-grabbing'
                  }
                  style={{
                    left: bx + (p.x - PAD) * cell,
                    top: by + (p.y - PAD) * cell,
                    width: size,
                    height: size,
                    zIndex: p.z,
                    transition: p.placed
                      ? 'left 0.12s ease-out, top 0.12s ease-out'
                      : theirs
                        ? 'left 0.06s linear, top 0.06s linear' // smooths their drag between updates
                        : undefined,
                    filter: p.placed
                      ? undefined
                      : theirs
                        ? 'drop-shadow(0 0 5px #00D8FF) drop-shadow(0 2px 3px rgba(0,0,0,0.4))'
                        : 'drop-shadow(0 2px 3px rgba(0,0,0,0.4))',
                  }}
                >
                  <div
                    className="w-full h-full"
                    style={{
                      clipPath: `path('${piecePath(cut, p.row, p.col, cell)}')`,
                      backgroundImage: `url(${url})`,
                      backgroundSize: `${cols * cell}px ${rows * cell}px`,
                      backgroundPosition: `${(PAD - p.col) * cell}px ${(PAD - p.row) * cell}px`,
                    }}
                  />
                </div>
              );
            })}
          </>
        )}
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
