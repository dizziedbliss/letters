import React from 'react';
import { useLocation } from 'react-router-dom';
import { usePageTransition } from '../transition/context';
import { preloadRoute } from '../../routes';
import { IconHome, IconLetter, IconPin, IconPuzzle, IconWrite } from './icons';

const PLACES = [
  { to: '/home', label: 'Home', icon: <IconHome /> },
  { to: '/lettersPage', label: 'Letters', icon: <IconLetter /> },
  { to: '/write', label: 'Write', icon: <IconWrite /> },
  { to: '/board', label: 'Scrapbook', icon: <IconPin /> },
  { to: '/games', label: 'Games', icon: <IconPuzzle /> },
];

/**
 * The bar at the bottom of the main pages: anywhere is one tap away. It has its own
 * view-transition-name, so it stays put while the page behind it changes and its marker slides over.
 */
export const Dock: React.FC<{ dark?: boolean; beforeLeaving?: () => void }> = ({ dark = false, beforeLeaving }) => {
  const { go } = usePageTransition();
  const { pathname } = useLocation();
  const at = PLACES.findIndex((p) => p.to === pathname);
  const bar = dark ? 'bg-[#1f1f23] text-white border-white/15 shadow-[0_10px_30px_rgba(0,0,0,0.5)]' : 'bg-white text-ink border-ink/15 shadow-[0_10px_30px_rgba(17,17,20,0.22)]';

  return (
    <div className="fixed inset-x-0 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-30 flex justify-center px-3 pointer-events-none">
      <nav aria-label="Places" className={`pointer-events-auto flex w-full max-w-[420px] border ${bar}`} style={{ viewTransitionName: 'dock' }}>
        {PLACES.map((p, i) => {
          const here = i === at;
          return (
            <button
              key={p.to}
              type="button"
              aria-current={here ? 'page' : undefined}
              onPointerEnter={() => preloadRoute(p.to)}
              onClick={() => {
                if (here) return window.scrollTo({ top: 0, behavior: 'smooth' });
                beforeLeaving?.();
                go(p.to, { slide: i > at ? 1 : -1 });
              }}
              className={`group relative flex-1 h-14 flex flex-col items-center justify-center gap-1 cursor-pointer font-mono text-[11px] focus-visible:outline-2 focus-visible:-outline-offset-2 ${
                dark ? 'focus-visible:outline-brand-cyan' : 'focus-visible:outline-brand-purple'
              }`}
            >
              {here && <span className={`absolute inset-x-0 -top-px h-[3px] ${dark ? 'bg-brand-cyan' : 'bg-brand-purple'}`} style={{ viewTransitionName: 'dock-marker' }} />}
              <span className={`w-5 h-5 transition-transform duration-300 ease-snap group-hover:-translate-y-0.5 group-active:scale-90 ${here ? (dark ? 'text-brand-cyan' : 'text-brand-purple') : 'opacity-75'}`}>{p.icon}</span>
              <span className={here ? 'font-bold' : 'opacity-75'}>{p.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};
