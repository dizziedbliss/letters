import { useState, type ReactNode } from 'react';
import { Sticker } from '../realm/art/Art';
import { STICKER_IDS } from '../realm/art/symbols';
import { isOn, setOn, type Channel } from '../sound';
import { HOME } from './board';
import { SEAT_COLORS, SEAT_NAMES } from './colors';
import type { Rules } from './game';

export interface Floater {
  id: number;
  who: number;
  sticker: string;
}

/** A player: their cat, their name, and a pip for each cat that made it home. */
export function Badge({ who, name, cats, active, here, floaters, top = false }: {
  who: number;
  name: string;
  cats: number[];
  active: boolean;
  here: boolean;
  floaters: Floater[];
  /** It sits at the top of the screen, so stickers pop out below it. */
  top?: boolean;
}) {
  const home = cats.filter((p) => p === HOME).length;
  const color = SEAT_COLORS[who];
  return (
    <div
      className={`paw-chip relative flex items-center gap-2 pl-1 pr-4 py-1 transition-transform duration-300 ${active ? 'scale-110' : 'opacity-80'}`}
      style={active ? { borderColor: color } : undefined}
      role="group"
      aria-label={`${name}, ${SEAT_NAMES[who]} cats: ${home} of 4 home${active ? ', their turn' : ''}`}
    >
      <span className="relative grid place-items-center w-11 h-11 rounded-full border-[3px] border-white" style={{ background: color }}>
        <Sticker id={who === 0 ? 'cat-happy' : 'cat-smug'} className="w-8 h-8" />
        {here && <span className="absolute -right-0.5 -bottom-0.5 w-3.5 h-3.5 rounded-full bg-[#3ccf6e] border-2 border-white" role="img" aria-label="Here now" />}
      </span>
      <span className="flex flex-col leading-none gap-1">
        <span className="text-[16px] font-semibold max-w-[96px] truncate">{name}</span>
        <span className="flex gap-1" aria-hidden>
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className="w-2.5 h-2.5 rounded-full" style={{ background: i < home ? color : '#e6d5b2' }} />
          ))}
        </span>
      </span>
      {floaters.filter((f) => f.who === who).map((f) => (
        <Sticker key={f.id} id={f.sticker} className={`paw-float pointer-events-none absolute left-2 w-12 h-12 ${top ? 'top-[64px]' : '-top-3'}`} />
      ))}
    </div>
  );
}

