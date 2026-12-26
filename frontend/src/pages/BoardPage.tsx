import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useToast } from '../components/common/Toast';
import { usePageTransition } from '../components/transition/context';
import { RedoIcon, UndoIcon } from '../features/board/art';
import { duplicate } from '../features/board/gestures';
import { boxOf, isKnown, moveDoc, withContents, type Doc } from '../features/board/items';
import { addFiles, addPicture } from '../features/board/pictures';
import type { BoardItem } from '../features/board/store';
import { Surface } from '../features/board/Surface';
import { Toolbar } from '../features/board/Toolbar';
import type { Tool } from '../features/board/tools';
import { useBoard } from '../features/board/useBoard';
import { fitBox, overlaps, toWorld, unionBox, visibleBox, zoomAt, type Point } from '../features/board/view';
import { MediaPicker } from '../features/media/MediaPicker';

const TOOL_KEYS: Record<string, Tool> = {
  v: 'select', h: 'hand', m: 'marker', p: 'marker', l: 'highlighter', w: 'tape', e: 'eraser',
  s: 'note', r: 'shape', x: 'arrow', t: 'text', f: 'section', g: 'table', k: 'stamp',
};
const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

const boxes = (items: BoardItem[]) => items.filter((i) => isKnown(i.kind)).map((i) => boxOf(i.kind, i.doc as Doc));
const typing = (e: Event) => e.target instanceof HTMLElement && !!e.target.closest('input, textarea, [contenteditable="true"], [role="dialog"]');
const middle = (): Point => ({ x: window.innerWidth / 2, y: window.innerHeight / 2 });

const pill = 'pointer-events-auto h-10 bg-white rounded-xl shadow-[0_0_0_1px_rgba(0,0,0,0.07),0_3px_12px_rgba(0,0,0,0.1)] flex items-center';
const small =
  'h-full px-3 grid place-items-center cursor-pointer hover:bg-black/5 first:rounded-l-xl last:rounded-r-xl disabled:opacity-30 disabled:cursor-default disabled:hover:bg-transparent focus-visible:outline-2 focus-visible:outline-brand-purple';

