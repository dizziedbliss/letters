import React from 'react';
import { handlesFor } from './gestures';
import { frameOf, isKnown, type Doc, type LineDoc } from './items';
import type { BoardItem } from './store';

/** On-screen pixels inside the zoomed world. */
const px = (n: number) => `calc(${n}px / var(--zoom))`;
const AT: Record<string, [string, string]> = { nw: ['0%', '0%'], ne: ['100%', '0%'], se: ['100%', '100%'], sw: ['0%', '100%'] };
const CURSOR: Record<string, string> = { nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize', turn: 'grab', from: 'move', to: 'move' };

const Handle: React.FC<{ name: string; left: string; top: string }> = ({ name, left, top }) => (
  // a fingertip-sized target around a small dot
  <span
    data-handle={name}
    className="absolute grid place-items-center pointer-events-auto -translate-x-1/2 -translate-y-1/2"
    style={{ left, top, width: px(30), height: px(30), cursor: CURSOR[name] }}
  >
    <span className="block bg-white border-brand-purple" style={{ width: px(11), height: px(11), borderWidth: px(1.5), borderRadius: name.length === 2 && AT[name] ? px(2) : '50%' }} />
  </span>
);

/** The purple frame around what's selected, with handles when it's just one thing. */
export const Selection: React.FC<{ items: BoardItem[]; docOf: (i: BoardItem) => Doc; typing: boolean }> = ({ items, docOf, typing }) => (
  <>
    {items.filter((i) => isKnown(i.kind)).map((i) => {
      const doc = docOf(i);
      const f = frameOf(i.kind, doc);
      const handles = items.length === 1 && !typing ? handlesFor(i.kind) : [];
      const line = handles.includes('from') ? (doc as LineDoc) : null;
      return (
        <div key={i.id} className="absolute pointer-events-none" style={{ left: f.x, top: f.y, width: f.w, height: f.h, transform: f.rot ? `rotate(${f.rot}deg)` : undefined }}>
          {!line && <div className="absolute inset-0 border-brand-purple border-solid" style={{ borderWidth: px(1.5) }} />}
          {line && (
            <>
              <Handle name="from" left={`${line.x - f.x}px`} top={`${line.y - f.y}px`} />
              <Handle name="to" left={`${line.x + line.dx - f.x}px`} top={`${line.y + line.dy - f.y}px`} />
            </>
          )}
          {handles.filter((h) => AT[h]).map((h) => (
            <Handle key={h} name={h} left={AT[h][0]} top={AT[h][1]} />
          ))}
          {handles.includes('turn') && <Handle name="turn" left="50%" top={px(-26)} />}
        </div>
      );
    })}
  </>
);
