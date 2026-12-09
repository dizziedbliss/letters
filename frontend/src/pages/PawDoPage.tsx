import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { usePageTransition } from '../components/transition/context';
import { SEAT_COLORS } from '../features/games/pawdo/colors';
import { movable, type PawState } from '../features/games/pawdo/game';
import { Badge, Die, Menu, Setup, Stickers, Winner, type Floater } from '../features/games/pawdo/hud';
import { usePawGame } from '../features/games/pawdo/usePawGame';
import { Sticker } from '../features/games/realm/art/Art';
import { openAudio, playDice } from '../features/games/sound';
import { myName } from '../utils/api';
import '../features/games/pawdo/pawdo.css';

// three.js is the big download; it only loads on a game page
const PawScene = lazy(() => import('../features/games/pawdo/PawScene').then((m) => ({ default: m.PawScene })));

/** How long the die tumbles before the cats move. */
const THROW_MS = 950;
const die = () => 1 + (crypto.getRandomValues(new Uint32Array(1))[0] % 6);
const buzz = (ms: number | number[]) => {
  if (navigator.userActivation?.hasBeenActive !== false) navigator.vibrate?.(ms);
};

/** Paw-do: cat ludo for the two of you, each on your own phone. */
export default function PawDoPage() {
  const { go } = usePageTransition();
  const [name, setName] = useState<string | null>(null);
  useEffect(() => {
    myName().then(setName).catch(() => {});
  }, []);

  const [floaters, setFloaters] = useState<Floater[]>([]);
  const nextId = useRef(1);
  const showReaction = useCallback((sticker: string, who: number) => {
    const id = nextId.current++;
    setFloaters((f) => [...f, { id, who, sticker }]);
    window.setTimeout(() => setFloaters((f) => f.filter((x) => x.id !== id)), 1700);
  }, []);

  const game = usePawGame(name, showReaction);
  useEffect(() => openAudio(), []);
  const [setup, setSetup] = useState(false);
  const leave = () => go('/games', { label: 'Games', code: '04' });

  if (!game.state) {
    return (
      <div className="pawdo fixed inset-0 grid place-items-center text-center px-6">
        {game.mode === 'loading' ? (
          <p className="text-[20px] font-medium">Waking the cats…</p>
        ) : (
          <div className="paw-card paw-rise flex flex-col items-center gap-3 p-6 max-w-[340px]">
            <Sticker id={game.mode === 'error' ? 'cat-cry' : 'cat-happy'} className="w-24 h-24" />
            <h1 className="text-[44px] font-bold leading-none">Paw-do</h1>
            <p className="text-[16px] opacity-80">{game.mode === 'error' ? 'The garden gate is stuck.' : 'Four cats each. First to bring them all home wins.'}</p>
            <button className="paw-btn px-10 py-3 text-[22px]" style={{ ['--paw-btn' as string]: '#3ccf6e' }} onClick={game.mode === 'error' ? game.retry : () => setSetup(true)}>
              {game.mode === 'error' ? 'Try again' : 'Play'}
            </button>
            <button className="text-[16px] underline underline-offset-4 cursor-pointer" onClick={leave}>Back to games</button>
          </div>
        )}
        {setup && <Setup replacing={false} onStart={game.begin} onClose={() => setSetup(false)} />}
      </div>
    );
  }
  return <Table game={game} s={game.state} floaters={floaters} leave={leave} />;
}

