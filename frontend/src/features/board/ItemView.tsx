import React, { memo } from 'react';
import { useMediaUrl } from '../intro/useMediaUrl';
import { TAB_H, type BoxDoc, type Doc, type LineDoc } from './items';
import { edgeOf, PAD, shapePath, tapePaint, wordRoom } from './itemStyle';
import { fitSize } from './measure';
import { HIGHLIGHT_OPACITY, strokePath, type StrokeDoc } from './stroke';
import type { Board } from './store';
import type { Ui } from './ui';
import { Words } from './Words';

interface ItemViewProps {
  id: string;
  kind: string;
  doc: Doc;
  /** The eraser has touched it and will remove it when lifted. */
  fading?: boolean;
  editing?: boolean;
  /** The table cell being typed in. */
  cell?: readonly [number, number];
  /** Just put down: lands with a bounce. */
  fresh?: boolean;
  board: Board;
  ui: Ui;
}

/** One thing on the board, wherever it is and whatever it is. */
export const ItemView: React.FC<ItemViewProps> = memo(({ id, kind, doc, fading = false, editing = false, cell, fresh = false, board, ui }) => {
  if (kind === 'stroke') {
    const s = doc as StrokeDoc;
    return (
      <svg className="absolute w-px h-px overflow-visible" style={{ left: s.x, top: s.y }} aria-hidden="true">
        <path d={strokePath(s)} fill={s.color} opacity={(s.pen === 'highlighter' ? HIGHLIGHT_OPACITY : 1) * (fading ? 0.25 : 1)} />
      </svg>
    );
  }
  if (kind === 'arrow') return <Arrow line={doc as LineDoc} />;
  if (kind === 'tape') {
    const l = doc as LineDoc;
    const paint = tapePaint(l.color, l.size);
    return (
      <div
        className="absolute origin-left"
        style={{
          ...paint,
          opacity: fading ? 0.25 : paint.opacity,
          left: l.x,
          top: l.y - l.size / 2,
          width: Math.hypot(l.dx, l.dy),
          height: l.size,
          transform: `rotate(${Math.atan2(l.dy, l.dx)}rad)`,
        }}
      />
    );
  }

  const b = doc as BoxDoc;
  const words = { id, doc: b, kind, editing, board, ui };
  return (
    <div className="absolute" style={{ left: b.x, top: b.y, width: b.w, height: b.h, transform: b.rot ? `rotate(${b.rot}deg)` : undefined }}>
      <div className={`w-full h-full ${fresh ? 'board-land' : ''}`}>
        {kind === 'note' && (
          <div
            className="w-full h-full overflow-hidden text-[#1e1e1e] shadow-[0_1px_2px_rgba(0,0,0,0.12),0_8px_18px_-6px_rgba(0,0,0,0.25)]"
            style={{ background: b.color, padding: PAD }}
          >
            <Words {...words} size={fitSize(b.text ?? '', b.w, b.h)} placeholder="write something" />
          </div>
        )}
        {kind === 'shape' && <Shape {...words} />}
        {kind === 'text' && (
          <div style={{ color: b.color }}>
            <Words {...words} size={b.size!} placeholder="Type here" />
          </div>
        )}
        {kind === 'section' && <Section {...words} />}
        {kind === 'table' && <Table {...words} cell={cell} />}
        {kind === 'stamp' && (
          <div className="w-full h-full grid place-items-center leading-none" style={{ fontSize: b.w * 0.78, textShadow: '0 0 3px #fff, 0 0 3px #fff, 0 0 3px #fff, 0 3px 6px rgba(0,0,0,0.25)' }}>
            {b.emoji}
          </div>
        )}
        {kind === 'image' && <Picture src={b.src!} />}
      </div>
    </div>
  );
});

type WordyProps = { id: string; doc: BoxDoc; kind: string; editing: boolean; board: Board; ui: Ui };

