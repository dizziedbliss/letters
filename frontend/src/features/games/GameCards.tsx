// Each game's card, dressed as itself: the doors on the Games page.

import { Sticker } from './realm/art/Art';
import { PAD, piecePath, type Cut } from './jigsaw';
import './realm/realm.css';
import './pawdo/pawdo.css';

/** Gold & Glory: the realm's night sky, moon and slashes. */
export function RealmCard({ onOpen }: { onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className="realm game-card relative block w-full overflow-hidden text-left px-6 pt-5 pb-6 cursor-pointer">
      <span className="realm-label flex items-center gap-3 opacity-70">
        01 <span className="h-px w-10 bg-current opacity-60" /> Board game for two
      </span>
      <span className="realm-display block text-[52px] mt-3" style={{ textShadow: '0 0 28px rgba(200,168,255,0.75)' }}>
        Gold <span className="text-[var(--realm-pink)]">&amp;</span> Glory
      </span>
      <span className="realm-slashes block h-[7px] w-[110px] mt-1 text-[var(--realm-lilac)]" />
      <span className="realm-serif block italic text-[19px] leading-snug mt-3 max-w-[270px] opacity-85">
        Dice, dungeons and deeds. Whoever owns the realm by dawn owns the story.
      </span>
      <span className="realm-cta inline-block mt-5">Enter the realm →</span>
      <Sticker id="cat-smug" className="absolute right-5 bottom-5 w-14 h-14 rotate-[8deg]" />
    </button>
  );
}

/** Paw-do: a sunny garden, a cat-eared castle and a die. */
export function PawDoCard({ onOpen }: { onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className="pawdo game-card relative flex w-full items-center gap-3 overflow-hidden text-left px-6 py-5 cursor-pointer">
      <span className="flex-1 min-w-0">
        <span className="block text-[13px] font-medium opacity-80">02 &middot; Cat ludo for two</span>
        <span className="block text-[52px] font-bold leading-none mt-1">Paw-do</span>
        <span className="block text-[16px] mt-1.5 leading-snug">Four cats each. Pounce on theirs, bring yours home.</span>
        <span className="paw-btn inline-block mt-4 px-5 py-2 text-[17px]">Play</span>
      </span>
      <svg viewBox="0 0 100 110" className="w-[112px] shrink-0" aria-hidden="true">
        <path d="M20 108V52h60v56z" fill="#fff6e3" />
        <path d="M14 56 50 20l36 36z" fill="#ff7462" />
        <path d="M24 46 20 22l18 12zM76 46l4-24-18 12z" fill="#ff7462" />
        <path d="M40 108V86a10 10 0 0 1 20 0v22z" fill="#6b4a7a" />
        <g transform="translate(30 46) scale(0.62)"><circle cx="32" cy="34" r="22" fill="#fff" /><path d="M13 25 12 6l16 10zM51 25l1-19-16 10z" fill="#fff" /><path d="M22 31q3-5 7 0M35 31q4-5 7 0M26 42q6 6 12 0" fill="none" stroke="#3d2447" strokeWidth="3.5" strokeLinecap="round" /></g>
      </svg>
    </button>
  );
}

// a fixed 2×2 cut, so the card always shows the same four pieces
const CUT: Cut = { cols: 2, rows: 2, h: [[1], [-1]], v: [[-1, 1]], dump: 'below' };
const CELL = 40;
const PIECES = [
  { r: 0, c: 0, fill: '#00D8FF' },
  { r: 0, c: 1, fill: '#ffffff' },
  { r: 1, c: 0, fill: '#ff9ad5' },
  { r: 1, c: 1, fill: '#ffd84d' },
] as const;

/** Jigsaw: a puzzle on the table, one piece still loose until `settled`. `label` says what a tap does. */
export function JigsawCard({ onOpen, label, settled = false }: { onOpen: () => void; label: string; settled?: boolean }) {
  return (
    <button type="button" onClick={onOpen} className="game-card group relative flex w-full items-center gap-3 overflow-hidden text-left bg-brand-purple text-white px-6 py-5 cursor-pointer">
      <span className="flex-1 min-w-0">
        <span className="block font-mono text-[10px] tracking-[0.2em] opacity-75">03 // PHOTO PUZZLE</span>
        <span className="block font-display uppercase text-5xl leading-none mt-2">Jigsaw</span>
        <span className="block font-body italic text-base mt-1.5 opacity-85">Pick a photo and we&rsquo;ll cut it up.</span>
        <span className="inline-block mt-4 bg-white text-ink font-mono text-[11px] tracking-[0.18em] px-3 py-2.5">
          {label} &rarr;
        </span>
      </span>
      <svg viewBox="-8 -8 112 112" className="w-[116px] shrink-0 overflow-visible" aria-hidden="true">
        {PIECES.map(({ r, c, fill }) => {
          const loose = r === 1 && c === 1;
          return (
            <g key={`${r}${c}`} transform={`translate(${c * CELL + (1 - PAD) * CELL * 0.25} ${r * CELL})`}>
              <path
                d={piecePath(CUT, r, c, CELL)}
                transform={`translate(${-PAD * CELL} ${-PAD * CELL})`}
                fill={fill}
                stroke="#111114"
                strokeWidth="1.5"
                className={
                  loose
                    ? `transition-transform duration-500 ease-[var(--ease-snap)] ${settled ? '' : '[transform-box:fill-box] [translate:9px_9px] [rotate:14deg] group-hover:[translate:2px_2px] group-hover:[rotate:3deg]'} [transition-property:translate,rotate]`
                    : undefined
                }
              />
            </g>
          );
        })}
      </svg>
    </button>
  );
}
