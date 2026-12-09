import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePageTransition } from '../components/transition/context';
import { THROW_SECONDS, TILES } from '../features/games/realm/board';
import { recap, siteActions, winnerOf, type RealmState } from '../features/games/realm/game';
import { useRealmGame } from '../features/games/realm/useRealmGame';
import { GameCommandType, PendingDecisionType, PropertyAction } from '../features/games/realm/engine/types/game.enums';
import type { RuntimeGameCommand } from '../features/games/realm/engine/types/game.interfaces';
import { Sticker } from '../features/games/realm/art/Art';
import { LoreCardView, SiteCard } from '../features/games/realm/hud/Cards';
import {
  CardFan, ChatSheet, Narration, PlayerBadge, PlayerSheet, ReactionTray, StickerSheet, TopCenter, type Floater,
} from '../features/games/realm/hud/Hud';
import { AuctionSheet, CallSheet, DebtSheet, OfferSheet, PlaceSheet, TradeSheet, WinScreen } from '../features/games/realm/hud/Rules';
import { Intro } from '../features/games/realm/hud/Intro';
import { SetupSheet } from '../features/games/realm/hud/Setup';
import { Overlay } from '../features/games/realm/hud/Sheet';
import { rulesOf } from '../features/games/realm/engine/rules/houseRules';
import { openAudio, playCoin, playDice } from '../features/games/sound';
import type { Reaction } from '../features/games/realm/scene/Pawn';
import { myName } from '../utils/api';
import '../features/games/realm/realm.css';

// three.js is the big download; it only loads on this page
const RealmScene = lazy(() => import('../features/games/realm/scene/RealmScene').then((m) => ({ default: m.RealmScene })));

/** How long the pawn stands on a square before its card slides in. */
const CARD_DELAY = 900;
const die = () => 1 + (crypto.getRandomValues(new Uint32Array(1))[0] % 6);
/** A small tap in the hand. Browsers refuse it until the page has been touched. */
const buzz = (ms: number | number[]) => {
  if (navigator.userActivation?.hasBeenActive !== false) navigator.vibrate?.(ms);
};

/** Gold & Glory: the realm board game, played by the two of you from your own phones. */
export default function RealmPage() {
  const { go } = usePageTransition();
  const [name, setName] = useState<string | null>(null);
  useEffect(() => {
    myName().then(setName).catch(() => {});
  }, []);

  const [floaters, setFloaters] = useState<Floater[]>([]);
  const [pops, setPops] = useState<[Reaction | null, Reaction | null]>([null, null]);
  const nextId = useRef(1);
  const showReaction = useCallback((sticker: string, who: number) => {
    const id = nextId.current++;
    setFloaters((f) => [...f, { id, who, sticker }]);
    setPops((p) => (who === 0 ? [{ id, sticker }, p[1]] : [p[0], { id, sticker }]));
    window.setTimeout(() => setFloaters((f) => f.filter((x) => x.id !== id)), 1700);
  }, []);

  const game = useRealmGame(name, showReaction);
  useEffect(() => openAudio(), []);
  const [setup, setSetup] = useState(false); // the start screen's house rules
  const leave = () => go('/games', { label: 'Games', code: '04' });

  if (!game.state) {
    return (
      <div className="realm fixed inset-0 grid place-items-center text-center px-6">
        {game.mode === 'loading' ? (
          <p className="realm-label opacity-60">Raising the realm…</p>
        ) : game.mode === 'error' ? (
          <div className="flex flex-col items-center gap-4">
            <Sticker id="cat-cry" className="w-16 h-16" />
            <p className="realm-serif italic text-[20px]">The road to the tavern is blocked.</p>
            <button className="realm-cta" onClick={game.retry}>Try again →</button>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-4">
            <Sticker id="cat-happy" className="w-20 h-20" />
            <h1 className="realm-display text-[62px]">Gold &amp; Glory</h1>
            <p className="realm-serif italic text-[20px] opacity-80">Two adventurers, one realm, and every coin in it.</p>
            <button className="realm-cta" onClick={() => setSetup(true)}>Begin the tale →</button>
            <button className="realm-link text-[var(--realm-text)]" onClick={leave}>Back to games</button>
          </div>
        )}
        {setup && <SetupSheet replacing={false} onBegin={game.begin} onClose={() => setSetup(false)} />}
      </div>
    );
  }
  return <Table game={game} s={game.state} floaters={floaters} pops={pops} leave={leave} />;
}