const Shape: React.FC<WordyProps> = (p) => {
  const { doc: b } = p;
  const { w, h, ...room } = wordRoom[b.shape ?? 'square'];
  const paper = b.color ?? '#fff';
  return (
    <>
      <svg className="absolute inset-0 w-full h-full" aria-hidden="true">
        <path d={shapePath(b.shape ?? 'square', b.w, b.h)} fill={paper} stroke={edgeOf(paper)} strokeWidth="3" strokeLinejoin="round" />
      </svg>
      <div className="absolute flex items-center text-center text-[#1e1e1e]" style={{ ...room, padding: PAD }}>
        <div className="w-full">
          <Words {...p} size={fitSize(b.text ?? '', b.w * w, b.h * h)} placeholder="" className="text-center" />
        </div>
      </div>
    </>
  );
};

const Section: React.FC<WordyProps> = (p) => {
  const paper = p.doc.color ?? '#fff';
  return (
    <>
      <div className="w-full h-full rounded-[4px] border-2" style={{ background: `color-mix(in oklab, ${paper} 38%, white)`, borderColor: `color-mix(in oklab, ${paper} 85%, #1e1e1e)` }} />
      <div
        className={`absolute left-0 rounded-[6px] border-2 px-2.5 max-w-full overflow-hidden ${p.editing ? 'min-w-40' : 'whitespace-nowrap'}`}
        style={{ top: -TAB_H - 4, height: TAB_H, background: paper, borderColor: `color-mix(in oklab, ${paper} 85%, #1e1e1e)` }}
      >
        <Words {...p} size={20} placeholder="Section" className="font-medium text-[#1e1e1e]" />
      </div>
    </>
  );
};

const Table: React.FC<WordyProps & { cell?: readonly [number, number] }> = ({ cell, ...p }) => {
  const { cells = [['']], color = '#fff', w, h } = p.doc;
  const cols = cells[0].length;
  const line = edgeOf(color);
  return (
    <div
      className="w-full h-full grid rounded-[6px] overflow-hidden border-2 bg-white text-[#1e1e1e]"
      style={{ borderColor: line, gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${cells.length}, minmax(0, 1fr))` }}
    >
      {cells.flatMap((row, r) =>
        row.map((text, c) => {
          const here = p.editing && cell?.[0] === r && cell[1] === c;
          return (
            <div
              key={`${r}-${c}`}
              className={`min-w-0 overflow-hidden flex items-center ${here ? 'ring-2 ring-inset ring-brand-purple' : ''}`}
              style={{ padding: PAD, background: r === 0 && cells.length > 1 ? color : undefined, borderTop: r ? `1.5px solid ${line}` : undefined, borderLeft: c ? `1.5px solid ${line}` : undefined }}
            >
              <div className="w-full">
                <Words {...p} cell={[r, c]} editing={here} size={Math.min(20, fitSize(text, w / cols, h / cells.length))} placeholder="" className={r === 0 && cells.length > 1 ? 'font-semibold' : ''} />
              </div>
            </div>
          );
        }),
      )}
    </div>
  );
};

const Arrow: React.FC<{ line: LineDoc }> = ({ line: l }) => {
  const turn = Math.atan2(l.dy, l.dx);
  const head = 7 + l.size * 2.6;
  const barb = (a: number) => `${l.dx - head * Math.cos(turn + a)} ${l.dy - head * Math.sin(turn + a)}`;
  return (
    <svg className="absolute w-px h-px overflow-visible" style={{ left: l.x, top: l.y }} aria-hidden="true">
      <path d={`M0 0L${l.dx} ${l.dy}M${barb(0.5)}L${l.dx} ${l.dy}L${barb(-0.5)}`} fill="none" stroke={l.color} strokeWidth={l.size} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
};

const Picture: React.FC<{ src: string }> = ({ src }) => {
  const url = useMediaUrl(src);
  if (!url) return <div className="w-full h-full rounded-md bg-black/5 animate-pulse" />;
  return <img src={url} alt="" draggable={false} decoding="async" className="block w-full h-full object-fill" />;
};
