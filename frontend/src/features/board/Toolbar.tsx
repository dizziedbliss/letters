import React from 'react';
import { EraserArt, HandIcon, HighlighterArt, MarkerArt, NoteArt, PicturesArt, PointerIcon, SectionIcon, ShapesArt, StampIcon, TableIcon, TapeArt, TextIcon } from './art';
import type { Board, BoardItem } from './store';
import { isDrawing, type Tool } from './tools';
import { Tray } from './Tray';
import type { Ui, UiState } from './ui';

interface ToolbarProps {
  board: Board;
  ui: Ui;
  state: UiState;
  picked: BoardItem[];
  onPictures: () => void;
}

const focus = 'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-purple';

/** The bar at the bottom, laid out like FigJam's: pointer and hand, things that stand up out of it, then the rest. */
export const Toolbar: React.FC<ToolbarProps> = ({ board, ui, state, picked, onPictures }) => {
  const { tool, inks, papers } = state;

  const small = (id: Tool, label: string, icon: React.ReactNode, size: string) => (
    <button
      key={id}
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={tool === id}
      onClick={() => ui.pick(id)}
      className={`${size} grid place-items-center rounded-lg cursor-pointer transition-colors ${focus} ${tool === id ? 'bg-brand-purple text-white' : 'text-[#1e1e1e] hover:bg-black/5'}`}
    >
      {icon}
    </button>
  );

  const standing = (label: string, on: boolean, art: React.ReactNode, onClick: () => void, size: string, up = '-translate-y-4') => (
    <button type="button" aria-label={label} title={label} aria-pressed={on} onClick={onClick} className={`group relative h-full shrink-0 cursor-pointer rounded-xl ${focus} ${size}`}>
      <span className={`absolute inset-x-1 top-0 h-[84px] transition-transform duration-300 ease-snap ${on ? up : 'translate-y-3 group-hover:translate-y-1'}`}>{art}</span>
    </button>
  );

  const pen =
    tool === 'highlighter' ? <HighlighterArt color={inks.highlighter.color} /> : tool === 'tape' ? <TapeArt color={inks.tape.color} /> : tool === 'eraser' ? <EraserArt /> : <MarkerArt color={inks.marker.color} />;

  return (
    <div className="absolute inset-x-0 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-10 flex flex-col items-center gap-5 px-1 sm:px-2 pointer-events-none">
      <Tray board={board} ui={ui} state={state} picked={picked} />
      <div role="toolbar" aria-label="Tools" className="pointer-events-auto flex h-[68px] bg-white rounded-2xl shadow-[0_0_0_1px_rgba(0,0,0,0.07),0_6px_24px_rgba(0,0,0,0.14)]">
        <div className="flex flex-col justify-center gap-0.5 px-1 border-r border-black/8">
          {small('select', 'Select (V)', <PointerIcon />, 'w-9 h-[31px]')}
          {small('hand', 'Move the board (H)', <HandIcon />, 'w-9 h-[31px]')}
        </div>
        {/* room above the bar for things to stand up; cut off at its bottom edge */}
        <div className="flex items-stretch sm:px-2 sm:gap-1 -mt-8 pt-8 overflow-hidden">
          {standing('Draw (M)', isDrawing(tool), pen, () => ui.pick(isDrawing(tool) ? tool : 'marker'), 'w-[9vw] sm:w-[42px]')}
          {standing('Sticky note (S)', tool === 'note', <NoteArt color={papers.note} />, () => ui.pick('note'), 'w-[13.3vw] sm:w-[68px]')}
          <button
            type="button"
            aria-label="Shapes and arrows (R)"
            title="Shapes and arrows (R)"
            aria-pressed={tool === 'shape' || tool === 'arrow'}
            onClick={() => ui.pick('shape')}
            className={`group h-full w-[11.7vw] sm:w-[62px] shrink-0 grid place-items-center cursor-pointer rounded-xl ${focus}`}
          >
            <span className={`block w-[38px] h-[38px] sm:w-[48px] sm:h-[48px] transition-transform duration-300 ease-snap ${tool === 'shape' || tool === 'arrow' ? '-translate-y-1.5 scale-110' : 'group-hover:-translate-y-0.5'}`}>
              <ShapesArt color={papers.shape} />
            </span>
          </button>
        </div>
        <div className="flex items-center sm:px-2 sm:gap-1 border-x border-black/8">
          {small('text', 'Text (T)', <TextIcon />, 'w-[8.9vw] h-11 sm:w-11')}
          {small('section', 'Section (F)', <SectionIcon />, 'w-[8.9vw] h-11 sm:w-11')}
          {small('table', 'Table (G)', <TableIcon />, 'w-[8.9vw] h-11 sm:w-11')}
          {small('stamp', 'Stamp (K)', <StampIcon />, 'w-[8.9vw] h-11 sm:w-11')}
        </div>
        <div className="flex sm:px-2 -mt-8 pt-8 overflow-hidden rounded-br-2xl">
          {standing('Photos, GIFs and stickers (I)', false, <PicturesArt />, onPictures, 'w-[13.3vw] sm:w-[70px]')}
        </div>
      </div>
    </div>
  );
};
