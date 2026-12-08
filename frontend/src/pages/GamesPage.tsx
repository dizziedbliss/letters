import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePageTransition } from '../components/transition/context';
import { useConfirm } from '../components/common/useConfirm';
import { Jigsaw, type CoopLink } from '../features/games/Jigsaw';
import { CropFrame } from '../features/games/CropFrame';
import { useJigsawRoom } from '../features/games/useJigsawRoom';
import {
  SHAPES, SHARP_PX, SIZES, cropRect, cropToBoard, gridFor, isBig, makeCut, scatter,
  type Crop, type Cut, type PieceDto, type Shape, type Size,
} from '../features/games/jigsaw';
import { jigsawApi, myName, type JigsawGame } from '../utils/api';
import { resolveMedia, uploadBlob } from '../lib/media';

/** What's on the board right now. */
type Playing =
  | { mode: 'solo'; url: string; cut: Cut; pieces: PieceDto[]; round: number }
  | { mode: 'together'; id: string; url: string; cut: Cut; pieces: PieceDto[]; elapsedMs: number };

/** Games: a jigsaw from a photo on your device, alone or both of you at once. */
export const GamesPage: React.FC = () => {
  const { go } = usePageTransition();
  const { confirm, dialog } = useConfirm();
  const [name, setName] = useState<string | null>(null);
  const room = useJigsawRoom(true, name);
  const { send: roomSend, listen: roomListen } = room;
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<{ url: string; w: number; h: number } | null>(null);
  const [size, setSize] = useState<Size>(4);
  const [shape, setShape] = useState<Shape>('photo');
  const [crop, setCrop] = useState<Crop | null>(null);
  const [game, setGame] = useState<Playing | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<'together' | 'solo' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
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

  useEffect(() => {
    myName().then(setName).catch(() => {}); // lets the other phone say who's here
  }, []);

  /** Open the puzzle saved for both of you, unless it's finished or already what we're showing. */
  const openSaved = useCallback(async (g: JigsawGame | null, currentId?: string) => {
    if (!g || g.durationMs != null || g.id === currentId) return false;
    const url = await resolveMedia(`storage:${g.image}`);
    setGame({
      mode: 'together',
      id: g.id,
      url,
      cut: { cols: g.cols, rows: g.rows, ...g.cut },
      pieces: g.pieces,
      elapsedMs: g.elapsedMs,
    });
    return true;
  }, []);

  // Arriving: pick up the puzzle you're both in the middle of, if there is one
  useEffect(() => {
    let live = true;
    jigsawApi
      .current()
      .then((g) => live && openSaved(g))
      .catch(() => {}) // can't reach it: just show the start screen
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [openSaved]);

  const gameId = game?.mode === 'together' ? game.id : undefined;
  const alone = game?.mode === 'solo';

  // The other person started a new puzzle: jump in (unless you're deep in a solo one)
  useEffect(
    () =>
      roomListen((e) => {
        if (e.type !== 'fresh' || alone) return;
        jigsawApi.current().then((g) => openSaved(g, gameId)).catch(() => {});
      }),
    [roomListen, alone, gameId, openSaved],
  );

  const coop = useMemo<CoopLink | undefined>(() => {
    if (!gameId) return undefined;
    return {
      gameId,
      send: roomSend,
      listen: roomListen,
      save: (piece, x, y, placed) => jigsawApi.move(gameId, piece, x, y, placed),
      stats: () => jigsawApi.stats(gameId),
      refetch: async () => {
        const g = await jigsawApi.current();
        if (g && g.id !== gameId) openSaved(g, gameId).catch(() => {}); // a newer puzzle replaced this one
        return g;
      },
    };
  }, [gameId, roomSend, roomListen, openSaved]);

  const choose = (f: File | undefined) => {
    if (!f) return;
    setError(null);
    setFile(f);
    setCrop(null);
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

  const { cols, rows } = gridFor(size, shape, preview?.w ?? 1, preview?.h ?? 1);
  // how many photo pixels each piece gets with the current crop
  const pxPerPiece = preview ? cropRect(preview.w, preview.h, cols / rows, crop).sw / cols : 0;
  const blurry = preview !== null && pxPerPiece < SHARP_PX;

  // a wide screen has room beside the board for the heap; a phone has it underneath
  const dumpHere = () => (window.innerWidth > window.innerHeight ? 'right' : 'below');

  const startSolo = async (round = 0) => {
    if (!file) return;
    setBusy('solo');
    setError(null);
    try {
      const { url } = await cropToBoard(file, cols, rows, crop);
      const dump = dumpHere();
      setGame({ mode: 'solo', url: track(url), cut: makeCut(cols, rows, dump), pieces: scatter(cols, rows, dump), round });
    } catch {
      setError('Could not cut that photo. Try a different one.');
    } finally {
      setBusy(null);
    }
  };

  const startTogether = async () => {
    if (!file) return;
    setBusy('together');
    setError(null);
    try {
      const { url, blob } = await cropToBoard(file, cols, rows, crop);
      const dump = dumpHere();
      const cut = makeCut(cols, rows, dump);
      const pieces = scatter(cols, rows, dump);
      const image = await uploadBlob(blob, `games/${crypto.randomUUID()}.jpg`);
      const id = await jigsawApi.start({ cols, rows, cut: { h: cut.h, v: cut.v, dump }, image, pieces });
      room.send({ type: 'fresh' });
      setGame({ mode: 'together', id, url: track(url), cut, pieces, elapsedMs: 0 });
    } catch {
      setError("Couldn't start it for both of you. Try again, or play solo.");
    } finally {
      setBusy(null);
    }
  };

  /** Anyone signed in who opens this lands in the puzzle you're both in. */
  const copyLink = async () => {
    const link = `${location.origin}/games`;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt('Send them this link:', link);
    }
  };

  /** Back to the start screen. Leaving a puzzle you're both in takes it from them too. */
  const startOver = async () => {
    if (game?.mode === 'together') {
      const ok = await confirm({
        title: 'Start a different puzzle?',
        body: `${room.partner?.name ?? 'They'} may still be playing it. It stays saved until one of you starts a new together puzzle.`,
        confirmLabel: 'Start over',
        danger: true,
      });
      if (!ok) return;
    }
    setGame(null);
  };

  const chip = (on: boolean) =>
    `px-4 py-2 font-mono text-[11px] tracking-[0.15em] cursor-pointer border ${
      on ? 'bg-ink text-white border-ink' : 'bg-white border-ink/25 hover:border-ink'
    }`;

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
      <div className={`relative z-10 mx-auto px-5 py-5 ${game ? 'max-w-none' : 'max-w-3xl'}`}>
        <header className="flex items-center justify-between font-mono text-[11px] tracking-[0.18em]">
          <button
            type="button"
            onClick={() => (game ? startOver() : go('/home', { label: 'Home', code: '00' }))}
            className="underline underline-offset-4 decoration-ink/40 hover:decoration-ink cursor-pointer"
          >
            &larr; {game ? 'NEW PHOTO' : 'HOME'}
          </button>
          <span>GAMES // JIGSAW{game?.mode === 'together' ? ' // TOGETHER' : ''}</span>
        </header>

        <div className="flex items-center justify-between mt-3 font-mono text-[11px] tracking-[0.15em]">
          <span className={room.partner ? 'text-emerald-700' : 'text-ink/50'}>
            {room.partner ? `● ${room.partner.name.toUpperCase()} IS HERE` : '○ NOT HERE'}
          </span>
          {game?.mode === 'together' && (
            <button
              type="button"
              onClick={copyLink}
              className="underline underline-offset-4 decoration-ink/40 hover:decoration-ink cursor-pointer"
            >
              {copied ? 'LINK COPIED' : 'COPY JOIN LINK'}
            </button>
          )}
        </div>

        {loading ? (
          <p className="mt-10 font-mono text-[11px] tracking-[0.2em] text-ink/60">LOADING //</p>
        ) : game ? (
          <div className="mt-5">
            <Jigsaw
              key={game.mode === 'together' ? game.id : `solo-${game.round}`}
              url={game.url}
              cut={game.cut}
              initial={game.pieces}
              elapsedMs={game.mode === 'together' ? game.elapsedMs : 0}
              coop={coop}
              live={room.status}
              partnerName={room.partner?.name}
              onAgain={game.mode === 'solo' ? () => startSolo(game.round + 1) : undefined}
              onNewPhoto={() => setGame(null)}
            />
          </div>
        ) : (
          <main className="mt-8" style={{ animation: 'fade-up 0.5s var(--ease-snap) both' }}>
            <button
              type="button"
              onClick={() => go('/games/realm', { label: 'Gold & Glory', code: '04' })}
              className="group w-full mb-10 text-left bg-[#0b0912] text-[#ece4d0] px-5 py-5 border border-ink cursor-pointer shadow-[6px_6px_0_rgba(17,17,20,0.85)] hover:-translate-y-0.5 transition-transform"
            >
              <span className="flex items-center gap-3 font-mono text-[10px] tracking-[0.2em] text-[#ff9a3c]">
                NEW <span className="h-px flex-1 bg-current opacity-50" /> BOARD GAME FOR TWO
              </span>
              <span className="block font-display uppercase text-4xl leading-none mt-2">Gold &amp; Glory</span>
              <span className="block font-body italic text-base mt-1.5 opacity-75">Dice, dungeons and deeds across a cursed realm.</span>
              <span className="inline-block mt-4 font-mono text-[11px] tracking-[0.18em] border border-current px-3 py-2 group-hover:bg-[#ece4d0] group-hover:text-[#0b0912] transition-colors">
                ENTER THE REALM &rarr;
              </span>
            </button>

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

            {preview ? (
              <>
                <fieldset className="mt-6">
                  <legend className="font-mono text-[11px] tracking-[0.2em] text-ink/60 mb-2">SHAPE</legend>
                  <div className="flex flex-wrap gap-2">
                    {SHAPES.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        aria-pressed={shape === s.id}
                        onClick={() => {
                          setShape(s.id);
                          setCrop(null);
                        }}
                        className={chip(shape === s.id)}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </fieldset>

                <div className="mt-5">
                  <CropFrame photo={preview} cols={cols} rows={rows} aspect={cols / rows} crop={crop} onChange={setCrop} />
                </div>
                <button
                  type="button"
                  onClick={() => picker.current?.click()}
                  className="mt-3 font-mono text-[11px] tracking-[0.15em] underline underline-offset-4 decoration-ink/40 hover:decoration-ink cursor-pointer"
                >
                  CHANGE PHOTO
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => picker.current?.click()}
                className="mt-6 block w-full bg-white border-l-4 border-brand-purple shadow-[4px_4px_0_rgba(17,17,20,0.12)] hover:shadow-[6px_6px_0_rgba(97,0,216,0.35)] cursor-pointer text-left"
              >
                <span className="block p-8 font-mono text-[11px] tracking-[0.2em] text-ink/60">CHOOSE A PHOTO //</span>
              </button>
            )}

            <fieldset className="mt-6">
              <legend className="font-mono text-[11px] tracking-[0.2em] text-ink/60 mb-2">SIZE</legend>
              <div className="flex flex-wrap gap-2">
                {SIZES.map((n) => {
                  const g = gridFor(n, shape, preview?.w ?? 1, preview?.h ?? 1);
                  return (
                    <button
                      key={n}
                      type="button"
                      aria-pressed={size === n}
                      onClick={() => {
                        setSize(n);
                        setCrop(null);
                      }}
                      className={chip(size === n)}
                    >
                      {preview ? `${g.cols * g.rows} PIECES` : n > 8 ? `${n} PIECES` : `${n} WIDE`}
                    </button>
                  );
                })}
              </div>
              {(blurry || isBig(cols * rows)) && (
                <p
                  role="status"
                  className={`mt-3 font-mono text-[11px] leading-relaxed ${blurry ? 'text-red-700' : 'text-ink/60'}`}
                >
                  {blurry ? 'This photo will look blurry at this size. ' : ''}
                  For {cols * rows} pieces, use a photo of at least {cols * SHARP_PX} × {rows * SHARP_PX} px
                  {preview ? ` (yours gives ${Math.round(pxPerPiece * cols)} × ${Math.round(pxPerPiece * rows)} here).` : '.'}
                  {isBig(cols * rows) ? ' Big ones are easier on a laptop or tablet.' : ''}
                </p>
              )}
            </fieldset>

            {error && (
              <p role="alert" className="mt-4 font-mono text-[11px] text-red-700">
                {error}
              </p>
            )}

            <button
              type="button"
              disabled={!preview || busy !== null}
              onClick={startTogether}
              className="mt-8 w-full py-4 font-mono text-[12px] tracking-[0.25em] bg-brand-purple text-white hover:bg-brand-purple-hover disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              {busy === 'together' ? 'CUTTING…' : 'PLAY TOGETHER //'}
            </button>
            <button
              type="button"
              disabled={!preview || busy !== null}
              onClick={() => startSolo()}
              className="mt-3 w-full py-3 font-mono text-[11px] tracking-[0.25em] border border-ink/30 hover:bg-ink/5 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              {busy === 'solo' ? 'CUTTING…' : 'PLAY SOLO'}
            </button>
            <p className="font-mono text-[11px] tracking-[0.1em] text-ink/50 mt-3">
              Together sends the photo to the other person and buzzes their phone.
            </p>
          </main>
        )}
      </div>
      {dialog}
    </div>
  );
};

export default GamesPage;