function Table({ game, s, floaters, pops, leave }: {
  game: ReturnType<typeof useRealmGame>;
  s: RealmState;
  floaters: Floater[];
  pops: [Reaction | null, Reaction | null];
  leave: () => void;
}) {
  const { seat, act, chat, mode } = game;
  const mine = s.actor === seat;
  const them = 1 - seat;
  const send = useCallback((command: RuntimeGameCommand) => {
    buzz(12);
    act({ type: 'command', command });
  }, [act]);

  const [viewing, setViewing] = useState<number | null>(null);
  const [sheet, setSheet] = useState<number | null>(null);
  const [chatOpen, setChat] = useState(false);
  const [seenAt, setSeenAt] = useState(() => Date.now());
  const [tray, setTray] = useState(false);
  const [allStickers, setAllStickers] = useState(false);
  const [trading, setTrading] = useState(false);
  const [restarting, setRestarting] = useState(false);
  // the opening story plays once per tale on each phone, before anyone has thrown
  const [toldAt, setToldAt] = useState(() => localStorage.getItem('realm-intro'));
  const touring = s.startedAt !== null && s.dice === null && s.call === null && toldAt !== String(s.startedAt);
  const endIntro = () => {
    localStorage.setItem('realm-intro', String(s.startedAt));
    setToldAt(String(s.startedAt));
  };

  // both phones hear the throw, and coin whenever a purse changes
  useEffect(() => {
    if (s.phase === 'rolling') playDice(THROW_SECONDS);
  }, [s.phase]);
  const purses = `${s.players[0].gold}:${s.players[1].gold}`;
  const heard = useRef({ purses, tale: s.startedAt });
  useEffect(() => {
    if (heard.current.purses !== purses && heard.current.tale === s.startedAt) playCoin();
    heard.current = { purses, tale: s.startedAt };
  }, [purses, s.startedAt]);

  const onArrived = useCallback(() => act({ type: 'arrived' }), [act]);
  const onDiceSettled = useCallback(() => {
    buzz(18);
    act({ type: 'diceSettled' });
  }, [act]);
  const onTileTap = useCallback((i: number) => setViewing(i), []);

  // narration and chat read as one story, in the order things were said
  const log = useMemo(() => [...s.log, ...chat].sort((a, b) => a.at - b.at), [s.log, chat]);
  const unread = chatOpen ? 0 : chat.filter((c) => c.who !== seat && c.at > seenAt).length;
  const story = recap(s.log);
  const lastDm = story.turn ?? story.lines[story.lines.length - 1];
  const openChat = () => { setChat(true); setSeenAt(Date.now()); };

  // a fresh message pops up under whoever said it
  const lastChat = chat[chat.length - 1];
  const [quietId, setQuietId] = useState(lastChat?.id);
  useEffect(() => {
    if (!lastChat || lastChat.id === quietId) return;
    const id = window.setTimeout(() => setQuietId(lastChat.id), 3500);
    return () => window.clearTimeout(id);
  }, [lastChat, quietId]);
  const bubble = (who: number) => (lastChat && lastChat.id !== quietId && lastChat.who === who ? lastChat.text : null);

  // the table is now waiting for you
  const myMove = mine && !s.held && (s.phase === 'roll' || s.phase === 'auction' || s.phase === 'trade' || s.phase === 'debt');
  useEffect(() => {
    if (myMove) buzz([30, 60, 30]);
  }, [myMove]);

  // A deed, card or decision waits a beat after the pawn lands, so the move reads before it's covered
  const gate = s.pending
    ? s.pending.kind === 'buy' ? `buy-${s.pending.tile}` : `card-${s.pending.card.id}`
    : s.phase === 'debt' || s.phase === 'over' ? s.phase : null;
  const [shown, setShown] = useState<string | null>(null);
  useEffect(() => {
    if (!gate) return;
    const id = window.setTimeout(() => setShown(gate), CARD_DELAY);
    return () => {
      window.clearTimeout(id);
      setShown(null);
    };
  }, [gate]);
  const ready = gate !== null && shown === gate;

  const canTrade = s.turn === seat && (s.phase === 'roll' || s.phase === 'done') && s.call === null;
  const winner = winnerOf(s);
  const blockedBySheet = s.call !== null || s.phase === 'auction' || s.phase === 'trade' || s.phase === 'place' || s.phase === 'debt';
  const scene = { state: s, reactions: pops, onTileTap, onDiceSettled, onArrived };

  return (
    <div className="realm fixed inset-0 overflow-hidden">
      <div className="absolute inset-0">
        <Suspense fallback={<div className="absolute inset-0 grid place-items-center realm-label opacity-50">Raising the realm…</div>}>
          <RealmScene {...scene} touring={touring} />
        </Suspense>
      </div>

      {/* All the type and controls live here, so they can scale up together on tablets and laptops */}
      <div className="realm-ui">
        {/* top: the two of you, and the clock between */}
        <div className="absolute inset-x-0 top-0 px-4 pt-[max(14px,env(safe-area-inset-top))] flex items-start justify-between gap-2 pointer-events-none [&>*]:pointer-events-auto">
          <PlayerBadge s={s} who={0} side="left" floaters={floaters} bubble={bubble(0)} here={seat !== 0 && !!game.partner} onOpen={() => setSheet(0)} />
          <TopCenter
            s={s}
            onLeave={leave}
            onRestart={() => setRestarting(true)}
            onTrade={canTrade ? () => setTrading(true) : undefined}
            onCall={s.call === null && winner === null ? () => act({ type: 'call', by: seat }) : undefined}
          />
          <PlayerBadge s={s} who={1} side="right" floaters={floaters} bubble={bubble(1)} here={seat !== 1 && !!game.partner} onOpen={() => setSheet(1)} />
        </div>

        {(game.notice || mode === 'local') && (
          <p className="realm-label realm-lift absolute inset-x-0 top-[132px] text-center text-[8px] text-[var(--realm-pink)] px-6 pointer-events-none">
            {game.notice ?? 'Playing on this phone only'}
          </p>
        )}

        {/* bottom: the DM's line, then chat · the throw · your deeds */}
        <div className="absolute inset-x-0 bottom-0 px-4 pb-[max(14px,env(safe-area-inset-bottom))] pt-16 bg-gradient-to-t from-[#06061a]/90 via-[#06061a]/50 to-transparent pointer-events-none [&_button]:pointer-events-auto [&_[role=button]]:pointer-events-auto" style={touring ? { visibility: 'hidden' } : undefined}>
          <div className="mb-7 max-w-[520px] mx-auto px-2">
            <Narration {...story} onOpen={openChat} />
          </div>
          <div className="flex items-end justify-between gap-2">
            <div className="flex flex-col gap-3 w-[84px] realm-lift">
              <button onClick={() => setTray(true)} className="flex items-center gap-2.5 py-1" aria-label="React">
                <Sticker id="cat-happy" className="w-[26px] h-[26px]" />
                <span className="realm-label text-[8px] opacity-70">React</span>
              </button>
              <button onClick={openChat} className="relative flex items-center gap-2.5 py-1" aria-label={unread ? `Chat, ${unread} new` : 'Chat'}>
                <svg viewBox="0 0 24 24" className="w-[22px] h-[22px]" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M4 5h16v11H9l-5 4z" strokeLinejoin="round" /></svg>
                <span className="realm-label text-[8px] opacity-70">Chat</span>
                {unread > 0 && <span className="absolute top-0 left-[16px] w-2 h-2 rounded-full bg-[var(--realm-pink)] shadow-[0_0_10px_var(--realm-pink)]" />}
              </button>
            </div>

            <div className="flex-1 flex flex-col items-center gap-2 pb-1">
              <MainAction s={s} mine={mine} send={send} act={act} />
            </div>

            <CardFan s={s} who={seat} onOpen={setViewing} />
          </div>
        </div>

        {/* the middle of the screen: whatever card matters right now */}
        {ready && mine && s.pending?.kind === 'buy' && s.call === null && (
          <Overlay>
            <SiteCard tile={s.pending.tile} state={s}>
              <button className="realm-cta realm-cta-ink" disabled={s.players[seat].gold < TILES[s.pending.tile].price!} onClick={() => send({ type: GameCommandType.BuyLandedAsset })}>
                Claim it · {TILES[s.pending.tile].price} gp →
              </button>
              <button className="realm-link self-center text-[var(--realm-ink)] border-transparent" onClick={() => send({ type: GameCommandType.DeclineLandedAsset })}>Send it to auction</button>
            </SiteCard>
          </Overlay>
        )}
        {ready && mine && s.pending?.kind === 'card' && s.call === null && (
          <Overlay>
            <LoreCardView card={s.pending.card}>
              <button className="realm-cta realm-cta-ink" onClick={() => { buzz(12); act({ type: 'applyCard' }); }}>So be it →</button>
            </LoreCardView>
          </Overlay>
        )}
        {viewing != null && !(mine && s.pending) && !blockedBySheet && (
          <Overlay onClose={() => setViewing(null)}>
            <SiteCard tile={viewing} state={s}>
              <SiteActions s={s} tile={viewing} seat={seat} send={send} />
              <button className="realm-link self-center text-[var(--realm-ink)] border-transparent" onClick={() => setViewing(null)}>Close</button>
            </SiteCard>
          </Overlay>
        )}

        {s.call !== null ? (
          <CallSheet s={s} seat={seat} onAnswer={(agree) => act({ type: 'answerCall', agree })} />
        ) : !s.held && (
          <>
            {s.phase === 'auction' && <AuctionSheet s={s} seat={seat} send={send} />}
            {ready && s.phase === 'debt' && <DebtSheet s={s} seat={seat} send={send} />}
            {s.phase === 'trade' && <OfferSheet s={s} seat={seat} send={send} />}
            {s.phase === 'place' && <PlaceSheet s={s} seat={seat} send={send} />}
          </>
        )}
        {trading && canTrade && <TradeSheet s={s} seat={seat} send={send} onClose={() => setTrading(false)} />}

        {sheet != null && (
          <PlayerSheet
            s={s}
            who={sheet}
            onClose={() => setSheet(null)}
            onPick={(i) => { setSheet(null); setViewing(i); }}
            onTrade={sheet === them && canTrade ? () => { setSheet(null); setTrading(true); } : undefined}
          />
        )}
        {chatOpen && <ChatSheet s={s} log={log} me={seat} onSend={game.say} onClose={() => { setChat(false); setSeenAt(Date.now()); }} />}
        {tray && <ReactionTray onReact={(id) => { game.sendReaction(id); setTray(false); }} onMore={() => { setTray(false); setAllStickers(true); }} onClose={() => setTray(false)} />}
        {allStickers && <StickerSheet onPick={(id) => { game.sendReaction(id); setAllStickers(false); }} onClose={() => setAllStickers(false)} />}

        {touring && <Intro names={[s.players[0].name, s.players[1].name]} onDone={endIntro} />}

        {ready && winner !== null && (
          <WinScreen s={s} winner={winner} epilogue={lastDm?.text ?? ''} onAgain={() => setRestarting(true)} onLeave={leave} />
        )}
        {restarting && <SetupSheet replacing={winner === null} onBegin={game.begin} onClose={() => setRestarting(false)} />}
      </div>
    </div>
  );
}