// where the pips sit on each face, as cells of a 3×3 grid
const PIPS: Record<number, number[]> = { 1: [4], 2: [2, 6], 3: [2, 4, 6], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
// each value's place on the cube, and the turn that brings it to the front
const FACES: [number, string, [number, number]][] = [
  [1, 'translateZ(28px)', [0, 0]],
  [6, 'rotateY(180deg) translateZ(28px)', [0, 180]],
  [3, 'rotateY(90deg) translateZ(28px)', [0, -90]],
  [4, 'rotateY(-90deg) translateZ(28px)', [0, 90]],
  [2, 'rotateX(90deg) translateZ(28px)', [-90, 0]],
  [5, 'rotateX(-90deg) translateZ(28px)', [90, 0]],
];

/** The big die button. Every throw spins it a few extra turns on the way to the number. */
export function Die({ dice, color, ready, onRoll }: { dice: { value: number; id: number } | null; color: string; ready: boolean; onRoll: () => void }) {
  const [rx, ry] = FACES.find((f) => f[0] === (dice?.value ?? 1))![2];
  const spins = dice?.id ?? 0;
  return (
    <button
      onClick={onRoll}
      disabled={!ready}
      className={`paw-btn pointer-events-auto grid place-items-center w-[104px] h-[104px] !rounded-[32px] ${ready ? 'paw-ready' : 'cursor-default'}`}
      style={{ ['--paw-btn' as string]: color }}
      aria-label={ready ? 'Roll the die' : dice ? `Die shows ${dice.value}` : 'Die'}
    >
      <span className="paw-die">
        <span className="paw-cube block" style={{ transform: `rotateX(${rx + spins * 720}deg) rotateY(${ry + spins * 360}deg)` }}>
          {FACES.map(([value, place]) => (
            <span key={value} className="paw-face" style={{ transform: place }}>
              {Array.from({ length: 9 }, (_, i) => (
                <span key={i} className={PIPS[value].includes(i) ? 'paw-pip' : ''} />
              ))}
            </span>
          ))}
        </span>
      </span>
    </button>
  );
}

/** The round menu button and what drops from it. */
export function Menu({ onNew, onLeave }: { onNew: () => void; onLeave: () => void }) {
  const [open, setOpen] = useState(false);
  const [sound, setSound] = useState(() => ({ music: isOn('music'), sfx: isOn('sfx') }));
  const flip = (c: Channel) => {
    setOn(c, !sound[c]);
    setSound({ ...sound, [c]: !sound[c] });
  };
  const item = 'flex justify-between gap-6 px-5 py-3 text-[16px] font-medium text-left cursor-pointer active:bg-black/5';
  return (
    <div className="relative">
      <button onClick={() => setOpen((o) => !o)} className="paw-chip pointer-events-auto grid place-items-center w-12 h-12 cursor-pointer" aria-label="Game menu" aria-expanded={open}>
        <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round"><path d="M5 7h14M5 12h14M5 17h14" /></svg>
      </button>
      {open && (
        <div className="paw-card paw-rise pointer-events-auto absolute left-0 top-[62px] z-30 flex flex-col w-[210px] py-2 !rounded-[22px]">
          {([['music', 'Music'], ['sfx', 'Sounds']] as const).map(([c, label]) => (
            <button key={c} className={item} onClick={() => flip(c)} aria-pressed={sound[c]}>
              <span>{label}</span>
              <span className={sound[c] ? 'text-[#2a9d55] font-semibold' : 'opacity-40'}>{sound[c] ? 'On' : 'Off'}</span>
            </button>
          ))}
          <button className={item} onClick={() => { setOpen(false); onNew(); }}>New game</button>
          <button className={item} onClick={onLeave}>Leave</button>
        </div>
      )}
    </div>
  );
}

/** Every sticker, to throw at each other. */
export function Stickers({ onPick, onClose }: { onPick: (id: string) => void; onClose: () => void }) {
  return (
    <div className="pointer-events-auto fixed inset-0 z-30" onClick={onClose}>
      <div className="paw-card paw-rise absolute left-3 right-3 bottom-[148px] mx-auto max-w-[360px] grid grid-cols-5 gap-1 p-3" onClick={(e) => e.stopPropagation()}>
        {STICKER_IDS.map((id) => (
          <button key={id} onClick={() => onPick(id)} className="aspect-square grid place-items-center rounded-2xl cursor-pointer active:scale-90 transition-transform" aria-label={id.replace('cat-', 'Cat ')}>
            <Sticker id={id} className="w-[78%] h-[78%]" />
          </button>
        ))}
      </div>
    </div>
  );
}

function Cover({ children, onClose }: { children: ReactNode; onClose?: () => void }) {
  return (
    <div className="pointer-events-auto fixed inset-0 z-40 grid place-items-center bg-[#2a3d14]/55 px-5" onClick={onClose}>
      <div className="paw-card paw-rise w-full max-w-[360px] max-h-full overflow-y-auto p-5 text-center" onClick={(e) => e.stopPropagation()} role="dialog">
        {children}
      </div>
    </div>
  );
}

const RULES_KEY = 'pawdo-rules';
const lastRules = (): Rules => {
  try {
    return { quick: false, chaos: false, ...JSON.parse(localStorage.getItem(RULES_KEY) ?? '{}') };
  } catch {
    return { quick: false, chaos: false };
  }
};

/** Pick how you'll play, then start. */
export function Setup({ replacing, onStart, onClose }: { replacing: boolean; onStart: (rules: Rules) => Promise<void>; onClose: () => void }) {
  const [rules, setRules] = useState(lastRules);
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle');
  const start = async () => {
    setState('busy');
    localStorage.setItem(RULES_KEY, JSON.stringify(rules));
    try {
      await onStart(rules);
      onClose();
    } catch {
      setState('failed');
    }
  };
  return (
    <Cover onClose={onClose}>
      <h2 className="text-[30px] font-bold leading-none">How do we play?</h2>
      <div className="grid grid-cols-2 gap-3 mt-4">
        {([[false, 'Classic', 'A 6 lets a cat out'], [true, 'Quick', 'One cat starts out. A 1 or 6 lets more']] as const).map(([quick, name, what]) => (
          <button
            key={name}
            onClick={() => setRules({ ...rules, quick })}
            aria-pressed={rules.quick === quick}
            className="paw-btn px-3 py-3 leading-tight"
            style={{ ['--paw-btn' as string]: rules.quick === quick ? '#ffb02e' : '#fff' }}
          >
            <span className="block text-[21px]">{name}</span>
            <span className="block text-[13px] font-normal mt-1 opacity-80">{what}</span>
          </button>
        ))}
      </div>
      <button
        role="switch"
        aria-checked={rules.chaos}
        onClick={() => setRules({ ...rules, chaos: !rules.chaos })}
        className="mt-4 w-full flex items-center gap-3 text-left px-1 py-2 cursor-pointer"
      >
        <span className="flex-1">
          <span className="block text-[19px] font-semibold">Chaos tiles</span>
          <span className="block text-[13px] opacity-70">Arrows zoom ahead, cucumbers scare you back, fish roll again</span>
        </span>
        <span className={`relative w-14 h-8 shrink-0 rounded-full transition-colors ${rules.chaos ? 'bg-[#3ccf6e]' : 'bg-[#d9c8a6]'}`}>
          <span className={`absolute top-1 left-1 w-6 h-6 rounded-full bg-white shadow transition-transform duration-200 ${rules.chaos ? 'translate-x-6' : ''}`} />
        </span>
      </button>
      {replacing && <p className="mt-2 text-[14px] text-[#c2362b] font-medium">This ends the game in progress, for both of you.</p>}
      {state === 'failed' && <p className="mt-2 text-[14px] text-[#c2362b] font-medium">That didn’t reach the table. Try again.</p>}
      <button onClick={start} disabled={state === 'busy'} className="paw-btn w-full mt-4 py-3.5 text-[22px] disabled:opacity-60" style={{ ['--paw-btn' as string]: '#3ccf6e' }}>
        {state === 'busy' ? 'Setting up…' : 'Start'}
      </button>
    </Cover>
  );
}

export function Winner({ who, name, onAgain, onLeave }: { who: number; name: string; onAgain: () => void; onLeave: () => void }) {
  return (
    <Cover>
      <Sticker id="cat-love" className="mx-auto w-24 h-24" />
      <h2 className="text-[34px] font-bold leading-tight mt-2" style={{ color: SEAT_COLORS[who] }}>{name} wins!</h2>
      <p className="text-[16px] opacity-80">Every {SEAT_NAMES[who]} cat is home.</p>
      <button onClick={onAgain} className="paw-btn w-full mt-4 py-3.5 text-[20px]" style={{ ['--paw-btn' as string]: '#3ccf6e' }}>Rematch</button>
      <button onClick={onLeave} className="mt-3 text-[16px] underline underline-offset-4 cursor-pointer">Back to games</button>
    </Cover>
  );
}
