import React, { Suspense, lazy, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { usePageTransition } from '../components/transition/context';
import { LockedError, openLetter, otherName, type OpenedLetter } from '../utils/api';
import { lockText } from '../features/letters/lock';
import { useNow } from '../features/letters/useNow';
import { LetterBanner } from '../features/letters/LetterBanner';
import { Birthday } from '../features/letters/Birthday';
import { LetterCanvas } from '../features/letters/LetterCanvas';
import { PageBackgroundImage } from '../features/letters/PageBackground';
import { DEFAULT_LOOK } from '../features/letters/banner';
import { themeFor } from '../features/intro/doc';

// BlockNote is big; only load it when a letter is actually being read
const LetterBody = lazy(() => import('../features/letters/LetterBody'));
const LetterThread = lazy(() => import('../features/letters/thread/LetterThread'));

type State =
  | { kind: 'loading' }
  | { kind: 'open'; letter: OpenedLetter }
  | { kind: 'locked'; error: LockedError }
  | { kind: 'error' };

/** One letter: title, optional greeting, and the formatted body. Opening it is what counts toward the quota. */
export const LetterReadPage: React.FC = () => {
  const { id } = useParams();
  const { go } = usePageTransition();
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [writer, setWriter] = useState<string | null>(null);
  const now = useNow(state.kind === 'locked' ? 1000 : null);
  const look = (state.kind === 'open' && state.letter.look) || DEFAULT_LOOK;
  const theme = themeFor(look.background);

  useEffect(() => {
    let cancelled = false;
    // Safe to call twice (StrictMode): a second open is a free re-read
    openLetter(Number(id))
      .then((letter) => !cancelled && setState({ kind: 'open', letter }))
      .catch((err) => !cancelled && setState(err instanceof LockedError ? { kind: 'locked', error: err } : { kind: 'error' }));
    otherName().then((n) => !cancelled && setWriter(n)).catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [id]);

  return (
    <div
      className="relative w-full min-h-dvh text-white overflow-x-clip selection:bg-brand-cyan selection:text-black"
      style={{ backgroundColor: theme.bg }}
    >
      {theme.image && <PageBackgroundImage src={theme.image} />}
      <div className="sticky top-0 z-20 px-4 pt-4 w-fit">
        <button
          type="button"
          onClick={() => go('/lettersPage')}
          className="h-10 px-3 rounded-full opacity-80 hover:opacity-100 transition-opacity duration-200 text-sm font-body cursor-pointer flex items-center gap-1.5"
          style={{ color: theme.strong, backgroundColor: `color-mix(in srgb, ${theme.bg} 80%, transparent)` }}
        >
          <span>&larr;</span>
          <span>All letters</span>
        </button>
      </div>

      <main className={`relative ${state.kind === 'open' ? 'pt-6' : 'max-w-[640px] mx-auto px-6 pt-10'} pb-20`}>
        {state.kind === 'loading' && <p className="font-body italic text-white/40">opening...</p>}

        {state.kind === 'error' && <p className="font-body italic text-rose-300 text-lg">couldn't open this one, try again?</p>}

        {state.kind === 'locked' && (
          <div className="animate-fade-in">
            <p className="font-mono text-[11px] tracking-[0.3em] text-white/45">LOCKED</p>
            <h1 className="font-body italic text-3xl mt-2">not yet, sorry :&lt;</h1>
            <p className="font-body text-lg text-white/60 mt-3">
              {lockText(
                {
                  lockReason: state.error.reason,
                  unlockAt: state.error.unlockAt,
                  afterTitle: null,
                } as Parameters<typeof lockText>[0],
                writer,
                now
              )}
            </p>
          </div>
        )}

        {state.kind === 'open' && (
          <article className="animate-fade-in">
            <Birthday />
            <LetterCanvas stickers={look.stickers}>
              {state.letter.banner && (
                <div className="mb-6">
                  <LetterBanner banner={state.letter.banner} />
                </div>
              )}
              <h1 className="font-heading font-medium text-4xl tracking-tight leading-tight break-words" style={{ color: theme.strong }}>
                {state.letter.title}
              </h1>
              {state.letter.greeting && (
                <p className="font-body italic text-2xl mt-4" style={{ color: theme.ink }}>
                  {state.letter.greeting}
                </p>
              )}
              <div className="mt-6">
                <Suspense fallback={<p className="font-body italic opacity-40">...</p>}>
                  <LetterBody doc={state.letter.doc} ink={theme.ink} />
                </Suspense>
              </div>
              {writer && (
                <p className="mt-10 font-body italic text-lg opacity-60" style={{ color: theme.ink }}>
                  &mdash; {writer}
                </p>
              )}
              {state.letter.editedAt && (
                <p className="mt-2 font-mono text-[10px] tracking-[0.2em] opacity-45" style={{ color: theme.ink }}>
                  EDITED · {new Date(state.letter.editedAt).toLocaleDateString([], { day: 'numeric', month: 'short' }).toUpperCase()}
                </p>
              )}
            </LetterCanvas>
            <div className="max-w-[480px] mx-auto px-4 mt-10">
              <Suspense fallback={null}>
                <LetterThread letterId={state.letter.id} />
              </Suspense>
            </div>
          </article>
        )}
      </main>
    </div>
  );
};

export default LetterReadPage;
