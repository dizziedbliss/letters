import { lazy, Suspense, useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { usePageTransition } from '../components/transition/context';
import { TILES } from '../features/games/realm/board';
import { canBuild, initialState, reduce, type RealmState } from '../features/games/realm/game';
import { drawCard } from '../features/games/realm/lore';
import { Sticker } from '../features/games/realm/art/Art';
import { LoreCardView, SiteCard } from '../features/games/realm/hud/Cards';
import {
  CardFan, ChatSheet, Narration, PlayerBadge, PlayerSheet, ReactionTray, StickerSheet, TopCenter, type Floater,
} from '../features/games/realm/hud/Hud';
import type { Reaction } from '../features/games/realm/scene/Pawn';
import { myName } from '../utils/api';
import '../features/games/realm/realm.css';

// three.js is the big download; it only loads on this page
const RealmScene = lazy(() => import('../features/games/realm/scene/RealmScene').then((m) => ({ default: m.RealmScene })));

const NAMES: [string, string] = ['Max', 'Saumi'];
/** How long the pawn stands on a square before its card slides in. */
const CARD_DELAY = 1100;
const die = () => 1 + Math.floor(Math.random() * 6);

/**
 * Gold & Glory: the realm board game. UI prototype: both seats are played on this phone
 * with a stand-in rules loop; live play between two phones comes with the real engine.
 */
export default function RealmPage() {
  const { go } = usePageTransition();
  const [s, dispatch] = useReducer(reduce, NAMES, initialState);
  const latest = useRef<RealmState>(s);
  useEffect(() => {
    latest.current = s;
  });

  const [me, setMe] = useState(0);
  useEffect(() => {
    myName().then((n) => n && setMe(n.toLowerCase() === NAMES[1].toLowerCase() ? 1 : 0)).catch(() => {});
  }, []);

  const [viewing, setViewing] = useState<number | null>(null);
  const [sheet, setSheet] = useState<number | null>(null);
  const [chat, setChat] = useState(false);
  const [seen, setSeen] = useState(0);
  const [tray, setTray] = useState(false);
  const [allStickers, setAllStickers] = useState(false);
  const [floaters, setFloaters] = useState<Floater[]>([]);
  const [pops, setPops] = useState<[Reaction | null, Reaction | null]>([null, null]);
  const [bubbles, setBubbles] = useState<[string | null, string | null]>([null, null]);
  const nextId = useRef(1);

  const react = useCallback((sticker: string, who: number) => {
    const id = nextId.current++;
    setFloaters((f) => [...f, { id, who, sticker }]);
    setPops((p) => (who === 0 ? [{ id, sticker }, p[1]] : [p[0], { id, sticker }]));
    setTimeout(() => setFloaters((f) => f.filter((x) => x.id !== id)), 1700);
  }, []);

  const say = (text: string) => {
    dispatch({ type: 'chat', who: me, text });
    setBubbles((b) => (me === 0 ? [text, b[1]] : [b[0], text]));
    setTimeout(() => setBubbles((b) => (me === 0 ? [null, b[1]] : [b[0], null])), 3500);
  };

  const onArrived = useCallback(() => {
    const st = latest.current;
    const to = st.path[st.path.length - 1];
    const kind = TILES[to]?.kind;
    dispatch({ type: 'arrived', card: kind === 'fate' || kind === 'bounty' ? drawCard(kind) : undefined });
  }, []);
  const onDiceSettled = useCallback(() => dispatch({ type: 'diceSettled' }), []);
  const onTileTap = useCallback((i: number) => setViewing(i), []);

  const p = s.players[s.turn];
  const unread = chat ? 0 : s.log.length - seen;
  const lastDm = [...s.log].reverse().find((e) => e.kind === 'dm');
  const between = s.phase === 'roll' || s.phase === 'done';

  // A deed or card waits a beat after the pawn lands, so the move reads before the card covers it
  const pendingKey = s.pending ? (s.pending.kind === 'buy' ? `buy-${s.pending.tile}` : `card-${s.pending.card.title}`) : null;
  const [shownKey, setShownKey] = useState<string | null>(null);
  useEffect(() => {
    if (!pendingKey) return;
    const id = setTimeout(() => setShownKey(pendingKey), CARD_DELAY);
    return () => {
      clearTimeout(id);
      setShownKey(null);
    };
  }, [pendingKey]);
  const pendingReady = pendingKey !== null && shownKey === pendingKey;

  return (
    <div className="realm fixed inset-0 overflow-hidden">
      <div className="absolute inset-0">
        <Suspense fallback={<div className="absolute inset-0 grid place-items-center realm-label opacity-50">Raising the realm…</div>}>
          <RealmScene state={s} reactions={pops} onTileTap={onTileTap} onDiceSettled={onDiceSettled} onArrived={onArrived} />
        </Suspense>
      </div>

      {/* All the type and controls live here, so they can scale up together on tablets and laptops */}
      <div className="realm-ui">
        {/* top: the two of you, and the clock between */}
        <div className="absolute inset-x-0 top-0 px-4 pt-[max(14px,env(safe-area-inset-top))] flex items-start justify-between gap-2 pointer-events-none [&>*]:pointer-events-auto">
          <PlayerBadge s={s} who={0} side="left" floaters={floaters} bubble={bubbles[0]} onOpen={() => setSheet(0)} />
          <TopCenter s={s} onLeave={() => go('/games', { label: 'Games', code: '04' })} onRestart={() => window.location.reload()} />
          <PlayerBadge s={s} who={1} side="right" floaters={floaters} bubble={bubbles[1]} onOpen={() => setSheet(1)} />
        </div>

        {/* bottom: the DM's line, then chat · the throw · your deeds */}
        <div className="absolute inset-x-0 bottom-0 px-4 pb-[max(14px,env(safe-area-inset-bottom))] pt-16 bg-gradient-to-t from-[#06061a]/90 via-[#06061a]/50 to-transparent pointer-events-none [&_*]:pointer-events-auto">
          <div className="mb-4 max-w-[520px] mx-auto px-2">
            <Narration entry={lastDm} onOpen={() => { setChat(true); setSeen(s.log.length); }} />
          </div>
          <div className="flex items-end justify-between gap-2">
            <div className="flex flex-col gap-3 w-[84px] realm-lift">
              <button onClick={() => setTray(true)} className="flex items-center gap-2.5 py-1" aria-label="React">
                <Sticker id="cat-happy" className="w-[26px] h-[26px]" />
                <span className="realm-label text-[8px] opacity-70">React</span>
              </button>
              <button onClick={() => { setChat(true); setSeen(s.log.length); }} className="relative flex items-center gap-2.5 py-1" aria-label={unread ? `Chat, ${unread} new` : 'Chat'}>
                <svg viewBox="0 0 24 24" className="w-[22px] h-[22px]" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M4 5h16v11H9l-5 4z" strokeLinejoin="round" /></svg>
                <span className="realm-label text-[8px] opacity-70">Chat</span>
                {unread > 0 && <span className="absolute top-0 left-[16px] w-2 h-2 rounded-full bg-[var(--realm-pink)] shadow-[0_0_10px_var(--realm-pink)]" />}
              </button>
            </div>

            <div className="flex-1 flex flex-col items-center gap-2 pb-1">
              <MainAction s={s} dispatch={dispatch} />
            </div>

            <CardFan s={s} who={s.turn} onOpen={setViewing} />
          </div>
        </div>

        {/* the middle of the screen: whatever card matters right now */}
        {pendingReady && s.pending?.kind === 'buy' && (
          <Overlay>
            <SiteCard tile={s.pending.tile} state={s}>
              <button className="realm-cta realm-cta-ink" disabled={p.gold < TILES[s.pending.tile].price!} onClick={() => dispatch({ type: 'buy' })}>
                Claim it · {TILES[s.pending.tile].price} gp →
              </button>
              <button className="realm-link self-center text-[var(--realm-ink)] border-transparent" onClick={() => dispatch({ type: 'pass' })}>Walk on</button>
            </SiteCard>
          </Overlay>
        )}
        {pendingReady && s.pending?.kind === 'card' && (
          <Overlay>
            <LoreCardView card={s.pending.card}>
              <button className="realm-cta realm-cta-ink" onClick={() => dispatch({ type: 'applyCard' })}>So be it →</button>
            </LoreCardView>
          </Overlay>
        )}
        {viewing != null && !s.pending && (
          <Overlay onClose={() => setViewing(null)}>
            <SiteCard tile={viewing} state={s}>
              {s.holdings[viewing]?.owner === s.turn && TILES[viewing].realm && (
                <button className="realm-cta realm-cta-ink" disabled={!between || !canBuild(s, viewing)} onClick={() => dispatch({ type: 'build', tile: viewing })}>
                  {s.holdings[viewing].towers >= 4 ? 'Raise a keep' : 'Raise a tower'} →
                </button>
              )}
              <button className="realm-link self-center text-[var(--realm-ink)] border-transparent" onClick={() => setViewing(null)}>Close</button>
            </SiteCard>
          </Overlay>
        )}

        {sheet != null && <PlayerSheet s={s} who={sheet} onClose={() => setSheet(null)} onPick={(i) => { setSheet(null); setViewing(i); }} />}
        {chat && <ChatSheet s={s} me={me} onSend={say} onClose={() => { setChat(false); setSeen(s.log.length); }} />}
        {tray && <ReactionTray onReact={(id) => { react(id, me); setTray(false); }} onMore={() => { setTray(false); setAllStickers(true); }} onClose={() => setTray(false)} />}
        {allStickers && (
          <StickerSheet onPick={(id) => { react(id, me); setAllStickers(false); }} onClose={() => setAllStickers(false)} />
        )}
      </div>
    </div>
  );
}

function Overlay({ children, onClose }: { children: React.ReactNode; onClose?: () => void }) {
  return (
    <div className="realm-backdrop-in pointer-events-auto fixed inset-0 z-30 grid place-items-center bg-[#05051a]/55 backdrop-blur-[2px] px-4" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()}>{children}</div>
    </div>
  );
}

