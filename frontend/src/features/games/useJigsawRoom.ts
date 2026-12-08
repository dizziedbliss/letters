import { useCallback, useEffect, useRef, useState } from 'react';
import { joinRoom, type LiveRoom, type LiveStatus } from '../../lib/live';

/** What travels on the "jigsaw" channel. Positions are in cells, so any screen size agrees. */
export type JigsawEvent =
  | { type: 'grab'; piece: number }
  | { type: 'move'; piece: number; x: number; y: number }
  | { type: 'drop'; piece: number; x: number; y: number; placed: boolean }
  /** Where their finger or mouse is on the table. */
  | { type: 'cursor'; x: number; y: number }
  /** Someone started a new puzzle: fetch it. */
  | { type: 'fresh' };

type Listener = (e: JigsawEvent) => void;

const EVENTS = ['grab', 'move', 'drop', 'cursor', 'fresh'] as const;
const HEARTBEAT_MS = 8000;
const GONE_MS = 20000; // no sign of them for this long = they left

/**
 * Joins the live channel while `active`. `listen` hands you every message from the other
 * person (return the unsubscribe), `send` broadcasts one. One room is shared by the page and
 * the board, because a second join of the same channel would fight the first.
 * `partner` is who else is on the Games page right now (null = nobody).
 */
export function useJigsawRoom(active: boolean, myName: string | null) {
  const [status, setStatus] = useState<LiveStatus>('connecting');
  const [partner, setPartner] = useState<{ name: string } | null>(null);
  const room = useRef<LiveRoom | null>(null);
  const listeners = useRef(new Set<Listener>());
  const me = useRef(myName);

  useEffect(() => {
    me.current = myName;
    room.current?.send('here', { name: myName }); // tell them our name once we know it
  }, [myName]);

  useEffect(() => {
    if (!active) return;
    let lastSeen = 0;
    const seen = (name: unknown) => {
      lastSeen = Date.now();
      setPartner({ name: String(name ?? 'them') });
    };
    const handlers: Record<string, (p: Record<string, unknown>) => void> = Object.fromEntries(
      EVENTS.map((type) => [type, (p: Record<string, unknown>) => listeners.current.forEach((fn) => fn({ ...p, type } as JigsawEvent))]),
    );
    handlers.here = (p) => {
      seen(p.name);
      if (p.hello) room.current?.send('here', { name: me.current }); // they just arrived: say hi back
    };
    handlers.bye = () => setPartner(null);
    // any live move also proves they're around
    for (const type of ['grab', 'move', 'drop', 'cursor'] as const) {
      const fn = handlers[type];
      handlers[type] = (p) => {
        fn(p);
        lastSeen = Date.now();
        setPartner((x) => x ?? { name: 'them' });
      };
    }

    const r = joinRoom('jigsaw', handlers, (s) => {
      setStatus(s);
      if (s === 'live') r.send('here', { name: me.current, hello: true });
      else setPartner(null);
    });
    room.current = r;

    const beat = window.setInterval(() => {
      r.send('here', { name: me.current });
      if (lastSeen && Date.now() - lastSeen > GONE_MS) setPartner(null);
    }, HEARTBEAT_MS);
    const onLeave = () => r.send('bye', {});
    window.addEventListener('pagehide', onLeave);

    return () => {
      onLeave();
      window.clearInterval(beat);
      window.removeEventListener('pagehide', onLeave);
      r.leave();
      room.current = null;
      setPartner(null);
    };
  }, [active]);

  const send = useCallback((e: JigsawEvent) => {
    const { type, ...payload } = e;
    room.current?.send(type, payload);
  }, []);

  const listen = useCallback((fn: Listener) => {
    listeners.current.add(fn);
    return () => {
      listeners.current.delete(fn);
    };
  }, []);

  return { status, partner, send, listen };
}