function Table({ game, s, floaters, leave }: {
  game: ReturnType<typeof usePawGame>;
  s: PawState;
  floaters: Floater[];
  leave: () => void;
}) {
  const { seat, act, mode } = game;
  const { turn, names, dice, winner } = s.doc;
  const mine = turn === seat;
  const together = mode !== 'local';
  const me = together ? seat : 0;
  const them = 1 - me;

  const [tray, setTray] = useState(false);
  const [restarting, setRestarting] = useState(false);
  // the note tells what happened, so it waits for the die and the hops to show it first
  const settled = s.phase !== 'rolling' && s.phase !== 'moving';
  const [note, setNote] = useState(s.doc.note);
  if (settled && note !== s.doc.note) setNote(s.doc.note);

  useEffect(() => {
    if (s.phase !== 'rolling') return;
    playDice(THROW_MS / 1000);
    const id = window.setTimeout(() => {
      buzz(18);
      act({ type: 'diceSettled' });
    }, THROW_MS);
    return () => window.clearTimeout(id);
  }, [s.phase, dice?.id, act]);

  const myMove = mine && (s.phase === 'roll' || s.phase === 'pick');
  useEffect(() => {
    if (myMove && together) buzz([30, 60, 30]);
  }, [myMove, together]);

  const onArrived = useCallback(() => act({ type: 'arrived' }), [act]);
  const onPick = useCallback((cat: number) => {
    buzz(12);
    act({ type: 'pick', cat });
  }, [act]);

  const who = together && mine ? 'You' : names[turn];
  const status =
    s.phase === 'rolling' ? 'Rolling…'
    : s.phase === 'moving' ? 'Off they go…'
    : s.phase === 'pick' ? (mine ? 'Tap a bouncing cat' : `${who} is picking…`)
    : s.phase === 'roll' ? (mine ? (together ? 'Your turn!' : `${who}, roll!`) : `${who} is up…`)
    : 'Game over';

  const badge = (seatNo: number) => (
    <Badge
      who={seatNo}
      name={names[seatNo]}
      cats={s.cats[seatNo]}
      active={turn === seatNo && winner === null}
      here={together && seatNo !== seat && !!game.partner}
      floaters={floaters}
      top={seatNo === them}
    />
  );

  return (
    <div className="pawdo fixed inset-0 overflow-hidden">
      <div className="absolute inset-0">
        <Suspense fallback={<div className="absolute inset-0 grid place-items-center text-[20px] font-medium">Waking the cats…</div>}>
          <PawScene state={s} flipped={together && seat === 1} canPick={mine} onPick={onPick} onArrived={onArrived} />
        </Suspense>
      </div>

      <div className="paw-ui">
        <div className="absolute inset-x-0 top-0 flex items-start justify-between px-3 pt-[max(12px,env(safe-area-inset-top))]">
          <Menu onNew={() => setRestarting(true)} onLeave={leave} />
          <div className="pointer-events-auto">{badge(them)}</div>
        </div>

        {(game.notice || mode === 'local') && (
          <p className="absolute inset-x-0 top-[84px] mx-auto w-fit max-w-[90%] rounded-full bg-white/90 px-3 py-1 text-[13px] font-medium text-center">
            {game.notice ?? 'Playing on this phone only'}
          </p>
        )}

        <div className="absolute inset-x-0 bottom-0 px-3 pb-[max(14px,env(safe-area-inset-bottom))] flex flex-col gap-3">
          <div className="paw-note paw-chip self-center max-w-[420px] px-5 py-2 text-center" role="status">
            <span key={note} className="paw-rise block text-[16px] font-medium leading-snug">{note}</span>
          </div>
          <div className="flex items-end justify-between gap-2">
            <div className="flex flex-col items-start gap-3">
              <button onClick={() => setTray(true)} className="paw-chip pointer-events-auto grid place-items-center w-12 h-12 cursor-pointer" aria-label="Stickers">
                <Sticker id="cat-paw" className="w-7 h-7" />
              </button>
              <div className="pointer-events-auto">{badge(me)}</div>
            </div>
            <div className="flex flex-col items-center gap-2">
              <span className="rounded-full bg-[var(--paw-ink)] text-white px-3 py-1 text-[14px] font-medium text-center max-w-[150px] leading-tight">{status}</span>
              <Die dice={dice} color={SEAT_COLORS[turn]} ready={mine && s.phase === 'roll'} onRoll={() => { buzz(15); act({ type: 'roll', value: die() }); }} />
            </div>
          </div>
        </div>

        {s.phase === 'pick' && mine && movable(s.doc).length > 0 && (
          // the same choice for keyboards and screen readers
          <div className="sr-only">
            {movable(s.doc).map((c) => (
              <button key={c} className="pointer-events-auto" onClick={() => onPick(c)}>Move cat {c + 1}</button>
            ))}
          </div>
        )}

        {tray && <Stickers onPick={(id) => { game.sendReaction(id); setTray(false); }} onClose={() => setTray(false)} />}
        {winner !== null && settled && !restarting && (
          <Winner who={winner} name={names[winner]} onAgain={() => setRestarting(true)} onLeave={leave} />
        )}
        {restarting && <Setup replacing={winner === null} onStart={game.begin} onClose={() => setRestarting(false)} />}
      </div>
    </div>
  );
}
