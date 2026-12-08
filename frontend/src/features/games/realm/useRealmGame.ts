import { useCallback, useEffect, useRef, useState } from 'react';
import { realmApi, type RealmChatDto } from '../../../utils/api';
import { usePresenceRoom } from '../usePresenceRoom';
import type { HouseRules } from './engine/types/game.interfaces';
import { fromDoc, newDoc, reduce, replay, toDoc, type Action, type LogEntry, type RealmDoc, type RealmState } from './game';

/** What travels on the "realm" channel: nudges only. The table itself is read from the database. */
type RealmEvent =
  | { type: 'moved' }
  | { type: 'said' }
  | { type: 'react'; sticker: string; seat: number };

const EVENTS = ['moved', 'said', 'react'] as const;
const LOCAL_KEY = 'realm-local';
const RETRY_MS = [800, 2500];

/** loading → online (shared table), local (this phone only: no database yet), or error (retry). */
export type RealmMode = 'loading' | 'online' | 'local' | 'error';

const chatEntry = (c: RealmChatDto): LogEntry => ({ id: `chat-${c.id}`, at: c.at, kind: 'chat', who: c.seat, text: c.text });

const wait = (ms: number) => new Promise((r) => window.setTimeout(r, ms));

const readLocal = (): { doc: RealmDoc; chat: LogEntry[] } | null => {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_KEY) ?? 'null');
  } catch {
    return null;
  }
};

/**
 * The shared table: what's on it, which seat is yours, and how to act. Every move is written to the
 * database before the other phone is nudged, so a refresh (or a phone that was asleep) always finds
 * the truth. `onReact` receives the other person's stickers.
 */
export function useRealmGame(myName: string | null, onReact: (sticker: string, seat: number) => void) {
  const [state, setState] = useState<RealmState | null>(null);
  const [mode, setMode] = useState<RealmMode>('loading');
  const [mySeat, setSeat] = useState(0);
  const [chat, setChat] = useState<LogEntry[]>([]);
  const [notice, setNotice] = useState<string | null>(null);

  const shown = useRef<RealmState | null>(null);
  const table = useRef<{ id: string; version: number } | null>(null);
  const online = useRef(false);
  const behind = useRef(false); // a newer table arrived while a beat was playing
  const writes = useRef<Promise<void>>(Promise.resolve());
  const send = useRef<(e: RealmEvent) => void>(() => {});
  const react = useRef(onReact);
  useEffect(() => {
    react.current = onReact;
  });

  const show = useCallback((next: RealmState | null) => {
    shown.current = next;
    setState(next);
  }, []);

  /** Read the table. Plays the other phone's last move if we're exactly one behind, else snaps. */
  const load = useCallback(async () => {
    const t = await realmApi.current<RealmDoc>();
    online.current = true;
    setMode('online');
    if (!t) {
      table.current = null;
      show(null);
      setChat([]);
      return;
    }
    setSeat(t.seat);
    setChat(t.chat.map(chatEntry));
    const had = table.current;
    if (had?.id === t.id && t.version <= had.version) return;
    const now = shown.current;
    if (now?.held) {
      behind.current = true;
      return;
    }
    table.current = { id: t.id, version: t.version };
    show(now && had?.id === t.id && t.version === had.version + 1 ? replay(now, t.doc) : fromDoc(t.doc));
  }, [show]);

  const refresh = useCallback(() => {
    if (online.current) load().catch(() => {});
  }, [load]);

  const connect = useCallback(() => {
    load().catch((e: { code?: string }) => {
      // The database doesn't have the game yet: play on this phone, and keep it across refreshes
      if (e?.code === 'PGRST202') {
        const saved = readLocal();
        show(saved ? fromDoc(saved.doc) : null);
        setChat(saved?.chat ?? []);
        setMode('local');
      } else setMode('error');
    });
  }, [load, show]);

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

  const room = usePresenceRoom<RealmEvent>('realm', EVENTS, mode === 'online', myName, {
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
    (doc: RealmDoc) => {
      if (!online.current) {
        localStorage.setItem(LOCAL_KEY, JSON.stringify({ doc, chat: readLocal()?.chat ?? [] }));
        return;
      }
      writes.current = writes.current.then(async () => {
        const mine = table.current;
        if (!mine) return;
        for (let tries = 0; ; tries += 1) {
          try {
            const version = await realmApi.move(mine.id, mine.version, doc);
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
    [load],
  );

  const act = useCallback(
    (a: Action) => {
      const now = shown.current;
      if (!now) return;
      const next = reduce(now, a);
      if (next === now) return;
      show(next);
      if (a.type === 'diceSettled' || a.type === 'arrived') {
        if (!next.held && behind.current) {
          behind.current = false;
          refresh();
        }
        return;
      }
      publish(toDoc(next));
    },
    [publish, refresh, show],
  );

  /** Start a new tale (replacing the one on the table). */
  const begin = useCallback(async (rules: HouseRules) => {
    const people = online.current ? await realmApi.players() : [{ id: '', name: 'Max' }, { id: '', name: 'Saumi' }];
    const fresh = reduce(fromDoc(newDoc([people[0].name, people[1].name], rules)), { type: 'start', now: Date.now() });
    if (!online.current) {
      localStorage.removeItem(LOCAL_KEY);
      setChat([]);
      show(fresh);
      publish(toDoc(fresh));
      return;
    }
    await realmApi.start(people.map((p) => p.id), toDoc(fresh), table.current?.id ?? null);
    table.current = null;
    shown.current = null;
    await load();
    send.current({ type: 'moved' });
  }, [load, publish, show]);

  const say = useCallback(
    async (text: string) => {
      if (!online.current) {
        const line: LogEntry = { id: crypto.randomUUID(), at: Date.now(), kind: 'chat', who: shown.current?.actor ?? 0, text };
        setChat((c) => {
          const next = [...c, line].slice(-80);
          if (shown.current) localStorage.setItem(LOCAL_KEY, JSON.stringify({ doc: toDoc(shown.current), chat: next }));
          return next;
        });
        return;
      }
      const mine = table.current;
      if (!mine) return;
      try {
        await realmApi.say(mine.id, text);
        send.current({ type: 'said' });
        refresh();
      } catch {
        setNotice('No signal. That message didn’t send.');
      }
    },
    [refresh],
  );

  // Passing one phone around, "you" are whoever the game is waiting for
  const seat = mode === 'local' ? (state?.actor ?? 0) : mySeat;

  const sendReaction = useCallback(
    (sticker: string) => {
      react.current(sticker, seat);
      send.current({ type: 'react', sticker, seat });
    },
    [seat],
  );

  return { state, mode, seat, chat, notice, partner: room.partner, act, begin, say, sendReaction, retry };
}
