import { useCallback, useEffect, useRef, useState } from 'react';
import { usePresenceRoom } from './usePresenceRoom';

/** What travels on a game's channel: nudges only. The table itself is read from the database. */
type TableEvent =
  | { type: 'moved' }
  | { type: 'said' }
  | { type: 'react'; sticker: string; seat: number };

const EVENTS = ['moved', 'said', 'react'] as const;
const RETRY_MS = [800, 2500];

/** loading → online (shared table), local (this phone only: no database yet), or error (retry). */
export type TableMode = 'loading' | 'online' | 'local' | 'error';

export interface TableRow<Doc> {
  id: string;
  version: number;
  /** Which seat is yours. */
  seat: number;
  doc: Doc;
}

/** What makes one game different from another. Pass a constant object. */
export interface TableGame<State, Doc, Action, Row extends TableRow<Doc>> {
  /** The realtime channel. */
  topic: string;
  current(): Promise<Row | null>;
  start(players: string[], doc: Doc, replace: string | null): Promise<unknown>;
  /** The new version, or null when our picture was stale. */
  move(id: string, version: number, doc: Doc): Promise<number | null>;
  players(): Promise<{ id: string; name: string }[]>;
  fromDoc(doc: Doc): State;
  toDoc(state: State): Doc;
  /** The other phone's write, shown as it happened, from the state just before it. */
  replay(before: State, doc: Doc): State;
  reduce(state: State, action: Action): State;
  /** An animation is still playing: don't swap the table underneath it. */
  held(state: State): boolean;
  /** An action that only finishes an animation: nothing to save. */
  beat(action: Action): boolean;
  /** Pass-and-play on one phone, "you" are whoever the game waits for. */
  waitingFor(state: State): number;
  /** The table kept on this phone while there is no database. */
  local: { read(): Doc | null; write(doc: Doc): void; clear(): void };
}

const wait = (ms: number) => new Promise((r) => window.setTimeout(r, ms));

/**
 * A board game for the two of you: what's on the table, which seat is yours, and how to act. Every
 * move is written to the database before the other phone is nudged, so a refresh (or a phone that
 * was asleep) always finds the truth. `onReact` receives the other person's stickers, and `onRow`
 * every fresh read of the shared table (or null when there is none).
 */
