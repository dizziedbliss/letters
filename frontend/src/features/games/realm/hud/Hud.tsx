import { useEffect, useRef, useState } from 'react';
import { REALMS, TILES } from '../board';
import { deedsOf, type LogEntry, type Player, type RealmState } from '../game';
import { Art, Sticker } from '../art/Art';
import { MARKS, QUICK_STICKERS, STICKER_IDS } from '../art/symbols';
import { MiniCard } from './Cards';
import { isOn, setOn, type Channel } from '../../sound';
import { Sheet } from './Sheet';

const num = (n: number) => n.toLocaleString();
const two = (n: number) => String(n).padStart(2, '0');

export interface Floater {
  id: number;
  who: number;
  /** A sticker id such as 'cat-love' (the same id goes over the wire). */
  sticker: string;
}

/** A player in a top corner, as plain floating type. A run of slashes lights up on their turn. */
export function PlayerBadge({ s, who, side, floaters, bubble, here, onOpen }: {
  s: RealmState;
  who: number;
  side: 'left' | 'right';
  floaters: Floater[];
  bubble: string | null;
  /** They have the table open right now. */
  here: boolean;
  onOpen: () => void;
}) {
  const p = s.players[who];
  const active = s.turn === who && s.phase !== 'intro';
  const deeds = deedsOf(s, who).length;
  const right = side === 'right';
  return (
    <button
      onClick={onOpen}
      className={`realm-lift relative flex flex-col min-w-0 transition-opacity duration-300 ${right ? 'items-end text-right' : 'items-start text-left'} ${active || s.phase === 'intro' ? '' : 'opacity-55'}`}
      aria-label={`${p.name}: ${num(p.gold)} gold, ${deeds} deeds${active ? ', their turn' : ''}`}
    >
      <span className="realm-label text-[8px] opacity-60 flex items-center gap-1.5">
        {here && <span className="w-1.5 h-1.5 rounded-full bg-[var(--realm-cyan)] shadow-[0_0_8px_var(--realm-cyan)]" role="img" aria-label="Here now" />}
        {two(who + 1)} · {p.title.split(' ')[1]}
      </span>
      <span className="realm-display text-[34px] mt-1 truncate max-w-[130px]" style={active ? { textShadow: `0 0 22px ${p.color}, 0 0 2px ${p.color}` } : undefined}>
        {p.name}
      </span>
      <span className="realm-slashes h-[6px] w-[64px] mt-1 transition-opacity" style={{ color: p.color, opacity: active ? 1 : 0.22 }} />
      <span className="font-outfit text-[14px] tabular-nums mt-1.5">
        <Art art={MARKS.coin} className="inline-block w-[15px] h-[15px] -mt-0.5 mr-1.5 align-middle" />{num(p.gold)} <span className="realm-label text-[8px] opacity-60">gp</span>
      </span>
      <span className="realm-label text-[8px] opacity-50 mt-0.5">
        {deeds} deed{deeds === 1 ? '' : 's'}{p.pardons ? ` · ${p.pardons} writ` : ''}{p.inDungeon ? ' · jailed' : ''}
      </span>
      {floaters.filter((f) => f.who === who).map((f) => (
        <Sticker key={f.id} id={f.sticker} className={`realm-float pointer-events-none absolute top-[104px] w-9 h-9 ${right ? 'right-2' : 'left-2'}`} />
      ))}
      {bubble && (
        <span
          className={`realm-fade-in realm-glass absolute top-[112px] ${right ? 'right-0 rounded-tr-sm' : 'left-0 rounded-tl-sm'} rounded-2xl max-w-[160px] px-3 py-2 text-[13px] font-outfit leading-snug text-left [text-shadow:none]`}
          style={{ boxShadow: `inset 0 0 0 1px color-mix(in oklab, ${p.color} 45%, transparent)` }}
        >
          {bubble}
        </span>
      )}
    </button>
  );
}