/** The big action in the middle of the bottom bar: begin, roll, wait, or end the turn. */
function MainAction({ s, dispatch }: { s: RealmState; dispatch: React.Dispatch<Parameters<typeof reduce>[1]> }) {
  const p = s.players[s.turn];
  if (s.phase === 'intro') {
    return (
      <button onClick={() => dispatch({ type: 'start', now: Date.now() })} className="realm-cta">
        Begin the tale →
      </button>
    );
  }
  if (s.phase === 'roll') {
    return (
      <>
        {p.inDungeon && (
          <button onClick={() => dispatch({ type: 'bail' })} className="realm-link realm-lift text-[var(--realm-text)] !text-[8px]">
            {p.pardons ? 'Show the writ' : 'Bribe the guard · 50 gp'}
          </button>
        )}
        <button onClick={() => dispatch({ type: 'roll', a: die(), b: die() })} className="realm-lift flex flex-col items-center px-4 active:scale-95 transition-transform" aria-label={`Roll for ${p.name}`}>
          <span className="realm-label text-[8px] opacity-70">{p.name}’s turn</span>
          <span className="realm-display text-[58px] tracking-[0.1em] pl-[0.1em] mt-1" style={{ textShadow: `0 0 26px ${p.color}, 0 0 2px ${p.color}` }}>Roll</span>
          <span className="realm-slashes h-[7px] w-[96px]" style={{ color: p.color }} />
        </button>
      </>
    );
  }
  if (s.phase === 'done') {
    return (
      <button onClick={() => dispatch({ type: 'endTurn' })} className="realm-cta">
        End turn →
      </button>
    );
  }
  return (
    <div className="realm-label realm-lift text-[8px] opacity-70 h-[96px] grid place-items-center">
      {s.phase === 'rolling' ? 'The bones tumble…' : s.phase === 'moving' ? `${p.name} travels…` : ''}
    </div>
  );
}
