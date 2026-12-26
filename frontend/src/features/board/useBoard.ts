import { useEffect, useState } from 'react';
import { joinRoom } from '../../lib/live';
import { boardApi, currentUserId, myName } from '../../utils/api';
import { createLive, type Live } from './live';
import { createBoard, type Board, type Change, type Outbox } from './store';
import { createUi, type Ui } from './ui';
import { createView, type Camera, type View } from './view';

/** What this device couldn't save yet. Kept per person: a phone can change hands. */
function deviceOutbox(): Outbox {
  let key: string | null = null;
  return {
    async read() {
      const me = await currentUserId();
      if (!me) return [];
      key = `board-unsaved-${me}`;
      return JSON.parse(localStorage.getItem(key) ?? '[]') as Change[];
    },
    write(changes) {
      if (!key) return;
      try {
        if (changes.length) localStorage.setItem(key, JSON.stringify(changes));
        else localStorage.removeItem(key);
      } catch {
        // full or blocked: they're still in memory while the page is open
      }
    },
  };
}

const CAMERA_KEY = 'board-camera';

/** Where you were looking last time on this device, or null. */
function lastCamera(): Camera | null {
  try {
    const c = JSON.parse(localStorage.getItem(CAMERA_KEY) ?? 'null') as Camera | null;
    return c && [c.x, c.y, c.zoom].every(Number.isFinite) && c.zoom > 0 ? c : null;
  } catch {
    return null;
  }
}

/** The board and its camera, kept saved and fresh while the page is open. */
export function useBoard(): { board: Board; view: View; ui: Ui; live: Live; returning: boolean } {
  const [board] = useState(() => createBoard(boardApi, deviceOutbox()));
  const [ui] = useState(createUi);
  const [saved] = useState(lastCamera);
  const [view] = useState(() => createView(saved ?? { x: window.innerWidth / 2, y: window.innerHeight / 2, zoom: 1 }));

  const [live] = useState(() => createLive({ board, view, ui, announce: boardApi.announce, join: joinRoom }));

  useEffect(() => {
    let stop: (() => void) | undefined;
    let left = false;
    Promise.all([currentUserId(), myName().catch(() => null)])
      .then(([id, name]) => {
        if (id && !left) stop = live.start({ id, name: name ?? '' });
      })
      .catch(() => {}); // the board works without it
    return () => {
      left = true;
      stop?.();
    };
  }, [live]);

  useEffect(() => {
    board.start();
    const onVisible = () => {
      board.refresh(); // leaving: save now. Coming back: catch up on what changed
    };
    const keepCamera = () => {
      try {
        localStorage.setItem(CAMERA_KEY, JSON.stringify(view.get()));
      } catch {
        // blocked storage: it just opens in the middle next time
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    window.addEventListener('online', onVisible);
    window.addEventListener('pagehide', keepCamera);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
      window.removeEventListener('online', onVisible);
      window.removeEventListener('pagehide', keepCamera);
      keepCamera();
      view.stop();
      board.stop();
    };
  }, [board, view]);

  return { board, view, ui, live, returning: saved !== null };
}
