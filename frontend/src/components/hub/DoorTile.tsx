import React, { useState } from 'react';
import { usePageTransition } from '../transition/context';
import { preloadRoute } from '../../routes';
import { IconLock } from './icons';

interface DoorTileProps {
  label: string;
  code: string;
  note: string;
  icon: React.ReactNode;
  tilt: number;
  index: number;
  /** Where it leads. None = locked. */
  to?: string;
  /** Something's waiting inside, e.g. "3 NEW". */
  badge?: string;
  /** Someone's in there right now, e.g. "SAUMI IS THERE". Shown with a pulsing dot. */
  live?: string;
  /** The main door: bigger lettering and icon. */
  big?: boolean;
  /** Slide in one after the other (off when a page is folding back into its tile). */
  entrance: boolean;
  className?: string;
}

/** A paper-white menu tile; its page grows out of it. Locked ones are greyed out and shake when tapped. */
export const DoorTile: React.FC<DoorTileProps> = ({ label, code, note, icon, tilt, index, to, badge, live, big, entrance, className = '' }) => {
  const { go } = usePageTransition();
  const [shaking, setShaking] = useState(false);

  const press = (e: React.MouseEvent) => {
    if (to) return go(to, { from: e.currentTarget });
    setShaking(true);
    setTimeout(() => setShaking(false), 400);
  };

  return (
    <button
      type="button"
      data-door={to}
      onPointerEnter={() => to && preloadRoute(to)}
      onClick={press}
      aria-disabled={!to || undefined}
      style={
        {
          '--tilt': `${tilt}deg`,
          animation: shaking ? 'lock-shake 0.4s ease' : entrance ? `tile-in 0.5s var(--ease-snap) ${120 + index * 55}ms both` : undefined,
          transform: `rotate(${tilt}deg)`,
        } as React.CSSProperties
      }
      className={`group relative text-left overflow-hidden border-l-4 transition-[box-shadow,scale,translate] duration-300 ease-snap cursor-pointer focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-brand-purple ${
        to
          ? 'p-4 bg-white border-brand-purple text-ink shadow-[4px_4px_0_rgba(17,17,20,0.12)] hover:-translate-y-0.5 hover:shadow-[6px_6px_0_rgba(97,0,216,0.35)] active:scale-[0.97]'
          : 'px-4 py-3 bg-paper-deep/80 border-ink/20 text-ink/60'
      } ${className}`}
    >
      {/* ghosted icon */}
      <span
        className={`absolute pointer-events-none transition-transform duration-500 ease-snap ${to ? 'group-hover:-translate-x-1.5 group-hover:-translate-y-1.5 group-hover:-rotate-6' : ''} ${
          big ? '-right-3 -bottom-5 w-36 h-36 md:w-60 md:h-60 opacity-[0.1]' : to ? '-right-3 -bottom-3 w-24 h-24 opacity-[0.09]' : 'hidden'
        }`}
      >
        {icon}
      </span>

      {to && <span className="block font-mono text-[11px] tracking-[0.2em] opacity-70">{code}</span>}
      <span className={`block font-display leading-none uppercase tracking-wide ${big ? 'text-[44px] md:text-[72px] mt-1.5' : to ? 'text-[28px] mt-1' : 'text-xl'}`}>{label}</span>
      <span className={`block font-mono text-[11px] leading-snug opacity-75 ${big ? 'mt-2.5 md:text-[13px]' : to ? 'mt-2' : 'mt-1'}`}>{to ? note : 'LOCKED'}</span>

      {live && (
        <span className="absolute top-2.5 right-2.5 bg-friend text-white font-mono text-[11px] font-bold px-2 py-1 flex items-center gap-1.5 animate-fade-in">
          <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
          {live}
        </span>
      )}
      {badge && <span className="absolute top-3 right-3 bg-brand-purple text-white font-mono text-[11px] font-bold px-2 py-1">{badge}</span>}
      {to ? (
        <span className="absolute left-0 right-0 bottom-0 h-[3px] bg-brand-purple origin-left scale-x-[0.25] group-hover:scale-x-100 transition-transform duration-300 ease-snap" />
      ) : (
        <span className="absolute top-3 right-3 w-4 h-4">
          <IconLock />
        </span>
      )}
    </button>
  );
};

export default DoorTile;