const ACTION_LABEL: Record<PropertyAction, (tile: number, towers: number) => string> = {
  [PropertyAction.Build]: (_, towers) => (towers >= 4 ? 'Raise a keep' : 'Raise a tower'),
  [PropertyAction.Sell]: (_, towers) => (towers === 5 ? 'Sell the keep' : 'Sell a tower'),
  [PropertyAction.Mortgage]: (tile) => `Mortgage · +${Math.floor(TILES[tile].price! / 2)} gp`,
  [PropertyAction.Redeem]: (tile) => `Redeem · ${Math.ceil(Math.floor(TILES[tile].price! / 2) * 1.1)} gp`,
};

/** Build, sell, mortgage and redeem, on a deed you hold. Only what's possible shows, plus why you can't build. */
function SiteActions({ s, tile, seat, send }: { s: RealmState; tile: number; seat: number; send: (c: RuntimeGameCommand) => void }) {
  const towers = s.holdings[tile]?.towers ?? 0;
  const actions = siteActions(s, tile, seat);
  const spaceId = s.engine.board[tile].id;
  const build = actions.find((a) => a.action === PropertyAction.Build);
  return (
    <>
      {actions.filter((a) => a.isEnabled).map((a) => (
        <button key={a.action} className="realm-cta realm-cta-ink" onClick={() => send({ type: a.command, spaceId } as RuntimeGameCommand)}>
          {ACTION_LABEL[a.action](tile, towers)} →
        </button>
      ))}
      {TILES[tile].realm && build && !build.isEnabled && towers < 5 && (
        <p className="realm-label text-[7px] opacity-60 text-center leading-relaxed">{build.disabledReason.replace('color set', 'realm')}</p>
      )}
    </>
  );
}

