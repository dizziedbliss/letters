import React, { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { preloadRoute } from '../../routes';
import { PageTransitionContext, type GoOptions } from './context';
import { grow, rise, settle, shrink, slide, type Rect } from './motion';

const SLOW_MS = 200; // a page still downloading after this shows the loading line
const GIVE_UP_MS = 3000; // never leave the screen frozen on a page that won't come

const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const rectOf = (el: Element): Rect | null => {
  const r = el.getBoundingClientRect();
  const seen = r.bottom > 0 && r.top < window.innerHeight && r.width > 0;
  return seen ? { x: r.left, y: r.top, w: r.width, h: r.height } : null;
};

/** Turns one page into the next. Lives above the routes, so it survives the page change. */
export const PageTransitionProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const navigate = useNavigate();
  const here = useLocation();
  const [slow, setSlow] = useState(false);
  const busy = useRef(false);
  const landed = useRef<(() => void) | null>(null);
  const scrolls = useRef(new Map<string, number>()); // where each page was scrolled to

  // The new page is on the screen
  useLayoutEffect(() => {
    landed.current?.();
    landed.current = null;
  }, [here]);

  const go = useCallback(
    async (to: string, { from, slide: way }: GoOptions = {}) => {
      if (busy.current) return;
      busy.current = true;
      const leaving = window.location.pathname;
      const door = from ? rectOf(from) : null;
      scrolls.current.set(leaving, window.scrollY);

      const timer = setTimeout(() => setSlow(true), SLOW_MS);
      await preloadRoute(to);
      clearTimeout(timer);
      setSlow(false);

      let wayBack: Rect | null = null;
      const change = async () => {
        const arrived = new Promise<void>((done) => {
          landed.current = done;
          setTimeout(done, GIVE_UP_MS);
        });
        navigate(to);
        await arrived;
        // Going back to the page this one was opened from: land where they left it
        const behind = document.querySelector(`[data-door="${CSS.escape(leaving)}"]`);
        window.scrollTo(0, behind ? (scrolls.current.get(window.location.pathname) ?? 0) : 0);
        wayBack = behind && rectOf(behind);
        document.documentElement.toggleAttribute('data-shrinking', !door && !way && !!wayBack);
      };

      if (!document.startViewTransition || still()) {
        await change();
        busy.current = false;
        return;
      }
      const t = document.startViewTransition(change);
      t.ready
        .then(() => {
          if (door) grow(door);
          else if (way) slide(way);
          else if (wayBack) shrink(wayBack);
          else rise();
        })
        .catch(() => {}); // the browser skipped it (a hidden tab): the page has changed all the same
      t.updateCallbackDone.finally(() => (busy.current = false));
      t.finished.finally(settle);
    },
    [navigate],
  );

  const api = useMemo(() => ({ go, isBusy: () => busy.current }), [go]);

  return (
    <PageTransitionContext.Provider value={api}>
      {children}
      {slow && (
        <div role="status" aria-label="Opening" className="fixed inset-x-0 top-0 z-[300] h-1 overflow-hidden">
          <div className="h-full w-1/3 bg-brand-purple rounded-full" style={{ animation: 'loading-line 0.9s ease-in-out infinite alternate' }} />
        </div>
      )}
    </PageTransitionContext.Provider>
  );
};

export default PageTransitionProvider;
