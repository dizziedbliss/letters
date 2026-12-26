import React, { useEffect, useRef } from 'react';
import { frameOf, isKnown, type Doc } from './items';
import type { Friend, Live } from './live';
import type { BoardItem } from './store';

/** On-screen pixels inside the zoomed world. */
const px = (n: number) => `calc(${n}px / var(--zoom))`;

/** Frames around what the other person has picked. */
export const FriendSelection: React.FC<{ items: BoardItem[]; docOf: (i: BoardItem) => Doc }> = ({ items, docOf }) => (
  <>
    {items.filter((i) => isKnown(i.kind)).map((i) => {
      const f = frameOf(i.kind, docOf(i));
      return (
        <div
          key={i.id}
          className="absolute border-friend border-solid pointer-events-none"
          style={{ left: f.x, top: f.y, width: f.w, height: f.h, borderWidth: px(1.5), transform: f.rot ? `rotate(${f.rot}deg)` : undefined }}
        />
      );
    })}
  </>
);

/** Their cursor, with their name. Moves without re-rendering. */
export const FriendCursor: React.FC<{ live: Live; friend: Friend }> = ({ live, friend }) => {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const place = () => {
      const { at, resting } = live.pen();
      const s = el.current!.style;
      if (at) s.transform = `translate(${at.x}px, ${at.y}px) scale(calc(1 / var(--zoom)))`;
      s.opacity = at && !resting ? '1' : '0';
    };
    place();
    return live.onPaint(place);
  }, [live]);
  return (
    <div ref={el} className="absolute left-0 top-0 origin-top-left pointer-events-none transition-opacity duration-300" style={{ opacity: 0 }}>
      <svg width="20" height="22" viewBox="0 0 20 22" className="block text-friend drop-shadow-[0_1px_2px_rgba(0,0,0,0.3)]" aria-hidden="true">
        <path d="M2 2l5.2 16 3.3-6.800L17.5 8z" fill="currentColor" stroke="#fff" strokeWidth="1.8" strokeLinejoin="round" />
      </svg>
      <span className="absolute left-4 top-4 px-2 py-0.5 rounded-full rounded-tl-[4px] bg-friend text-white text-[13px] font-medium whitespace-nowrap">{friend.name}</span>
    </div>
  );
};
