import React from 'react';
import { EraserArt, HandIcon, HighlighterArt, MarkerArt } from './art';
import type { Pen } from './stroke';
import { COLORS, isPen, SIZES, type Ink, type Tool } from './tools';

interface ToolbarProps {
  tool: Tool;
  inks: Record<Pen, Ink>;
  onTool: (t: Tool) => void;
  onInk: (pen: Pen, patch: Partial<Ink>) => void;
}

const card = 'pointer-events-auto bg-white rounded-2xl shadow-[0_0_0_1px_rgba(0,0,0,0.07),0_6px_24px_rgba(0,0,0,0.14)]';
const focus = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-purple';

/** The bar at the bottom. The pens' colours and sizes open in a small tray above it. */
export const Toolbar: React.FC<ToolbarProps> = ({ tool, inks, onTool, onInk }) => {
  const pen = isPen(tool) ? tool : null;
  const standing: { id: Tool; label: string; art: React.ReactNode }[] = [
    { id: 'marker', label: 'Marker (M)', art: <MarkerArt color={inks.marker.color} /> },
    { id: 'highlighter', label: 'Highlighter (L)', art: <HighlighterArt color={inks.highlighter.color} /> },
    { id: 'eraser', label: 'Eraser (E)', art: <EraserArt /> },
  ];

  return (
    <div className="absolute inset-x-0 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-10 flex flex-col items-center gap-5 px-2 pointer-events-none">
      {pen && (
        <div key={pen} className={`${card} board-pop flex items-center gap-0.5 p-1.5 max-w-full`}>
          {SIZES[pen].map((s, i) => (
            <button
              key={s.name}
              type="button"
              aria-label={`${s.name} line`}
              aria-pressed={inks[pen].size === s.size}
              onClick={() => onInk(pen, { size: s.size })}
              className={`w-9 h-9 shrink-0 grid place-items-center rounded-lg cursor-pointer transition-colors ${focus} ${inks[pen].size === s.size ? 'bg-brand-purple/12' : 'hover:bg-black/5'}`}
            >
              <span className="block w-5 rounded-full bg-[#1e1e1e]" style={{ height: i ? 8 : 3 }} />
            </button>
          ))}
          <span aria-hidden="true" className="w-px h-6 mx-1 bg-black/10 shrink-0" />
          {COLORS.map((c) => (
            <button
              key={c.hex}
              type="button"
              aria-label={c.name}
              aria-pressed={inks[pen].color === c.hex}
              onClick={() => onInk(pen, { color: c.hex })}
              className={`h-9 w-8 min-w-0 shrink grid place-items-center rounded-lg cursor-pointer ${focus}`}
            >
              <span
                className="block w-5 h-5 rounded-full transition-[box-shadow,transform] duration-200 ease-snap hover:scale-110"
                style={{ background: c.hex, boxShadow: inks[pen].color === c.hex ? `0 0 0 2px #fff, 0 0 0 4px ${c.hex}` : 'inset 0 0 0 1px rgba(0,0,0,0.1)' }}
              />
            </button>
          ))}
        </div>
      )}

      <div role="toolbar" aria-label="Tools" className={`${card} flex items-stretch h-[68px]`}>
        <div className="flex items-center px-2 border-r border-black/8">
          <button
            type="button"
            aria-label="Move the board (H)"
            title="Move the board (H)"
            aria-pressed={tool === 'hand'}
            onClick={() => onTool('hand')}
            className={`w-11 h-11 grid place-items-center rounded-xl cursor-pointer transition-colors ${focus} ${tool === 'hand' ? 'bg-brand-purple text-white' : 'text-[#1e1e1e] hover:bg-black/5'}`}
          >
            <HandIcon />
          </button>
        </div>
        {/* room above the bar for the picked pen to stand up; cut off at the bar's bottom edge */}
        <div className="relative flex px-2 -mt-8 pt-8 overflow-hidden rounded-br-2xl">
          {standing.map((t) => (
            <button
              key={t.id}
              type="button"
              aria-label={t.label}
              title={t.label}
              aria-pressed={tool === t.id}
              onClick={() => onTool(t.id)}
              className={`group relative w-14 h-full cursor-pointer rounded-xl ${focus} focus-visible:-outline-offset-2`}
            >
              <span
                className={`absolute left-1/2 -ml-[17px] top-0 w-[34px] h-[84px] transition-transform duration-300 ease-snap ${
                  tool === t.id ? '-translate-y-4' : 'translate-y-3 group-hover:translate-y-1'
                }`}
              >
                {t.art}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
