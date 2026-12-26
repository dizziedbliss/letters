import { supabase } from './supabase';

// A tiny "room" for live, throwaway messages (strokes, fingers, who's here).
// Real: a private Supabase Realtime broadcast channel, which only signed-in users can join
// (policies in 0011). Demo: the browser's BroadcastChannel, so two tabs act like two phones.

export type LiveStatus = 'connecting' | 'live' | 'offline';

export interface LiveRoom {
  send(event: string, payload: Record<string, unknown>): void;
  leave(): void;
}

// supabase-js hands back a channel that's still closing if you ask for its topic again, and it never
// comes alive. So a new visit waits for the last one to be gone (Home and the board share a topic).
const leaving = new Map<string, Promise<unknown>>();

type Handlers = Record<string, (payload: Record<string, unknown>) => void>;

export function joinRoom(topic: string, handlers: Handlers, onStatus: (s: LiveStatus) => void): LiveRoom {
  if (import.meta.env.VITE_DEMO === '1') return joinDemoRoom(topic, handlers, onStatus);

  onStatus('connecting');
  let left = false;
  let channel: ReturnType<typeof supabase.channel> | null = null;
  // Private channels check the signed-in user's token, so hand it over first
  Promise.all([supabase.realtime.setAuth(), leaving.get(topic)])
    .catch(() => {})
    .then(() => {
      if (left) return;
      channel = supabase.channel(topic, { config: { private: true, broadcast: { self: false } } });
      for (const [event, fn] of Object.entries(handlers)) {
        channel.on('broadcast', { event }, ({ payload }) => fn(payload as Record<string, unknown>));
      }
      channel.subscribe((status) => {
        if (left) return;
        if (status === 'SUBSCRIBED') onStatus('live');
        else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') onStatus('offline');
      });
    });

  return {
    send(event, payload) {
      channel?.send({ type: 'broadcast', event, payload }).catch(() => {});
    },
    leave() {
      left = true;
      if (!channel) return;
      const gone = supabase.removeChannel(channel).catch(() => {}).finally(() => {
        if (leaving.get(topic) === gone) leaving.delete(topic);
      });
      leaving.set(topic, gone);
    },
  };
}

function joinDemoRoom(topic: string, handlers: Handlers, onStatus: (s: LiveStatus) => void): LiveRoom {
  const bc = new BroadcastChannel(`demo-${topic}`);
  bc.onmessage = (e: MessageEvent<{ event: string; payload: Record<string, unknown> }>) => handlers[e.data.event]?.(e.data.payload);
  queueMicrotask(() => onStatus('live'));
  let closed = false;
  return {
    send: (event, payload) => {
      if (!closed) bc.postMessage({ event, payload });
    },
    leave: () => {
      closed = true;
      bc.close();
    },
  };
}
