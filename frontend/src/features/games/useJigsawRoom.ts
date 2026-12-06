import { useCallback, useEffect, useRef, useState } from 'react';
import { joinRoom, type LiveRoom, type LiveStatus } from '../../lib/live';

/** What travels on the "jigsaw" channel. Positions are in cells, so any screen size agrees. */
export type JigsawEvent =
  | { type: 'grab'; piece: number }
  | { type: 'move'; piece: number; x: number; y: number }
  | { type: 'drop'; piece: number; x: number; y: number; placed: boolean }
  /** Someone started a new puzzle: fetch it. */
  | { type: 'fresh' };

type Listener = (e: JigsawEvent) => void;

const EVENTS = ['grab', 'move', 'drop', 'fresh'] as const;

/**
 * Joins the live channel while `active`. `listen` hands you every message from the other
 * person (return the unsubscribe), `send` broadcasts one. One room is shared by the page and
 * the board, because a second join of the same channel would fight the first.
 */
export function useJigsawRoom(active: boolean) {
  const [status, setStatus] = useState<LiveStatus>('connecting');
  const room = useRef<LiveRoom | null>(null);
  const listeners = useRef(new Set<Listener>());

  useEffect(() => {
    if (!active) return;
    const handlers = Object.fromEntries(
      EVENTS.map((type) => [type, (p: Record<string, unknown>) => listeners.current.forEach((fn) => fn({ ...p, type } as JigsawEvent))]),
    );
    const r = joinRoom('jigsaw', handlers, setStatus);
    room.current = r;
    return () => {
      r.leave();
      room.current = null;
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

  return { status, send, listen };
}
