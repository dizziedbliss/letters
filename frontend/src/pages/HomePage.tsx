import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { letterIndex, logout, myName, otherName, threadsApi, type IndexLetter } from '../utils/api';
import { recall, remember } from '../utils/remember';
import { useParallax } from '../hooks/useParallax';
import { Petals } from '../components/hub/Petals';
import { usePageTransition } from '../components/transition/context';
import { DoorTile } from '../components/hub/DoorTile';
import { preloadAllWhenIdle } from '../routes';
import { NotifyControl } from '../components/hub/NotifyControl';
import { useSomeoneThere } from '../features/board/useSomeoneThere';
import { useToast } from '../components/common/Toast';
import { IconLetter, IconWrite, IconStar, IconPuzzle, IconPage, IconPin, IconUs } from '../components/hub/icons';

/** Depth = how many px a layer drifts at full tilt. Bigger = closer to the viewer. */
const layer = (depth: number): React.CSSProperties => ({
  transform: `translate3d(calc(var(--px, 0) * ${depth}px), calc(var(--py, 0) * ${depth}px), 0)`,
  willChange: 'transform',
});

const timeNow = () =>
  new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });

export const HomePage: React.FC = () => {
  const navigate = useNavigate();
  const sceneRef = useRef<HTMLDivElement>(null);
  const coordRef = useRef<HTMLSpanElement>(null);
  const { isBusy } = usePageTransition();
  // Coming from another page, the tiles must already be in place for that page to fold into
  const [entrance] = useState(() => !isBusy());
  const [name, setName] = useState(() => recall<string>('my-name'));
  const [other, setOther] = useState(() => recall<string>('other-name'));
  const [letters, setLetters] = useState(() => recall<IndexLetter[]>('letters'));
  const [replies, setReplies] = useState(() => recall<Map<number, number>>('replies')?.size ?? 0);
  const drawing = useSomeoneThere();
  const [clock, setClock] = useState(timeNow);

  // Live coordinate readout follows the parallax without re-rendering
  const onFrame = useCallback((x: number, y: number) => {
    if (coordRef.current) {
      coordRef.current.textContent = `X:${(5 + x * 3).toFixed(1)} Y:${(6 + y * 3).toFixed(1)}`;
    }
  }, []);
  useParallax(sceneRef, onFrame);

  useEffect(() => {
    myName().then((n) => n && setName(remember('my-name', n))).catch(() => {});
    otherName().then((n) => n && setOther(remember('other-name', n))).catch(() => {});
    letterIndex().then((l) => setLetters(remember('letters', l))).catch(() => {});
    threadsApi.unread().then((u) => setReplies(remember('replies', u).size)).catch(() => {});
    preloadAllWhenIdle(); // the doors' pages are small; have them ready before a tap
    const tick = setInterval(() => setClock(timeNow()), 30_000);
    return () => clearInterval(tick);
  }, []);

  const { show: showToast, node: toastNode } = useToast();

  const signOut = async () => {
    await logout();
    navigate('/', { replace: true });
  };

  const waiting = letters?.filter((l) => !l.openedAt && !l.locked).length ?? 0;
  const them = (other ?? 'them').toUpperCase();
  const doors = [
    { label: 'Letters', code: '01', note: waiting ? `${waiting} FROM ${them} TO OPEN` : `ALL THE LETTERS FROM ${them}`, badge: waiting ? `${waiting} NEW` : undefined, icon: <IconLetter />, to: '/lettersPage', tilt: -0.6, big: true, className: 'col-span-2 min-h-[148px] md:row-span-2' },
    { label: 'Write', code: '02', note: `A LETTER FOR ${them}`, badge: replies ? `${replies} REPLIED` : undefined, icon: <IconWrite />, to: '/write', tilt: 0.9, className: 'min-h-[118px] md:min-h-[136px]' },
    { label: 'Scrapbook', code: '03', note: drawing ? 'GO DRAW TOGETHER' : 'DRAW // TOGETHER', live: drawing ? `${them} IS THERE` : undefined, icon: <IconPin />, to: '/board', tilt: -0.6, className: 'min-h-[118px]' },
    { label: 'Games', code: '04', note: 'PAW-DO // GOLD & GLORY // JIGSAW', icon: <IconPuzzle />, to: '/games', tilt: -0.9, className: 'min-h-[118px]' },
    { label: 'For you', code: '05', note: `THE PAGE ${them} MADE YOU`, icon: <IconPage />, to: '/letters', tilt: 0.8, className: 'min-h-[118px]' },
    { label: 'Favourites', code: '06', note: '', icon: <IconStar />, tilt: 0.4, className: 'md:col-span-2' },
    { label: 'Us', code: '07', note: '', icon: <IconUs />, tilt: -0.5, className: 'md:col-span-2' },
  ];
  const rise = (ms: number) => (entrance ? `fade-up 0.5s var(--ease-snap) ${ms}ms both` : undefined);

  return (
    <div
      ref={sceneRef}
      className="relative min-h-dvh overflow-hidden bg-paper text-ink selection:bg-brand-cyan selection:text-black"
    >
      {/* ---- scene layers (back to front) ---- */}
      <div aria-hidden="true" className="absolute inset-[-40px] pointer-events-none" style={layer(6)}>
        <div
          className="w-full h-full opacity-60"
          style={{
            backgroundImage:
              'linear-gradient(rgba(17,17,20,0.08) 1px, transparent 1px), linear-gradient(90deg, rgba(17,17,20,0.08) 1px, transparent 1px)',
            backgroundSize: '36px 36px',
          }}
        />
      </div>

      <div aria-hidden="true" className="absolute inset-[-40px] pointer-events-none" style={layer(14)}>
        <div className="w-full h-full bg-brand-purple" style={{ clipPath: 'polygon(48% 0, 100% 0, 100% 58%)' }} />
      </div>

      <div aria-hidden="true" className="absolute inset-y-0 left-0 pointer-events-none" style={layer(22)}>
        <span
          className="block h-full font-display uppercase text-ink/[0.07] select-none leading-none"
          style={{ writingMode: 'vertical-rl', fontSize: 'min(34vh, 38vw)' }}
        >
          Goated
        </span>
      </div>

      <svg
        aria-hidden="true"
        className="absolute -top-[8vmin] -right-[28vmin] w-[120vmin] h-[120vmin] pointer-events-none"
        style={layer(30)}
        viewBox="0 0 100 100"
        fill="none"
      >
        <circle cx="50" cy="50" r="47" stroke="rgba(255,255,255,0.45)" strokeWidth="0.35" />
        <circle cx="50" cy="50" r="36" stroke="rgba(17,17,20,0.35)" strokeWidth="0.3" strokeDasharray="1.2 2.4" />
        <g style={{ transformOrigin: '50px 50px', animation: 'ring-spin 70s linear infinite' }}>
          <circle cx="50" cy="50" r="41" stroke="#00D8FF" strokeWidth="0.7" strokeDasharray="14 60" />
          <circle cx="50" cy="50" r="26" stroke="rgba(255,255,255,0.6)" strokeWidth="0.4" strokeDasharray="3 5" />
        </g>
      </svg>

      <svg
        aria-hidden="true"
        className="absolute inset-0 w-full h-full pointer-events-none"
        style={layer(46)}
        viewBox="0 0 100 100"
        preserveAspectRatio="xMidYMid slice"
      >
        <polygon points="70,8 74,34 69,30" fill="#00D8FF" />
        <polygon points="86,40 92,52 84,48" fill="#111114" opacity="0.85" />
        <polygon points="8,62 28,70 10,72" fill="#6100D8" opacity="0.8" />
        <polygon points="62,80 66,96 60,92" fill="#111114" opacity="0.7" />
      </svg>

      <Petals />

      {/* ---- foreground ---- */}
      <div className="relative z-10 min-h-dvh max-w-5xl mx-auto px-5 sm:px-8 py-5 flex flex-col justify-between">
        <header
          className="flex items-center justify-between font-mono text-[11px] tracking-[0.18em]"
          style={{ animation: rise(0) }}
        >
          <span>LETTERS // HOME</span>
          <span className="flex items-center gap-4">
            <span className="bg-white/85 text-ink px-2 py-2 max-sm:hidden">LOCAL {clock}</span>
            <button
              type="button"
              onClick={signOut}
              className="bg-white text-ink px-3 py-2 hover:bg-ink hover:text-white transition-colors duration-200 cursor-pointer"
            >
              LOG OUT
            </button>
          </span>
        </header>

        <section
          className="py-6 md:py-10"
          style={{ animation: rise(60) }}
        >
          <p className="font-mono text-[11px] tracking-[0.3em] text-ink/60">WELCOME BACK //</p>
          <h1 className="font-body italic font-normal text-[44px] sm:text-6xl leading-[1.05] mt-2 break-words">
            {name ?? ' '}
          </h1>
          <p className="font-mono text-[11px] mt-4 text-ink/60 tracking-wider">
            SESSION ACTIVE &nbsp;·&nbsp; <span ref={coordRef}>X:5.0 Y:6.0</span>
          </p>
          <NotifyControl onMessage={showToast} />
        </section>

        <nav aria-label="Sections" className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4 pb-4">
          {doors.map((d, i) => (
            <DoorTile key={d.label} {...d} index={i} entrance={entrance} />
          ))}
        </nav>
      </div>
      {toastNode}
    </div>
  );
};

export default HomePage;
