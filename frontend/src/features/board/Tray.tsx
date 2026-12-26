import React from 'react';
import { ArrowIcon, BackIcon, BinIcon, CopyIcon, EraserArt, FrontIcon, HighlighterArt, Icon, MarkerArt, TapeArt } from './art';
import { duplicate } from './gestures';
import { regrid, type BoxDoc, type Doc, type LineDoc } from './items';
import { shapePath } from './itemStyle';
import { textHeight } from './measure';
import type { Board, BoardItem } from './store';
import type { StrokeDoc } from './stroke';
import { COLORS, isDrawing, PAPERS, SHAPES, SIZES, STAMPS, type Inked, type Tool } from './tools';
import type { Ui, UiState } from './ui';

const focus = 'focus-visible:outline-2 focus-visible:outline-brand-purple';
const square = (on: boolean) =>
  `w-9 h-9 shrink-0 grid place-items-center rounded-lg cursor-pointer transition-colors ${focus} ${on ? 'bg-brand-purple/12 text-brand-purple' : 'hover:bg-black/5'}`;

const Bar: React.FC = () => <span aria-hidden="true" className="w-px h-6 mx-1 bg-black/10 shrink-0 max-sm:hidden" />;

const Swatches: React.FC<{ from: typeof COLORS; value?: string; onPick: (hex: string) => void }> = ({ from, value, onPick }) => (
  <div className="flex">
    {from.map((c) => (
      <button key={c.hex} type="button" aria-label={c.name} aria-pressed={value === c.hex} onClick={() => onPick(c.hex)} className={`h-9 w-8 grid place-items-center rounded-lg cursor-pointer ${focus}`}>
        <span
          className="block w-5 h-5 rounded-full transition-transform duration-200 ease-snap hover:scale-115"
          style={{ background: c.hex, boxShadow: `inset 0 0 0 1px rgba(0,0,0,0.12)${value === c.hex ? ', 0 0 0 2px #fff, 0 0 0 4px #1e1e1e' : ''}` }}
        />
      </button>
    ))}
  </div>
);

const Sizes: React.FC<{ of: Inked; value?: number; onPick: (size: number) => void }> = ({ of, value, onPick }) => (
  <div className="flex">
    {SIZES[of].map((s, i) => (
      <button key={s.name} type="button" aria-label={s.name} aria-pressed={value === s.size} onClick={() => onPick(s.size)} className={square(value === s.size)}>
        {of === 'text' ? <span className="font-hand leading-none" style={{ fontSize: 12 + i * 5 }}>A</span> : <span className="block w-5 rounded-full bg-current" style={{ height: i ? 8 : 3 }} />}
      </button>
    ))}
  </div>
);

const DRAWERS: { id: Tool; label: string; art: (s: UiState) => React.ReactNode }[] = [
  { id: 'marker', label: 'Marker (M)', art: (s) => <MarkerArt color={s.inks.marker.color} /> },
  { id: 'highlighter', label: 'Highlighter (L)', art: (s) => <HighlighterArt color={s.inks.highlighter.color} /> },
  { id: 'tape', label: 'Washi tape (W)', art: (s) => <TapeArt color={s.inks.tape.color} /> },
  { id: 'eraser', label: 'Eraser (E)', art: () => <EraserArt /> },
];

/** The small panel above the bar: options for the tool in hand, or for what's selected. */
export const Tray: React.FC<{ board: Board; ui: Ui; state: UiState; picked: BoardItem[] }> = ({ board, ui, state, picked }) => {
  const { tool, inks, papers } = state;
  const ink = (of: Inked) => ({
    sizes: <Sizes of={of} value={inks[of].size} onPick={(size) => ui.set({ inks: { ...inks, [of]: { ...inks[of], size } } })} />,
    colors: <Swatches from={COLORS} value={inks[of].color} onPick={(color) => ui.set({ inks: { ...inks, [of]: { ...inks[of], color } } })} />,
  });
  const paper = (of: keyof UiState['papers']) => <Swatches from={PAPERS} value={papers[of]} onPick={(c) => ui.set({ papers: { ...papers, [of]: c } })} />;

  let inside: React.ReactNode = null;
  if (isDrawing(tool)) {
    inside = (
      <>
        <div className="flex gap-1">
          {DRAWERS.map((d) => (
            <button key={d.id} type="button" aria-label={d.label} title={d.label} aria-pressed={tool === d.id} onClick={() => ui.pick(d.id)} className={`${square(tool === d.id)} overflow-hidden`}>
              <span className="block w-4 h-9 pt-1.5">{d.art(state)}</span>
            </button>
          ))}
        </div>
        {tool !== 'eraser' && (
          <>
            <Bar />
            {ink(tool as Inked).sizes}
            {ink(tool as Inked).colors}
          </>
        )}
      </>
    );
  } else if (tool === 'shape' || tool === 'arrow') {
    inside = (
      <>
        <div className="flex">
          {SHAPES.map((s) => (
            <button key={s.name} type="button" aria-label={s.label} aria-pressed={tool === 'shape' && state.shape === s.name} onClick={() => {
                ui.pick('shape');
                ui.set({ shape: s.name });
              }} className={square(tool === 'shape' && state.shape === s.name)}>
              <Icon d={shapePath(s.name, 24, 24)} />
            </button>
          ))}
          <button type="button" aria-label="Arrow (X)" title="Arrow (X)" aria-pressed={tool === 'arrow'} onClick={() => ui.pick('arrow')} className={square(tool === 'arrow')}>
            <ArrowIcon />
          </button>
        </div>
        <Bar />
        {tool === 'shape' ? paper('shape') : ink('arrow').sizes}
        {tool === 'arrow' && ink('arrow').colors}
      </>
    );
  } else if (tool === 'note' || tool === 'section' || tool === 'table') inside = paper(tool);
  else if (tool === 'text') {
    inside = (
      <>
        {ink('text').sizes}
        <Bar />
        {ink('text').colors}
      </>
    );
  } else if (tool === 'stamp') {
    inside = STAMPS.map((e) => (
      <button key={e} type="button" aria-label={`Stamp ${e}`} aria-pressed={state.stamp === e} onClick={() => ui.set({ stamp: e })} className={`${square(state.stamp === e)} text-2xl leading-none`}>
        {e}
      </button>
    ));
  } else if (tool === 'select' && picked.length && !state.editing) inside = <PickedOptions board={board} ui={ui} picked={picked} />;

  if (!inside) return null;
  return (
    <div
      key={isDrawing(tool) ? 'draw' : tool}
      className="board-pop pointer-events-auto max-w-full flex flex-wrap items-center justify-center gap-y-0.5 p-1.5 bg-white rounded-2xl shadow-[0_0_0_1px_rgba(0,0,0,0.07),0_6px_24px_rgba(0,0,0,0.14)]"
    >
      {inside}
    </div>
  );
};

