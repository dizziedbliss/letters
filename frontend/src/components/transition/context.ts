import { createContext, useContext } from 'react';

export interface GoOptions {
  /** What was tapped: the new page grows out of it. Give it `data-door={to}` and the page shrinks back into it on return. */
  from?: Element | null;
  /** Moving along the dock: 1 = the new page comes from the right, -1 = from the left. */
  slide?: 1 | -1;
}

export interface PageTransitionApi {
  /** Go to a page inside the site. */
  go: (to: string, options?: GoOptions) => void;
  /** True while one page is turning into another (e.g. for a page mounting mid-way). */
  isBusy: () => boolean;
}

export const PageTransitionContext = createContext<PageTransitionApi | null>(null);

export function usePageTransition() {
  const ctx = useContext(PageTransitionContext);
  if (!ctx) throw new Error('usePageTransition must be used inside <PageTransitionProvider>');
  return ctx;
}