/** Everything a player holds, dropped down from their name. */
export function PlayerSheet({ s, who, onClose, onPick, onTrade }: { s: RealmState; who: number; onClose: () => void; onPick: (tile: number) => void; onTrade?: () => void }) {
  const p: Player = s.players[who];
  const deeds = deedsOf(s, who);
  return (
    <div className="pointer-events-auto fixed inset-0 z-40" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className={`realm-glass realm-fade-in rounded-3xl absolute top-[150px] ${who === 0 ? 'left-3' : 'right-3'} w-[min(88vw,330px)] p-5`}>
        <div className="realm-label opacity-60">{two(who + 1)} ——— {p.title}</div>
        <div className="realm-display text-[46px] mt-2" style={{ textShadow: `0 0 24px ${p.color}` }}>{p.name}</div>
        <div className="realm-slashes h-[6px] w-[80px] mt-1" style={{ color: p.color }} />
        <div className="mt-4 flex items-end gap-5">
          {([['Gold', num(p.gold)], ['Deeds', deeds.length], ['Writs', p.pardons]] as const).map(([k, v]) => (
            <div key={k}>
              <div className="realm-display text-[28px]">{v}</div>
              <div className="realm-label text-[8px] opacity-50 mt-0.5">{k}</div>
            </div>
          ))}
        </div>
        {onTrade && <button className="realm-cta mt-4" onClick={onTrade}>Offer a trade →</button>}
        <div className="realm-label mt-5 mb-1 opacity-50">Holdings</div>
        {deeds.length === 0 && <p className="realm-serif italic text-[17px] opacity-70">No land yet. The realm is wide.</p>}
        <div className="flex flex-col max-h-[34dvh] overflow-y-auto overscroll-contain">
          {deeds.map((i) => (
            <button key={i} onClick={() => onPick(i)} className="flex items-center gap-3 py-2 text-left text-[14px] font-outfit border-b border-white/[0.07] last:border-0">
              <span className="w-1 self-stretch rounded-full" style={{ background: TILES[i].realm ? REALMS[TILES[i].realm!].color : '#8c86b8' }} />
              <span className="flex-1">{TILES[i].name}</span>
              <span className="opacity-40">→</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function useClock(startedAt: number | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  if (!startedAt) return '00:00';
  const sec = Math.max(0, Math.floor((now - startedAt) / 1000));
  const h = Math.floor(sec / 3600);
  const mm = two(Math.floor((sec % 3600) / 60));
  const ss = two(sec % 60);
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** Top middle: round and clock, with a thin line dropping from them. Tap for the menu. */
export function TopCenter({ s, onLeave, onRestart, onTrade, onCall }: {
  s: RealmState;
  onLeave: () => void;
  onRestart: () => void;
  onTrade?: () => void;
  onCall?: () => void;
}) {
  const clock = useClock(s.startedAt);
  const [menu, setMenu] = useState(false);
  const [sound, setSound] = useState(() => ({ music: isOn('music'), sfx: isOn('sfx') }));
  const flip = (c: Channel) => {
    setOn(c, !sound[c]);
    setSound({ ...sound, [c]: !sound[c] });
  };
  return (
    <div className="relative flex flex-col items-center">
      <button onClick={() => setMenu((m) => !m)} className="realm-lift flex flex-col items-center pt-1" aria-label="Game menu">
        <span className="realm-label text-[8px] opacity-60">Round {two(s.round)}</span>
        <span className="font-outfit font-light text-[19px] tracking-[0.22em] tabular-nums mt-1 pl-[0.22em]">{clock}</span>
        <span className="w-px h-8 mt-1.5 bg-gradient-to-b from-[var(--realm-lilac)] to-transparent" />
        <span className="w-1 h-1 bg-[var(--realm-lilac)]" />
      </button>
      {menu && (
        <div className="realm-glass realm-fade-in rounded-2xl absolute top-[86px] z-40 flex flex-col w-[180px] py-2">
          {onTrade && <button className="realm-label text-[9px] text-left px-5 py-3 active:bg-white/5" onClick={() => { setMenu(false); onTrade(); }}>⇄ &nbsp;Trade</button>}
          {onCall && <button className="realm-label text-[9px] text-left px-5 py-3 active:bg-white/5" onClick={() => { setMenu(false); onCall(); }}>⚑ &nbsp;Count the gold</button>}
          {([['music', 'Music'], ['sfx', 'Sounds']] as const).map(([c, label]) => (
            <button key={c} className="realm-label text-[9px] flex justify-between px-5 py-3 active:bg-white/5" onClick={() => flip(c)} aria-pressed={sound[c]}>
              <span>♪ &nbsp;{label}</span>
              <span className={sound[c] ? 'text-[var(--realm-cyan)]' : 'opacity-40'}>{sound[c] ? 'On' : 'Off'}</span>
            </button>
          ))}
          <button className="realm-label text-[9px] text-left px-5 py-3 active:bg-white/5" onClick={() => { setMenu(false); onRestart(); }}>↺ &nbsp;New tale</button>
          <button className="realm-label text-[9px] text-left px-5 py-3 active:bg-white/5" onClick={onLeave}>← &nbsp;Leave table</button>
        </div>
      )}
    </div>
  );
}

/** The dungeon master's account of the last move, set in a storyteller's serif straight over the scene.
 *  When the turn passes, that note goes above, so the move stays readable. */
export function Narration({ turn, lines, onOpen }: { turn?: LogEntry; lines: LogEntry[]; onOpen: () => void }) {
  if (!turn && !lines.length) return null;
  return (
    <button onClick={onOpen} className="realm-lift w-full text-center">
      {turn && <span key={turn.id} className="realm-fade-in realm-label text-[8px] text-[var(--realm-lilac)] block mb-2.5">{turn.text}</span>}
      <span className="realm-label text-[8px] opacity-55 flex items-center justify-center gap-3">
        <span className="h-px w-8 bg-current opacity-60" />The dungeon master<span className="h-px w-8 bg-current opacity-60" />
      </span>
      {lines.map((e, i) => (
        <span key={e.id} className={`realm-fade-in realm-serif italic leading-[1.25] mt-1.5 block ${i < lines.length - 1 ? 'text-[15px] text-white/60' : 'text-[19px]'}`}>
          {e.text}
        </span>
      ))}
    </button>
  );
}

/** Your deeds, stacked in the corner. Swipe to flick through, tap to look closer. */
export function CardFan({ s, who, onOpen }: { s: RealmState; who: number; onOpen: (tile: number) => void }) {
  const deeds = deedsOf(s, who);
  const [at, setAt] = useState(0);
  const start = useRef<number | null>(null);
  const swiped = useRef(false);
  const i = deeds.length ? at % deeds.length : 0;

  if (!deeds.length) {
    return (
      <div className="w-[84px] h-[112px] rounded-md border border-white/15 rotate-[-4deg] grid place-items-center text-center px-2">
        <span className="realm-label text-[7px] opacity-45 leading-[1.8]">Your deeds land here</span>
      </div>
    );
  }
  const order = deeds.map((_, k) => deeds[(i + k) % deeds.length]).slice(0, 3);
  return (
    <div
      className="relative w-[96px] h-[124px] touch-none cursor-pointer"
      onPointerDown={(e) => {
        start.current = e.clientX;
        swiped.current = false;
      }}
      onPointerUp={(e) => {
        const dx = start.current == null ? 0 : e.clientX - start.current;
        start.current = null;
        if (Math.abs(dx) <= 24) return;
        swiped.current = true;
        setAt(dx < 0 ? i + 1 : i - 1 + deeds.length);
      }}
      // open on the click, not the pointerup: opening early let the tap's own click land on the backdrop and shut it
      onClick={() => {
        if (!swiped.current) onOpen(deeds[i]);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') onOpen(deeds[i]);
      }}
      tabIndex={0}
      role="button"
      aria-label={`Your deeds: ${deeds.length}. Swipe to browse, tap to open.`}
    >
      {order.slice().reverse().map((tile, k, arr) => {
        const depth = arr.length - 1 - k;
        return (
          <div key={tile} className="absolute bottom-0 right-0 transition-transform duration-200" style={{ transform: `translate(${-depth * 7}px, ${-depth * 3}px) rotate(${-depth * 6}deg)`, transformOrigin: 'bottom right' }}>
            <MiniCard tile={tile} state={s} />
          </div>
        );
      })}
      <span className="realm-label realm-lift absolute -top-5 right-0 text-[8px] opacity-70">{two(i + 1)} / {two(deeds.length)}</span>
    </div>
  );
}

/** The chat, which is also the story so far: DM lines and your messages in one log. */
export function ChatSheet({ s, log, me, onSend, onClose }: { s: RealmState; log: LogEntry[]; me: number; onSend: (text: string) => void; onClose: () => void }) {
  const [text, setText] = useState('');
  const end = useRef<HTMLDivElement>(null);
  // Braces matter: newer browsers return a promise from scrollIntoView, and an effect may only return a cleanup
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [log.length]);
  const submit = (e: { preventDefault(): void }) => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    onSend(t);
    setText('');
  };
  return (
    <Sheet
      over="03 ——— Tavern talk"
      title="The tale so far"
      onClose={onClose}
      tall
      footer={
        <form onSubmit={submit} className="flex items-end gap-4">
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Say something to the table…"
            maxLength={280}
            enterKeyHint="send"
            className="flex-1 min-w-0 bg-transparent border-b border-white/25 px-0.5 py-2.5 text-[16px] font-outfit outline-none focus:border-[var(--realm-lilac)] select-text placeholder:text-white/35"
          />
          <button className="realm-link text-[var(--realm-lilac)]" disabled={!text.trim()}>Send →</button>
        </form>
      }
    >
      <div className="flex flex-col gap-3 select-text">
        {log.map((e) =>
          e.kind === 'dm' ? (
            <p key={e.id} className="realm-serif italic text-[16px] text-center opacity-60 leading-snug px-4">{e.text}</p>
          ) : (
            <div key={e.id} className={`max-w-[80%] ${e.who === me ? 'self-end text-right' : 'self-start'}`}>
              <div className="realm-label text-[8px] mb-1" style={{ color: s.players[e.who!].color }}>{s.players[e.who!].name}</div>
              <div
                className={`inline-block px-3.5 py-2 text-[14.5px] font-outfit leading-snug text-left break-words rounded-2xl ${e.who === me ? 'rounded-tr-sm' : 'rounded-tl-sm'}`}
                style={{ background: `color-mix(in oklab, ${s.players[e.who!].color} 20%, #15123a)` }}
              >
                {e.text}
              </div>
            </div>
          ),
        )}
        <div ref={end} />
      </div>
    </Sheet>
  );
}

/** Six cat stickers to throw at the table; the paw opens the rest. */
export function ReactionTray({ onReact, onMore, onClose }: { onReact: (id: string) => void; onMore: () => void; onClose: () => void }) {
  return (
    <div className="pointer-events-auto fixed inset-0 z-40" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="realm-glass realm-fade-in absolute left-3 bottom-[96px] flex items-center gap-0.5 p-1.5 rounded-full">
        {QUICK_STICKERS.map((id) => (
          <button key={id} onClick={() => onReact(id)} className="w-11 h-11 grid place-items-center rounded-full active:scale-90 transition-transform" aria-label={id.replace('cat-', 'Cat ')}>
            <Sticker id={id} className="w-8 h-8" />
          </button>
        ))}
        <button onClick={onMore} className="w-11 h-11 grid place-items-center rounded-full opacity-80 active:scale-90 transition-transform" aria-label="More stickers">
          <Sticker id="cat-paw" className="w-7 h-7" />
        </button>
      </div>
    </div>
  );
}

/** Every sticker, as a small sheet from the bottom. */
export function StickerSheet({ onPick, onClose }: { onPick: (id: string) => void; onClose: () => void }) {
  return (
    <Sheet over="04 ——— Cats of the realm" title="Stickers" onClose={onClose}>
      <div className="grid grid-cols-5 gap-2 mx-auto max-w-[420px]">
        {STICKER_IDS.map((id) => (
          <button key={id} onClick={() => onPick(id)} className="aspect-square grid place-items-center rounded-2xl active:scale-90 active:bg-white/10 transition-transform" aria-label={id.replace('cat-', 'Cat ')}>
            <Sticker id={id} className="w-[72%] h-[72%]" />
          </button>
        ))}
      </div>
    </Sheet>
  );
}