const PAPER_KINDS = ['note', 'shape', 'section', 'table'];
const INK_KINDS = ['stroke', 'arrow', 'tape', 'text'];

const GridSize: React.FC<{ table: BoxDoc; onChange: (t: BoxDoc) => void }> = ({ table, onChange }) => {
  const rows = table.cells!.length;
  const cols = table.cells![0].length;
  const stepper = (name: string, n: number, set: (n: number) => void) => (
    <span className="flex items-center font-medium">
      <button type="button" aria-label={`One ${name} less`} disabled={n <= 1} onClick={() => set(n - 1)} className={`${square(false)} disabled:opacity-30 disabled:cursor-default`}>
        &minus;
      </button>
      <span className="tabular-nums whitespace-nowrap">
        {n} {name}
        {n > 1 && 's'}
      </span>
      <button type="button" aria-label={`One ${name} more`} disabled={n >= 30} onClick={() => set(n + 1)} className={`${square(false)} disabled:opacity-30 disabled:cursor-default`}>
        +
      </button>
    </span>
  );
  return (
    <>
      {stepper('row', rows, (n) => onChange(regrid(table, n, cols)))}
      {stepper('column', cols, (n) => onChange(regrid(table, rows, n)))}
      <Bar />
    </>
  );
};

const PickedOptions: React.FC<{ board: Board; ui: Ui; picked: BoardItem[] }> = ({ board, ui, picked }) => {
  const every = (kinds: string[]) => picked.every((i) => kinds.includes(i.kind));
  const palette = every(PAPER_KINDS) ? PAPERS : every(INK_KINDS) ? COLORS : null;
  const first = picked[0].doc as { color?: string; size?: number };
  const patch = (fn: (doc: Doc) => Doc) => board.commit(picked.map((i) => ({ id: i.id, item: { ...i, doc: fn(i.doc as Doc) } })));

  const restack = (where: 'front' | 'back') => {
    const all = board.get().items;
    const edge = where === 'front' ? all[all.length - 1].z + 1 : all[0].z - picked.length;
    board.commit(picked.map((i, n) => ({ id: i.id, item: { ...i, z: edge + n } })));
  };
  const actions = [
    { label: 'Bring to front', icon: <FrontIcon />, run: () => restack('front') },
    { label: 'Send to back', icon: <BackIcon />, run: () => restack('back') },
    { label: 'Duplicate', icon: <CopyIcon />, run: () => duplicate(board, ui, picked) },
    {
      label: 'Delete',
      icon: <BinIcon />,
      run: () => {
        board.remove(picked.map((i) => i.id));
        ui.select([]);
      },
    },
  ];

  return (
    <>
      {every(['text']) && (
        <Sizes
          of="text"
          value={first.size}
          onPick={(size) =>
            patch((d) => {
              const t = d as BoxDoc;
              return { ...t, size, h: textHeight(t.text ?? '', t.w, size) };
            })
          }
        />
      )}
      {picked.length === 1 && picked[0].kind === 'table' && <GridSize table={picked[0].doc as BoxDoc} onChange={(t) => patch(() => t)} />}
      {palette && (
        <>
          <Swatches from={palette} value={first.color} onPick={(color) => patch((d) => ({ ...d, color }) as BoxDoc | LineDoc | StrokeDoc)} />
          <Bar />
        </>
      )}
      <div className="flex">
        {actions.map((a) => (
          <button key={a.label} type="button" aria-label={a.label} title={a.label} onClick={a.run} className={square(false)}>
            {a.icon}
          </button>
        ))}
      </div>
    </>
  );
};