/** The scrapbook: one endless board for the two of you. */
export const BoardPage: React.FC = () => {
  const { go } = usePageTransition();
  const { board, view, ui, live, returning } = useBoard();
  const { friend } = useSyncExternalStore(live.subscribe, live.get);
  const { items, loaded, sync, canUndo, canRedo } = useSyncExternalStore(board.subscribe, board.get);
  const state = useSyncExternalStore(ui.subscribe, ui.get);
  const percent = useSyncExternalStore(view.subscribe, () => Math.round(view.get().zoom * 100));
  const all = useMemo(() => boxes(items), [items]);
  // Panned away into the blank: offer the way back
  const lost = useSyncExternalStore(view.subscribe, () => {
    const seen = visibleBox(view.get(), window.innerWidth, window.innerHeight);
    return all.length > 0 && !all.some((b) => overlaps(b, seen));
  });
  const picked = useMemo(() => items.filter((i) => state.selected.has(i.id)), [items, state.selected]);
  const [pictures, setPictures] = useState(false);
  const { show: toast, node: toastNode } = useToast();

  const fit = () => {
    const box = unionBox(boxes(board.get().items));
    if (box) view.flyTo(fitBox(box, window.innerWidth, window.innerHeight));
  };
  const goToFriend = () => {
    const box = live.theirView();
    if (box) view.flyTo(fitBox(box, window.innerWidth, window.innerHeight, 0));
  };
  const zoomTo = (zoom: number) => {
    const c = view.get();
    view.flyTo(zoomAt(c, middle(), zoom / c.zoom));
  };
  const zoomBy = (factor: number) => zoomTo(view.get().zoom * factor);

  // First visit on this device: open on everything there is so far
  const placed = useRef(returning);
  useEffect(() => {
    if (!loaded || placed.current) return;
    placed.current = true;
    const box = unionBox(boxes(board.get().items));
    if (box) view.set(fitBox(box, window.innerWidth, window.innerHeight));
  }, [loaded, board, view]);

  const bringIn = (files: File[], at: Point) => {
    const images = files.filter((f) => f.type.startsWith('image/'));
    if (!images.length) return;
    toast(images.length > 1 ? 'adding your pictures…' : 'adding your picture…');
    addFiles(board, ui, images, toWorld(view.get(), at)).catch((e) => toast(e instanceof Error ? e.message : "couldn't add that", 'error'));
  };

  const nudge = (x: number, y: number) => {
    const ids = withContents(items, state.selected);
    board.commit(items.filter((i) => ids.has(i.id) && isKnown(i.kind)).map((i) => ({ id: i.id, item: { ...i, doc: moveDoc(i.doc as Doc, x, y) } })));
  };

  const onKey = (e: KeyboardEvent) => {
    if (typing(e) || pictures || e.altKey) return;
    const key = e.key.toLowerCase();
    if (e.ctrlKey || e.metaKey) {
      if (key === 'z') (e.shiftKey ? board.redo : board.undo)();
      else if (key === 'y') board.redo();
      else if (key === 'd') duplicate(board, ui, picked);
      else if (key === 'a') ui.set({ tool: 'select', selected: new Set(items.map((i) => i.id)) });
      else return;
    } else if (TOOL_KEYS[key]) ui.pick(TOOL_KEYS[key]);
    else if (key === 'i') setPictures(true);
    else if (key === 'escape') {
      ui.pick('select');
      ui.select([]);
    } else if (key === 'delete' || key === 'backspace') {
      board.remove(state.selected);
      ui.select([]);
    } else if (key === '+' || key === '=') zoomBy(1.5);
    else if (key === '-') zoomBy(1 / 1.5);
    else if (key === '0') zoomTo(1);
    else if (key === '1') fit();
    else if (ARROWS[e.key]) {
      const [x, y] = ARROWS[e.key];
      const c = view.get();
      if (picked.length) nudge(x * (e.shiftKey ? 20 : 4), y * (e.shiftKey ? 20 : 4));
      else view.set({ ...c, x: c.x - x * 60, y: c.y - y * 60 });
    } else return;
    e.preventDefault();
  };
  const onPaste = (e: ClipboardEvent) => {
    if (typing(e) || pictures || !e.clipboardData) return;
    const text = e.clipboardData.getData('text/plain').trim();
    if (e.clipboardData.files.length) bringIn([...e.clipboardData.files], middle());
    else if (text) {
      const at = toWorld(view.get(), middle());
      const item = board.add('note', { x: at.x - 100, y: at.y - 100, w: 200, h: 200, color: state.papers.note, text: text.slice(0, 5000) });
      ui.set({ tool: 'select', selected: new Set([item.id]), fresh: item.id });
    }
  };
  const latest = useRef({ onKey, onPaste });
  useEffect(() => {
    latest.current = { onKey, onPaste };
  });
  useEffect(() => {
    const key = (e: KeyboardEvent) => latest.current.onKey(e);
    const paste = (e: ClipboardEvent) => latest.current.onPaste(e);
    window.addEventListener('keydown', key);
    window.addEventListener('paste', paste);
    return () => {
      window.removeEventListener('keydown', key);
      window.removeEventListener('paste', paste);
    };
  }, []);

  const status = !loaded && sync === 'failed' ? "Can't load the board" : sync === 'failed' ? 'Not saved yet' : !loaded ? 'Opening…' : sync === 'busy' ? 'Saving…' : 'Saved';

  return (
    <div
      className="fixed inset-0 overflow-hidden bg-white text-[#1e1e1e] font-outfit text-sm"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        bringIn([...e.dataTransfer.files], { x: e.clientX, y: e.clientY });
      }}
    >
      <Surface board={board} view={view} ui={ui} live={live} />

      <header className="absolute inset-x-3 top-[max(0.75rem,env(safe-area-inset-top))] z-10 flex justify-between gap-2 pointer-events-none">
        <div className={pill}>
          <button type="button" aria-label="Back home" onClick={() => go('/home')} className={small}>
            &larr;
          </button>
          <h1 className="pr-3 font-medium">Scrapbook</h1>
          <span role="status" className={`pr-3 border-l border-black/10 pl-3 whitespace-nowrap ${sync === 'failed' ? 'text-red-700' : 'text-black/55'}`}>
            {status}
          </span>
          {sync === 'failed' && (
            <button type="button" onClick={() => board.refresh()} className={`${small} font-medium border-l border-black/10`}>
              Retry
            </button>
          )}
        </div>
        <div className="relative flex gap-2">
          {friend && (
            <button
              type="button"
              onClick={goToFriend}
              title={`See what ${friend.name} sees`}
              className={`${pill} board-pop gap-2 pl-2 pr-3 font-medium cursor-pointer hover:bg-[#f5f5f5] focus-visible:outline-2 focus-visible:outline-brand-purple max-sm:absolute max-sm:right-0 max-sm:top-12`}
            >
              <span aria-hidden="true" className="w-6 h-6 rounded-full bg-friend text-white grid place-items-center text-xs">
                {friend.name.slice(0, 1).toUpperCase()}
              </span>
              <span className="whitespace-nowrap">{friend.name} is here</span>
            </button>
          )}
          <div className={pill}>
            <button type="button" aria-label="Undo" title="Undo (Ctrl Z)" disabled={!canUndo} onClick={board.undo} className={small}>
              <UndoIcon />
            </button>
            <button type="button" aria-label="Redo" title="Redo (Ctrl Shift Z)" disabled={!canRedo} onClick={board.redo} className={small}>
              <RedoIcon />
            </button>
          </div>
          <div className={pill}>
            <button type="button" aria-label="Zoom out" onClick={() => zoomBy(1 / 1.5)} className={`${small} max-sm:hidden`}>
              &minus;
            </button>
            <button type="button" aria-label="Zoom to 100%" title="Zoom to 100% (0)" onClick={() => zoomTo(1)} className={`${small} w-16 tabular-nums max-sm:hidden`}>
              {percent}%
            </button>
            <button type="button" aria-label="Zoom in" onClick={() => zoomBy(1.5)} className={`${small} max-sm:hidden`}>
              +
            </button>
            <button type="button" title="Show everything (1)" onClick={fit} className={`${small} sm:border-l border-black/10 max-sm:rounded-l-xl`}>
              Fit
            </button>
          </div>
        </div>
      </header>

      {loaded && lost && (
        <div className="absolute inset-x-0 top-20 z-10 flex justify-center pointer-events-none">
          <button type="button" onClick={fit} className="pointer-events-auto board-pop h-10 px-4 rounded-full bg-brand-purple text-white font-medium cursor-pointer hover:bg-brand-purple-hover">
            Take me back
          </button>
        </div>
      )}
      {loaded && !items.length && !friend && (
        <p className="absolute inset-x-0 top-[38%] text-center font-hand text-2xl text-black/35 pointer-events-none px-8">all this space is yours. draw, stick, write anything</p>
      )}

      <Toolbar board={board} ui={ui} state={state} picked={picked} onPictures={() => setPictures(true)} />
      {pictures && (
        <MediaPicker
          title="Stick something"
          tabs={['stickers', 'gifs', 'upload', 'link']}
          folder="board"
          onClose={() => setPictures(false)}
          onPick={(m) => {
            setPictures(false);
            const size = m.width && m.height ? { w: m.width, h: m.height } : undefined;
            addPicture(board, ui, m.src, toWorld(view.get(), middle()), size).catch(() => toast("that picture wouldn't open", 'error'));
          }}
        />
      )}
      {toastNode}
    </div>
  );
};

export default BoardPage;
