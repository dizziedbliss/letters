import React, { useEffect, useState } from 'react';
import { usePageTransition } from '../components/transition/context';
import { JigsawCard, PawDoCard, RealmCard } from '../features/games/GameCards';
import { jigsawApi } from '../utils/api';

/** Games: one card per game. Each opens its own page. */
export const GamesPage: React.FC = () => {
  const { go } = usePageTransition();
  // a puzzle you're both in the middle of: say so on its card
  const [waiting, setWaiting] = useState(false);
  useEffect(() => {
    let live = true;
    jigsawApi
      .current()
      .then((g) => live && setWaiting(!!g && g.durationMs == null))
      .catch(() => {}); // can't reach it: the card still opens the jigsaw
    return () => {
      live = false;
    };
  }, []);

  return (
    <div className="relative min-h-dvh bg-paper text-ink selection:bg-brand-cyan selection:text-black">
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none opacity-60"
        style={{
          backgroundImage:
            'linear-gradient(rgba(17,17,20,0.08) 1px, transparent 1px), linear-gradient(90deg, rgba(17,17,20,0.08) 1px, transparent 1px)',
          backgroundSize: '36px 36px',
        }}
      />
      <div className="relative z-10 mx-auto max-w-3xl px-5 py-5">
        <header className="flex items-center justify-between font-mono text-[11px] tracking-[0.18em]">
          <button
            type="button"
            onClick={() => go('/home', { label: 'Home', code: '00' })}
            className="underline underline-offset-4 decoration-ink/40 hover:decoration-ink cursor-pointer"
          >
            &larr; HOME
          </button>
          <span>GAMES</span>
        </header>

        <main className="mt-8 flex flex-col gap-4" style={{ animation: 'fade-up 0.5s var(--ease-snap) both' }}>
          <RealmCard onOpen={() => go('/games/realm', { label: 'Gold & Glory', code: '04' })} />
          <PawDoCard onOpen={() => go('/games/pawdo', { label: 'Paw-do', code: '04' })} />
          <JigsawCard onOpen={() => go('/games/jigsaw', { label: 'Jigsaw', code: '04' })} label={waiting ? 'CONTINUE THE PUZZLE' : 'PLAY JIGSAW'} />
        </main>
      </div>
    </div>
  );
};

export default GamesPage;
