import { beforeEach, expect, it, vi } from 'vitest';

// supabase-js as far as joinRoom is concerned: asking for a topic that's still open or closing gives
// the same channel back, and closing takes a moment
const fake = vi.hoisted(() => {
  const open = new Map<string, { closing: boolean; on: () => void; subscribe: (fn: (s: string) => void) => void; send: () => Promise<string> }>();
  const joined: { topic: string; stale: boolean }[] = [];
  return {
    open,
    joined,
    supabase: {
      realtime: { setAuth: async () => {} },
      channel(topic: string) {
        const had = open.get(topic);
        joined.push({ topic, stale: !!had });
        const channel = had ?? { closing: false, on() {}, subscribe: (fn: (s: string) => void) => fn('SUBSCRIBED'), send: vi.fn(async () => 'ok') };
        open.set(topic, channel);
        return channel;
      },
      async removeChannel(channel: unknown) {
        await new Promise((done) => setTimeout(done, 50));
        for (const [topic, c] of open) if (c === channel) open.delete(topic);
      },
    },
  };
});
vi.mock('./supabase', () => ({ supabase: fake.supabase }));

import { joinRoom } from './live';

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

beforeEach(() => {
  fake.open.clear();
  fake.joined.length = 0;
});

it('waits for the last visit to be gone before joining the same room', async () => {
  const first = vi.fn();
  const room = joinRoom('board', {}, first);
  await wait(5);
  expect(first).toHaveBeenLastCalledWith('live');
  room.leave();
  const second = vi.fn();
  const again = joinRoom('board', {}, second);
  await wait(10);
  expect(second).toHaveBeenLastCalledWith('connecting');
  await wait(80);
  expect(second).toHaveBeenLastCalledWith('live');
  expect(fake.joined).toEqual([{ topic: 'board', stale: false }, { topic: 'board', stale: false }]);
  again.leave();
  await wait(80);
});

it('never joins if you left before it got that far', async () => {
  const status = vi.fn();
  joinRoom('gate', {}, status).leave();
  await wait(10);
  expect(fake.joined).toEqual([]);
  expect(status).toHaveBeenCalledTimes(1);
});
