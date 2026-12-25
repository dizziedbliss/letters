import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBoard, type BoardItem, type BoardPage, type Change } from './store';

/** A stand-in for the database: same rules as get_board / save_board, and it can go offline. */
function fakeServer(pageSize = 1000) {
  const rows = new Map<string, Change & { rev: number }>();
  let rev = 0;
  const server = {
    offline: false,
    saves: [] as Change[][],
    beforeSave: null as (() => void) | null,
    write(changes: Change[]) {
      changes.forEach((c) => rows.set(c.id, { ...c, rev: ++rev }));
    },
    ids: () => [...rows.values()].filter((r) => r.item).map((r) => r.id).sort(),
    async load(since: number): Promise<BoardPage> {
      if (server.offline) throw new Error('offline');
      const news = [...rows.values()].filter((r) => r.rev > since && (since >= 0 || r.item)).sort((a, b) => a.rev - b.rev);
      const page = news.slice(0, pageSize);
      return { changes: page.map(({ id, item }) => ({ id, item })), rev: page.at(-1)?.rev ?? Math.max(since, 0), more: news.length > pageSize };
    },
    async save(changes: Change[]) {
      server.beforeSave?.();
      if (server.offline) throw new Error('offline');
      server.saves.push(changes);
      server.write(changes);
    },
  };
  return server;
}

function fakeOutbox(start: Change[] = []) {
  const box = { kept: start, read: async () => box.kept, write: (c: Change[]) => void (box.kept = c) };
  return box;
}

const item = (id: string, z = 1): BoardItem => ({ id, kind: 'stroke', z, doc: {} });
const theirs = (id: string, z = 1): Change => ({ id, item: item(id, z) });
const settle = () => vi.advanceTimersByTimeAsync(1000);

describe('the board store', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('loads a big board page by page, bottom to top', async () => {
    const server = fakeServer(2);
    server.write([theirs('a', 3), theirs('b', 1), theirs('c', 2), theirs('d', 4), theirs('e', 5)]);
    const board = createBoard(server, fakeOutbox());
    await board.start();
    expect(board.get().items.map((i) => i.id)).toEqual(['b', 'c', 'a', 'd', 'e']);
    expect(board.get()).toMatchObject({ loaded: true, sync: 'saved' });
  });

  it('shows a new item at once, on top, and saves quick ones together', async () => {
    const server = fakeServer();
    server.write([theirs('a', 7)]);
    const board = createBoard(server, fakeOutbox());
    await board.start();
    board.add('stroke', {});
    board.add('stroke', {});
    expect(board.get().items.map((i) => i.z)).toEqual([7, 8, 9]);
    expect(board.get().sync).toBe('busy');
    await settle();
    expect(server.saves.map((s) => s.length)).toEqual([2]);
    expect(board.get().sync).toBe('saved');
  });

  it('a refresh brings in what they added and removed', async () => {
    const server = fakeServer();
    server.write([theirs('a'), theirs('b')]);
    const board = createBoard(server, fakeOutbox());
    await board.start();
    server.write([{ id: 'a', item: null }, theirs('c')]);
    await board.refresh();
    expect(board.get().items.map((i) => i.id)).toEqual(['b', 'c']);
  });

  it('keeps what you drew offline, and saves it when the signal is back', async () => {
    const server = fakeServer();
    const outbox = fakeOutbox();
    const board = createBoard(server, outbox);
    await board.start();
    server.offline = true;
    const mine = board.add('stroke', {});
    await settle();
    expect(board.get().sync).toBe('failed');
    expect(outbox.kept.map((c) => c.id)).toEqual([mine.id]);
    server.offline = false;
    await vi.advanceTimersByTimeAsync(5000);
    expect(board.get().sync).toBe('saved');
    expect(server.ids()).toEqual([mine.id]);
    expect(outbox.kept).toEqual([]);
  });

  it('picks up unsaved strokes from a visit that was cut off', async () => {
    const server = fakeServer();
    const board = createBoard(server, fakeOutbox([theirs('left')]));
    await board.start();
    await settle();
    expect(board.get().items.map((i) => i.id)).toEqual(['left']);
    expect(server.ids()).toEqual(['left']);
  });

  it('erasing something you have not saved yet does not let a refresh bring it back', async () => {
    const server = fakeServer();
    server.write([theirs('a')]);
    const board = createBoard(server, fakeOutbox());
    await board.start();
    server.write([theirs('a', 5)]); // they nudge it just as you erase it
    board.remove(['a']);
    await board.refresh();
    expect(board.get().items).toEqual([]);
    expect(server.ids()).toEqual([]);
  });

  it('a change made while a save is on its way still goes out', async () => {
    const server = fakeServer();
    const board = createBoard(server, fakeOutbox());
    await board.start();
    const first = board.add('stroke', {});
    server.beforeSave = () => {
      server.beforeSave = null;
      board.remove([first.id]); // erased mid-save
    };
    await settle();
    expect(server.ids()).toEqual([]);
    expect(board.get()).toMatchObject({ items: [], sync: 'saved' });
  });

  it('leaving saves right away and then stops retrying', async () => {
    const server = fakeServer();
    const outbox = fakeOutbox();
    const board = createBoard(server, outbox);
    await board.start();
    server.offline = true;
    board.add('stroke', {});
    board.stop();
    await settle();
    expect(vi.getTimerCount()).toBe(0);
    expect(outbox.kept).toHaveLength(1);
  });

  it('undo and redo walk back and forth through what you did', async () => {
    const board = createBoard(fakeServer(), fakeOutbox());
    await board.start();
    const a = board.add('note', { n: 1 });
    board.commit([{ id: a.id, item: { ...a, doc: { n: 2 } } }]);
    board.undo();
    expect(board.item(a.id)?.doc).toEqual({ n: 1 });
    board.undo();
    expect(board.get()).toMatchObject({ items: [], canUndo: false, canRedo: true });
    board.redo();
    board.redo();
    expect(board.item(a.id)?.doc).toEqual({ n: 2 });
    expect(board.get().canRedo).toBe(false);
  });

  it('undo never touches their work, or brings back what they removed', async () => {
    const server = fakeServer();
    const board = createBoard(server, fakeOutbox());
    await board.start();
    const mine = board.add('note', { n: 1 });
    board.commit([{ id: mine.id, item: { ...mine, doc: { n: 2 } } }]);
    await settle();
    server.write([theirs('b', 9), { id: mine.id, item: null }]);
    await board.refresh();
    board.undo(); // my edit, to a note they have since removed
    expect(board.get().items.map((i) => i.id)).toEqual(['b']);
  });

  it('typing is one step, however many letters', async () => {
    const board = createBoard(fakeServer(), fakeOutbox());
    await board.start();
    const a = board.add('note', { text: '' });
    const before = [{ id: a.id, item: board.item(a.id)! }];
    for (const text of ['h', 'hi', 'hii']) board.nudge([{ id: a.id, item: { ...a, doc: { text } } }]);
    board.record(before);
    board.undo();
    expect(board.item(a.id)?.doc).toEqual({ text: '' });
    board.record([{ id: a.id, item: board.item(a.id)! }]); // opened and closed without typing
    expect(board.get().canRedo).toBe(true);
  });
});
