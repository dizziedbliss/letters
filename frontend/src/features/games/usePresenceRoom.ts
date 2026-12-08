import { useCallback, useEffect, useRef, useState } from 'react';
import { joinRoom, type LiveRoom, type LiveStatus } from '../../lib/live';

const HEARTBEAT_MS = 8000;
const GONE_MS = 20000; // no sign of them for this long = they left

type Payload = Record<string, unknown>;

/**
 * A live channel for a game you play together, joined while `active`. `listen` hands you every
 * message from the other person (return the unsubscribe), `send` broadcasts one, and `partner` is
 * who else is on that page right now (null = nobody). `events` must be a constant list.
 * `hello` is extra data to put in the heartbeat, and `onHello` receives theirs.
 */
export function usePresenceRoom<E extends { type: string }>(
  topic: string,
  events: readonly E['type'][],
  active: boolean,
  myName: string | null,
  heartbeat?: { hello: () => Payload; onHello: (p: Payload) => void },
) {
  const [status, setStatus] = useState<LiveStatus>('connecting');
  const [partner, setPartner] = useState<{ name: string } | null>(null);
  const room = useRef<LiveRoom | null>(null);
  const listeners = useRef(new Set<(e: E) => void>());
  const me = useRef(myName);
  const beatData = useRef(heartbeat);

  useEffect(() => {
    beatData.current = heartbeat;
  });

  useEffect(() => {
    me.current = myName;
    room.current?.send('here', { ...beatData.current?.hello(), name: myName }); // tell them our name once we know it
  }, [myName]);

  useEffect(() => {
    if (!active) return;
    let lastSeen = 0;
    const here = (extra: Payload = {}) => room.current?.send('here', { ...beatData.current?.hello(), ...extra, name: me.current });
    // anything from them proves they're around
    const seen = (name?: unknown) => {
      lastSeen = Date.now();
      setPartner((x) => (name ? { name: String(name) } : (x ?? { name: 'them' })));
    };
    const handlers: Record<string, (p: Payload) => void> = Object.fromEntries(
      events.map((type) => [type, (p: Payload) => {
        seen();
        listeners.current.forEach((fn) => fn({ ...p, type } as unknown as E));
      }]),
    );
    handlers.here = (p) => {
      seen(p.name);
      beatData.current?.onHello(p);
      if (p.greet) here(); // they just arrived: say hi back
    };
    handlers.bye = () => setPartner(null);

    const r = joinRoom(topic, handlers, (s) => {
      setStatus(s);
      if (s === 'live') here({ greet: true });
      else setPartner(null);
    });
    room.current = r;

    const beat = window.setInterval(() => {
      here();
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
  }, [active, topic, events]);

  const send = useCallback((e: E) => {
    const { type, ...payload } = e;
    room.current?.send(type, payload);
  }, []);

  const listen = useCallback((fn: (e: E) => void) => {
    listeners.current.add(fn);
    return () => {
      listeners.current.delete(fn);
    };
  }, []);

  return { status, partner, send, listen };
}