export function useSharedTable<State, Doc, Action, Row extends TableRow<Doc>>(
  game: TableGame<State, Doc, Action, Row>,
  myName: string | null,
  onReact: (sticker: string, seat: number) => void,
  onRow?: (row: Row | null) => void,
) {
  const [state, setState] = useState<State | null>(null);
  const [mode, setMode] = useState<TableMode>('loading');
  const [mySeat, setSeat] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);

  const shown = useRef<State | null>(null);
  const table = useRef<{ id: string; version: number } | null>(null);
  const online = useRef(false);
  const behind = useRef(false); // a newer table arrived while a beat was playing
  const writes = useRef<Promise<void>>(Promise.resolve());
  const send = useRef<(e: TableEvent) => void>(() => {});
  const react = useRef(onReact);
  const row = useRef(onRow);
  useEffect(() => {
    react.current = onReact;
    row.current = onRow;
  });

  const show = useCallback((next: State | null) => {
    shown.current = next;
    setState(next);
  }, []);

  /** Read the table. Plays the other phone's last move if we're exactly one behind, else snaps. */
  const load = useCallback(async () => {
    const t = await game.current();
    online.current = true;
    setMode('online');
    row.current?.(t);
    if (!t) {
      table.current = null;
      show(null);
      return;
    }
    setSeat(t.seat);
    const had = table.current;
    if (had?.id === t.id && t.version <= had.version) return;
    const now = shown.current;
    if (now && game.held(now)) {
      behind.current = true;
      return;
    }
    table.current = { id: t.id, version: t.version };
    show(now && had?.id === t.id && t.version === had.version + 1 ? game.replay(now, t.doc) : game.fromDoc(t.doc));
  }, [game, show]);

  const refresh = useCallback(() => {
    if (online.current) load().catch(() => {});
  }, [load]);

  const connect = useCallback(() => {
    load().catch((e: { code?: string }) => {
      // The database doesn't have the game yet: play on this phone, and keep it across refreshes
      if (e?.code === 'PGRST202') {
        const saved = game.local.read();
        show(saved ? game.fromDoc(saved) : null);
        setMode('local');
      } else setMode('error');
    });
  }, [game, load, show]);

  const retry = useCallback(() => {
    setMode('loading');
    connect();
  }, [connect]);

  useEffect(() => {
    queueMicrotask(connect);
    const woke = () => {
      if (!document.hidden) refresh();
    };
    document.addEventListener('visibilitychange', woke);
    window.addEventListener('online', woke);
    return () => {
      document.removeEventListener('visibilitychange', woke);
      window.removeEventListener('online', woke);
    };
  }, [connect, refresh]);

  const room = usePresenceRoom<TableEvent>(game.topic, EVENTS, mode === 'online', myName, {
    hello: () => ({ game: table.current?.id, version: table.current?.version }),
    // their heartbeat says which table they see: if it's newer than ours, we missed a nudge
    onHello: (p) => {
      const mine = table.current;
      if (p.game && (p.game !== mine?.id || Number(p.version) > mine.version)) refresh();
    },
  });

  const { listen } = room;
  useEffect(() => {
    send.current = room.send;
  }, [room.send]);
  useEffect(
    () =>
      listen((e) => {
        if (e.type === 'react') react.current(e.sticker, e.seat);
        else refresh();
      }),
    [listen, refresh],
  );

  const publish = useCallback(
    (doc: Doc) => {
      if (!online.current) {
        game.local.write(doc);
        return;
      }
      writes.current = writes.current.then(async () => {
        const mine = table.current;
        if (!mine) return;
        for (let tries = 0; ; tries += 1) {
          try {
            const version = await game.move(mine.id, mine.version, doc);
            if (version === null) break; // stale: someone else moved
            mine.version = version;
            setNotice(null);
            send.current({ type: 'moved' });
            return;
          } catch {
            if (tries >= RETRY_MS.length) {
              setNotice('No signal. That move didn’t reach the table.');
              break;
            }
            await wait(RETRY_MS[tries]);
          }
        }
        // our picture is wrong: forget it and take the table's
        table.current = null;
        shown.current = null;
        await load().catch(() => setMode('error'));
      });
    },
    [game, load],
  );

  const act = useCallback(
    (a: Action) => {
      const now = shown.current;
      if (!now) return;
      const next = game.reduce(now, a);
      if (next === now) return;
      show(next);
      if (game.beat(a)) {
        if (!game.held(next) && behind.current) {
          behind.current = false;
          refresh();
        }
        return;
      }
      publish(game.toDoc(next));
    },
    [game, publish, refresh, show],
  );

  /** Start a new game, replacing the one on the table. `make` gets the two names, seat order. */
  const begin = useCallback(
    async (make: (names: [string, string]) => State) => {
      const people = online.current ? await game.players() : [{ id: '', name: 'Max' }, { id: '', name: 'Saumi' }];
      const fresh = make([people[0].name, people[1].name]);
      if (!online.current) {
        game.local.clear();
        row.current?.(null);
        show(fresh);
        publish(game.toDoc(fresh));
        return;
      }
      await game.start(people.map((p) => p.id), game.toDoc(fresh), table.current?.id ?? null);
      table.current = null;
      shown.current = null;
      await load();
      send.current({ type: 'moved' });
    },
    [game, load, publish, show],
  );

  /** Tell the other phone something changed beside the table (a chat line), and re-read. */
  const nudge = useCallback(() => {
    send.current({ type: 'said' });
    refresh();
  }, [refresh]);

  /** The shared table's id, or null when this phone plays alone. */
  const tableId = useCallback(() => (online.current ? (table.current?.id ?? null) : null), []);
  const peek = useCallback(() => shown.current, []);

  const seat = mode === 'local' ? (state ? game.waitingFor(state) : 0) : mySeat;

  const sendReaction = useCallback(
    (sticker: string) => {
      react.current(sticker, seat);
      send.current({ type: 'react', sticker, seat });
    },
    [seat],
  );

  return { state, mode, seat, notice, setNotice, partner: room.partner, act, begin, sendReaction, retry, nudge, tableId, peek };
}
