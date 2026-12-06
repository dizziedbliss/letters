import React, { useEffect, useRef, useState } from 'react';
import { usePageTransition } from '../components/transition/context';
import { Jigsaw } from '../features/games/Jigsaw';
import { cropToBoard, rowsFor } from '../features/games/jigsaw';

const SIZES = [3, 4, 5, 6] as const;

interface Game {
  url: string;
  cols: number;
  rows: number;
  /** Bumped to reshuffle the same photo. */
  round: number;
}

/** Games: pick a photo, cut it into a jigsaw. Nothing is uploaded or saved. */
export const GamesPage: React.FC = () => {
  const { go } = usePageTransition();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<{ url: string; w: number; h: number } | null>(null);
  const [cols, setCols] = useState<(typeof SIZES)[number]>(4);
  const [game, setGame] = useState<Game | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);

  // Free the picture's memory when it's replaced and when leaving the page.
  const urls = useRef(new Set<string>());
  const track = (url: string) => {
    urls.current.add(url);
    return url;
  };
  useEffect(() => {
    const set = urls.current;
    return () => set.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  const choose = (f: File | undefined) => {
    if (!f) return;
    setError(null);
    setFile(f);
    const url = track(URL.createObjectURL(f));
    const img = new Image();
    img.onload = () => setPreview({ url, w: img.naturalWidth, h: img.naturalHeight });
    img.onerror = () => {
      setFile(null);
      setPreview(null);
      setError("That file didn't open as a picture. Try a JPG or PNG.");
    };
    img.src = url;
  };

  const start = async (round = 0) => {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const { url, rows } = await cropToBoard(file, cols);
      setGame({ url: track(url), cols, rows, round });
    } catch {
      setError('Could not cut that photo. Try a different one.');
    } finally {
      setBusy(false);
    }
  };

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
      <div className="relative z-10 max-w-3xl mx-auto px-5 py-5">
        <header className="flex items-center justify-between font-mono text-[11px] tracking-[0.18em]">
          <button
            type="button"
            onClick={() => (game ? setGame(null) : go('/home', { label: 'Home', code: '00' }))}
            className="underline underline-offset-4 decoration-ink/40 hover:decoration-ink cursor-pointer"
          >
            &larr; {game ? 'NEW PHOTO' : 'HOME'}
          </button>
          <span>GAMES // JIGSAW</span>
        </header>

        {game ? (
          <div className="mt-5">
            <Jigsaw
              key={game.round}
              url={game.url}
              cols={game.cols}
              rows={game.rows}
              onAgain={() => setGame({ ...game, round: game.round + 1 })}
              onNewPhoto={() => setGame(null)}
            />
          </div>
        ) : (
          <main className="mt-8" style={{ animation: 'fade-up 0.5s var(--ease-snap) both' }}>
            <h1 className="font-display uppercase text-5xl leading-none">Jigsaw</h1>
            <p className="font-body italic text-lg mt-2 text-ink/70">Pick a photo and we&rsquo;ll cut it up.</p>

            <input
              ref={picker}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                choose(e.target.files?.[0]);
                e.target.value = '';
              }}
            />

            <button
              type="button"
              onClick={() => picker.current?.click()}
              className="mt-6 block w-full bg-white border-l-4 border-brand-purple shadow-[4px_4px_0_rgba(17,17,20,0.12)] hover:shadow-[6px_6px_0_rgba(97,0,216,0.35)] cursor-pointer overflow-hidden text-left"
            >
              {preview ? (
                <img src={preview.url} alt="Your chosen photo" className="w-full max-h-72 object-cover" />
              ) : (
                <span className="block p-8 font-mono text-[11px] tracking-[0.2em] text-ink/60">
                  CHOOSE A PHOTO //
                </span>
              )}
            </button>
            {preview && (
              <p className="font-mono text-[11px] tracking-[0.15em] text-ink/60 mt-2">TAP THE PHOTO TO CHANGE IT</p>
            )}

            <fieldset className="mt-6">
              <legend className="font-mono text-[11px] tracking-[0.2em] text-ink/60 mb-2">SIZE</legend>
              <div className="flex flex-wrap gap-2">
                {SIZES.map((n) => {
                  const pieces = preview ? n * rowsFor(n, preview.w, preview.h) : null;
                  return (
                    <button
                      key={n}
                      type="button"
                      aria-pressed={cols === n}
                      onClick={() => setCols(n)}
                      className={`px-4 py-2 font-mono text-[11px] tracking-[0.15em] cursor-pointer border ${
                        cols === n ? 'bg-ink text-white border-ink' : 'bg-white border-ink/25 hover:border-ink'
                      }`}
                    >
                      {pieces ? `${pieces} PIECES` : `${n} WIDE`}
                    </button>
                  );
                })}
              </div>
            </fieldset>

            {error && (
              <p role="alert" className="mt-4 font-mono text-[11px] text-red-700">
                {error}
              </p>
            )}

            <button
              type="button"
              disabled={!preview || busy}
              onClick={() => start()}
              className="mt-8 w-full py-4 font-mono text-[12px] tracking-[0.25em] bg-brand-purple text-white hover:bg-brand-purple-hover disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              {busy ? 'CUTTING…' : 'START //'}
            </button>
          </main>
        )}
      </div>
    </div>
  );
};

export default GamesPage;
