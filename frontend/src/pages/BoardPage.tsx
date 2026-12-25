import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { usePageTransition } from '../components/transition/context';
import { Surface } from '../features/board/Surface';
import { Toolbar } from '../features/board/Toolbar';
import { useBoard } from '../features/board/useBoard';
import { strokeBox, type Pen, type StrokeDoc } from '../features/board/stroke';
import type { BoardItem } from '../features/board/store';
import { START_INK, type Ink, type Tool } from '../features/board/tools';
import { fitBox, overlaps, unionBox, visibleBox, zoomAt } from '../features/board/view';

const KEYS: Record<string, Tool> = { h: 'hand', m: 'marker', p: 'marker', l: 'highlighter', e: 'eraser' };
const ARROWS: Record<string, [number, number]> = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };

const boxes = (items: BoardItem[]) => items.filter((i) => i.kind === 'stroke').map((i) => strokeBox(i.doc as StrokeDoc));
const pill = 'pointer-events-auto h-10 bg-white rounded-xl shadow-[0_0_0_1px_rgba(0,0,0,0.07),0_3px_12px_rgba(0,0,0,0.1)] flex items-center';
const small = 'h-full px-3 cursor-pointer hover:bg-black/5 first:rounded-l-xl last:rounded-r-xl focus-visible:outline-2 focus-visible:outline-brand-purple';

/** The scrapbook: one endless board for the two of you. */
export const BoardPage: React.FC = () => {
  const { go } = usePageTransition();
  const { board, view, returning } = useBoard();
  const { items, loaded, sync } = useSyncExternalStore(board.subscribe, board.get);
  const percent = useSyncExternalStore(view.subscribe, () => Math.round(view.get().zoom * 100));
  // Panned away into the blank: offer the way back
  const lost = useSyncExternalStore(view.subscribe, () => {
    const seen = visibleBox(view.get(), window.innerWidth, window.innerHeight);
    const all = boxes(items);
    return all.length > 0 && !all.some((b) => overlaps(b, seen));
  });
  const [tool, setTool] = useState<Tool>('marker');
  const [inks, setInks] = useState<Record<Pen, Ink>>(START_INK);

  const fit = () => {
    const all = unionBox(boxes(board.get().items));
    if (all) view.flyTo(fitBox(all, window.innerWidth, window.innerHeight));
  };
  const zoomTo = (zoom: number) => {
    const c = view.get();
    view.flyTo(zoomAt(c, { x: window.innerWidth / 2, y: window.innerHeight / 2 }, zoom / c.zoom));
  };
  const zoomBy = (factor: number) => zoomTo(view.get().zoom * factor);

  // First visit on this device: open on everything drawn so far
  const placed = useRef(returning);
  useEffect(() => {
    if (!loaded || placed.current) return;
    placed.current = true;
    const all = unionBox(boxes(board.get().items));
    if (all) view.set(fitBox(all, window.innerWidth, window.innerHeight));
  }, [loaded, board, view]);

  const onKey = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target instanceof HTMLElement && e.target.closest('input, textarea, [contenteditable="true"]')) return;
    const key = e.key.toLowerCase();
    if (KEYS[key]) setTool(KEYS[key]);
    else if (e.key === '+' || e.key === '=') zoomBy(1.5);
    else if (e.key === '-') zoomBy(1 / 1.5);
    else if (e.key === '0') zoomTo(1);
    else if (e.key === '1') fit();
    else if (ARROWS[e.key]) {
      const [x, y] = ARROWS[e.key];
      const c = view.get();
      view.set({ ...c, x: c.x + x * 60, y: c.y + y * 60 });
    } else return;
    e.preventDefault();
  };
  const keys = useRef(onKey);
  useEffect(() => {
    keys.current = onKey;
  });
  useEffect(() => {
    const listen = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  }, []);

  const status = !loaded && sync === 'failed' ? "Can't load the board" : sync === 'failed' ? 'Not saved yet' : !loaded ? 'Opening…' : sync === 'busy' ? 'Saving…' : 'Saved';

  return (
    <div className="fixed inset-0 overflow-hidden bg-white text-[#1e1e1e] font-outfit text-sm">
      <Surface board={board} view={view} tool={tool} ink={tool === 'highlighter' ? inks.highlighter : inks.marker} />

      <header className="absolute inset-x-3 top-[max(0.75rem,env(safe-area-inset-top))] z-10 flex justify-between pointer-events-none">
        <div className={pill}>
          <button type="button" aria-label="Back home" onClick={() => go('/home', { label: 'Home', code: '00' })} className={small}>
            &larr;
          </button>
          <h1 className="pr-3 font-medium">Scrapbook</h1>
          <span role="status" className={`pr-3 border-l border-black/10 pl-3 ${sync === 'failed' ? 'text-red-700' : 'text-black/55'}`}>
            {status}
          </span>
          {sync === 'failed' && (
            <button type="button" onClick={() => board.refresh()} className={`${small} font-medium border-l border-black/10`}>
              Try again
            </button>
          )}
        </div>
        <div className={`${pill} hidden sm:flex`}>
          <button type="button" aria-label="Zoom out" onClick={() => zoomBy(1 / 1.5)} className={small}>
            &minus;
          </button>
          <button type="button" aria-label="Zoom to 100%" title="Zoom to 100% (0)" onClick={() => zoomTo(1)} className={`${small} w-16 tabular-nums`}>
            {percent}%
          </button>
          <button type="button" aria-label="Zoom in" onClick={() => zoomBy(1.5)} className={small}>
            +
          </button>
          <button type="button" title="Show everything (1)" onClick={fit} className={`${small} border-l border-black/10`}>
            Fit
          </button>
        </div>
        <button type="button" onClick={fit} className={`${pill} px-4 cursor-pointer sm:hidden`}>
          Fit
        </button>
      </header>

      {loaded && lost && (
        <div className="absolute inset-x-0 top-20 z-10 flex justify-center pointer-events-none">
          <button type="button" onClick={fit} className="pointer-events-auto board-pop h-10 px-4 rounded-full bg-brand-purple text-white font-medium cursor-pointer hover:bg-brand-purple-hover">
            Back to the drawings
          </button>
        </div>
      )}

      <Toolbar tool={tool} inks={inks} onTool={setTool} onInk={(pen, patch) => setInks((all) => ({ ...all, [pen]: { ...all[pen], ...patch } }))} />
    </div>
  );
};

export default BoardPage;
