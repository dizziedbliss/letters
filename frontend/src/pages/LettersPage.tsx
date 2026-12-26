import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Dock } from '../components/hub/Dock';
import { usePageTransition } from '../components/transition/context';
import { letterIndex, otherName, threadsApi, type IndexLetter } from '../utils/api';
import { LetterCard } from '../features/letters/LetterCard';
import { pickRandom, usageText } from '../features/letters/lock';
import { useNow } from '../features/letters/useNow';
import { recall, remember } from '../utils/remember';

const HOPS = 7;
const HOP_MS = 85;

/** The letters index: Random (unread shuffle, then read below) and "Open when you're ___". */
export const LettersPage: React.FC = () => {
  const { go } = usePageTransition();
  const [letters, setLetters] = useState(() => recall<IndexLetter[]>('letters'));
  const [writer, setWriter] = useState(() => recall<string>('other-name'));
  const [armed, setArmed] = useState<number | null>(null);
  const [error, setError] = useState(false);
  const [replies, setReplies] = useState(() => recall<Map<number, number>>('replies') ?? new Map<number, number>()); // letters with new replies

  const [hop, setHop] = useState<number | null>(null); // the card the shuffle is passing over
  const hopping = useRef<ReturnType<typeof setTimeout>>(undefined);

  const load = useCallback(() => {
    letterIndex()
      .then((l) => setLetters(remember('letters', l)))
      .catch(() => setError(true));
  }, []);

  useEffect(() => {
    load();
    otherName().then((n) => n && setWriter(remember('other-name', n))).catch(() => {});
    threadsApi.unread().then((u) => setReplies(remember('replies', u))).catch(() => {});
    return () => clearTimeout(hopping.current);
  }, [load]);

  // When a countdown runs out, ask the database again (it's the one that decides)
  const nextUnlock = useMemo(
    () =>
      Math.min(
        ...(letters ?? []).filter((l) => l.locked && l.unlockAt).map((l) => Date.parse(l.unlockAt!)),
        Infinity
      ),
    [letters]
  );
  const now = useNow(nextUnlock < Infinity ? 1000 : null); // only tick while something counts down
  useEffect(() => {
    if (now >= nextUnlock) load();
  }, [now, nextUnlock, load]);

  const random = (letters ?? []).filter((l) => l.section === 'random');
  const unread = random.filter((l) => !l.openedAt);
  const read = random
    .filter((l) => l.openedAt)
    .sort((a, b) => Date.parse(b.openedAt!) - Date.parse(a.openedAt!));
  const openWhen = (letters ?? []).filter((l) => l.section === 'open_when');
  const shufflable = unread.filter((l) => !l.locked);

  const open = (l: IndexLetter, card?: Element) => go(`/letters/read/${l.id}`, { from: card ?? document.querySelector(`[data-door="/letters/read/${l.id}"]`) });

  // First tap on an unread letter that costs a quota slot just arms it
  const tap = (l: IndexLetter, card: Element) => {
    if (hop != null) return;
    if (l.locked) return;
    if (!l.openedAt && l.groupQuota != null && armed !== l.id) {
      setArmed(l.id);
      return;
    }
    setArmed(null);
    open(l, card);
  };

  /** Skip over the letters like a wheel slowing down, then open the one it lands on. */
  const shuffle = () => {
    const pick = pickRandom(shufflable);
    if (!pick || hop != null) return;
    if (shufflable.length === 1 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return open(pick);
    const n = shufflable.length;
    const end = shufflable.indexOf(pick);
    const step = (left: number) => {
      setHop(shufflable[(((end - left) % n) + n) % n].id);
      hopping.current = setTimeout(
        () => {
          if (left) return step(left - 1);
          setHop(null);
          open(pick);
        },
        left ? HOP_MS + (HOPS - left) * 16 : 320,
      );
    };
    step(HOPS);
  };

  const sectionUsage = (list: IndexLetter[]) => {
    const withQuota = list.find((l) => l.groupQuota != null);
    return withQuota ? usageText(withQuota) : null;
  };

  return (
    <div
      className="relative w-full min-h-dvh bg-[#151515] text-white overflow-x-hidden selection:bg-brand-cyan selection:text-black"
      onClick={() => setArmed(null)}
    >
      <main className={`mx-auto px-5 sm:px-8 pt-[max(1.75rem,env(safe-area-inset-top))] pb-32 ${openWhen.length ? 'max-w-[1040px]' : 'max-w-[620px]'}`} onClick={(e) => e.stopPropagation()}>
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          <h1 className="font-heading font-medium text-4xl sm:text-5xl tracking-tight">
            Letters <span className="font-body italic font-normal">from {writer ?? '...'}</span>
          </h1>
          <button type="button" data-door="/letters" onClick={(e) => go('/letters', { from: e.currentTarget })} className="py-1.5 text-white/60 hover:text-white transition-colors duration-200 font-body cursor-pointer">
            the page {writer ?? 'they'} made you &rarr;
          </button>
        </div>

        {error && <p className="font-body italic text-rose-300 text-lg mt-8">couldn't load the letters, try again?</p>}
        {!letters && !error && <p className="font-body italic text-white/40 mt-8">loading...</p>}

        {letters && (
          <div className={openWhen.length ? 'mt-8 grid gap-x-10 gap-y-12 md:grid-cols-2 items-start' : 'mt-8'}>
            {/* ---- Random ---- */}
            <section className="min-w-0">
              <div className="flex items-baseline justify-between mb-4">
                <h2 className="font-display uppercase text-2xl tracking-wide">Random</h2>
                {sectionUsage(random) && (
                  <span className="font-mono text-[11px] tracking-wider text-white/45">{sectionUsage(random)}</span>
                )}
              </div>

              <button
                type="button"
                onClick={shuffle}
                disabled={!shufflable.length && unread.length > 0}
                className={`w-full rounded-2xl px-5 py-4 font-body text-lg font-semibold tracking-wide transition-all duration-200 active:scale-[0.98] cursor-pointer disabled:cursor-not-allowed ${
                  shufflable.length
                    ? 'bg-brand-cyan text-black hover:shadow-[0_0_24px_rgba(0,216,255,0.5)]'
                    : unread.length
                      ? 'bg-white/[0.06] text-white/45'
                      : 'bg-rose-500 text-white'
                }`}
              >
                {shufflable.length
                  ? `shuffle a letter ✦ (${shufflable.length} waiting)`
                  : unread.length
                    ? 'all locked for now :<'
                    : 'uhm sorry- me still writing down- sabar karo'}
              </button>

              {unread.length > 0 && (
                <div className="mt-4 space-y-2.5">
                  {unread.map((l) => (
                    <LetterCard key={l.id} letter={l} writer={writer} now={now} armed={armed === l.id} newReplies={replies.has(l.id)} hop={hop === l.id} onTap={tap} />
                  ))}
                </div>
              )}

              {read.length > 0 && (
                <>
                  <p className="font-mono text-[11px] tracking-[0.25em] text-white/35 mt-8 mb-3">ALREADY READ</p>
                  <div className="space-y-2">
                    {read.map((l) => (
                      <LetterCard key={l.id} letter={l} writer={writer} now={now} armed={false} compact newReplies={replies.has(l.id)} hop={hop === l.id} onTap={tap} />
                    ))}
                  </div>
                </>
              )}
            </section>

            {/* ---- Open when you're ___ (only if any exist) ---- */}
            {openWhen.length > 0 && (
              <section className="min-w-0">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 mb-4">
                  <h2 className="font-body italic text-3xl">Open when you're…</h2>
                  {sectionUsage(openWhen) && (
                    <span className="font-mono text-[11px] tracking-wider text-white/45">{sectionUsage(openWhen)}</span>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  {openWhen.map((l) => (
                    <LetterCard key={l.id} letter={l} writer={writer} now={now} armed={armed === l.id} compact newReplies={replies.has(l.id)} hop={hop === l.id} onTap={tap} />
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
      </main>
      <Dock dark />
    </div>
  );
};

export default LettersPage;
