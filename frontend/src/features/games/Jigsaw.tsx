import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PAD, makeCut, piecePath } from './jigsaw';

interface PieceState {
  id: number;
  row: number;
  col: number;
  /** Top-left of its cell, in cells, relative to the board's top-left. Placed = (col, row). */
  x: number;
  y: number;
  placed: boolean;
  z: number;
}

/** Height of the pile area under the board, in cells. */
const TRAY = 2.6;
const SNAP = 0.35;

const fmt = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

interface JigsawProps {
  url: string;
  cols: number;
  rows: number;
  onAgain: () => void;
  onNewPhoto: () => void;
}

export const Jigsaw: React.FC<JigsawProps> = ({ url, cols, rows, onAgain, onNewPhoto }) => {
  const cut = useMemo(() => makeCut(cols, rows), [cols, rows]);
  const areaRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [vh, setVh] = useState(() => window.innerHeight);
  const [pieces, setPieces] = useState<PieceState[]>(() =>
    Array.from({ length: cols * rows }, (_, id) => ({
      id,
      row: Math.floor(id / cols),
      col: id % cols,
      x: -0.2 + Math.random() * (cols - 0.6),
      y: rows + 0.5 + Math.random() * (TRAY - 1.4),
      placed: false,
      z: 2,
    })),
  );
  const zTop = useRef(2);
  const drag = useRef<{ id: number; grabX: number; grabY: number } | null>(null);
  const [startedAt] = useState(() => Date.now());
  const [secs, setSecs] = useState(0);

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

  // One cell, in px: as big as fits both the width and what's left of the screen.
  const cell = Math.max(24, Math.floor(Math.min(width / (cols + 0.8), (vh - 150) / (rows + TRAY + 0.6), 120)));
  const bx = (width - cols * cell) / 2;
  const by = 0.3 * cell;
  const areaH = (rows + TRAY + 0.6) * cell;
  const xMin = -bx / cell;
  const xMax = (width - bx) / cell - 1;
  const yMax = areaH / cell - 0.3 - 1;

  const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

  const down = (e: React.PointerEvent, p: PieceState) => {
    if (p.placed) return;
    const rect = areaRef.current!.getBoundingClientRect();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = {
      id: p.id,
      grabX: (e.clientX - rect.left - bx) / cell - p.x,
      grabY: (e.clientY - rect.top - by) / cell - p.y,
    };
    const z = ++zTop.current;
    setPieces((ps) => ps.map((q) => (q.id === p.id ? { ...q, z } : q)));
  };

  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const rect = areaRef.current!.getBoundingClientRect();
    const x = clamp((e.clientX - rect.left - bx) / cell - d.grabX, xMin, xMax);
    const y = clamp((e.clientY - rect.top - by) / cell - d.grabY, -0.3, yMax);
    setPieces((ps) => ps.map((q) => (q.id === d.id ? { ...q, x, y } : q)));
  };

  const up = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    setPieces((ps) =>
      ps.map((q) => {
        if (q.id !== d.id) return q;
        const close = Math.abs(q.x - q.col) < SNAP && Math.abs(q.y - q.row) < SNAP;
        return close ? { ...q, x: q.col, y: q.row, placed: true, z: 1 } : q;
      }),
    );
  };

  const size = (1 + 2 * PAD) * cell;

  return (
    <div className="w-full">
      <div className="flex items-center justify-between font-mono text-[11px] tracking-[0.18em] text-ink/70 mb-3">
        <span>
          PLACED {placedCount}/{pieces.length}
        </span>
        <span>{fmt(secs)}</span>
      </div>

      <div
        ref={areaRef}
        className="relative w-full select-none"
        style={{ height: areaH, touchAction: 'none' }}
      >
        {width > 0 && (
          <>
            {/* the board: a faint ghost of the picture, so you can see where things go */}
            <div
              aria-hidden="true"
              className="absolute border-2 border-dashed border-ink/25 bg-white"
              style={{
                left: bx,
                top: by,
                width: cols * cell,
                height: rows * cell,
                backgroundImage: `url(${url})`,
                backgroundSize: '100% 100%',
                opacity: 0.22,
              }}
            />

            {pieces.map((p) => (
              <div
                key={p.id}
                onPointerDown={(e) => down(e, p)}
                onPointerMove={move}
                onPointerUp={up}
                onPointerCancel={up}
                className={p.placed ? 'absolute pointer-events-none' : 'absolute cursor-grab active:cursor-grabbing'}
                style={{
                  left: bx + (p.x - PAD) * cell,
                  top: by + (p.y - PAD) * cell,
                  width: size,
                  height: size,
                  zIndex: p.z,
                  transition: p.placed ? 'left 0.12s ease-out, top 0.12s ease-out' : undefined,
                  filter: p.placed ? undefined : 'drop-shadow(0 2px 3px rgba(0,0,0,0.4))',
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
            ))}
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
            <p className="font-mono text-[11px] tracking-[0.3em] text-ink/60">COMPLETE //</p>
            <h2 className="font-display uppercase text-4xl leading-none mt-1">Done in {fmt(secs)}</h2>
            <div className="flex gap-3 mt-5 font-mono text-[11px] tracking-[0.15em]">
              <button
                type="button"
                onClick={onAgain}
                className="flex-1 py-3 bg-brand-purple text-white cursor-pointer hover:bg-brand-purple-hover"
              >
                SHUFFLE AGAIN
              </button>
              <button
                type="button"
                onClick={onNewPhoto}
                className="flex-1 py-3 border border-ink/30 cursor-pointer hover:bg-ink/5"
              >
                NEW PHOTO
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