/** The big action in the middle of the bottom bar: roll, end the turn, or wait for them. */
function MainAction({ s, mine, send, act }: {
  s: RealmState;
  mine: boolean;
  send: (c: RuntimeGameCommand) => void;
  act: ReturnType<typeof useRealmGame>['act'];
}) {
  const p = s.players[s.turn];
  const quiet = (text: string) => <div className="realm-label realm-lift text-[8px] opacity-70 h-[96px] grid place-items-center text-center leading-[2]">{text}</div>;

  if (s.phase === 'rolling') return quiet('The bones tumble…');
  if (s.phase === 'moving') return quiet(`${p.name} travels…`);
  if (s.phase === 'over') return quiet('The tale is told');
  if (s.phase === 'intro') return <button onClick={() => act({ type: 'start', now: Date.now() })} className="realm-cta">Begin the tale →</button>;
  if (!mine) {
    const debt = s.engine.pendingDecision.type === PendingDecisionType.AssetLiquidation;
    return quiet(`${s.players[s.actor].name} ${debt ? 'is raising gold' : s.phase === 'roll' || s.phase === 'done' ? 'is playing' : 'is deciding'}…`);
  }
  if (s.phase === 'roll') {
    return (
      <>
        {p.inDungeon && (
          <button
            onClick={() => send({ type: p.pardons ? GameCommandType.UseJailFreeCard : GameCommandType.PayJailFine })}
            className="realm-link realm-lift text-[var(--realm-text)] !text-[8px]"
          >
            {p.pardons ? 'Show the writ' : `Bribe the guard · ${rulesOf(s.engine).bail} gp`}
          </button>
        )}
        <button onClick={() => { buzz(15); act({ type: 'roll', a: die(), b: die() }); }} className="realm-lift flex flex-col items-center px-4 active:scale-90 transition-transform duration-100" aria-label={`Roll for ${p.name}`}>
          <span className="realm-label text-[8px] opacity-70">Your turn</span>
          <span className="realm-display text-[58px] tracking-[0.1em] pl-[0.1em] mt-1" style={{ textShadow: `0 0 26px ${p.color}, 0 0 2px ${p.color}` }}>Roll</span>
          <span className="realm-slashes h-[7px] w-[96px]" style={{ color: p.color }} />
        </button>
      </>
    );
  }
  if (s.phase === 'done') {
    return <button onClick={() => send({ type: GameCommandType.EndTurn })} className="realm-cta">End turn →</button>;
  }
  return quiet('');
}
