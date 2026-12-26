import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LiveStatus } from '../../lib/live';
import type { Doc } from './items';
import { createLive, GONE_MS, slide, type Live } from './live';
import { createBoard, type Board, type BoardItem, type Change } from './store';
import type { Draft } from './stroke';
import { createUi, STILL, type Ui } from './ui';
import { createView } from './view';

/** One database and one channel for everyone, like the real ones. */
function world() {
  const rows = new Map<string, Change & { rev: number }>();
  let rev = 0;
  const phones: { handlers: Record<string, (p: Record<string, unknown>) => void> }[] = [];
  const sent: string[] = [];
  const remote = {
    async load(since: number) {
      const news = [...rows.values()].filter((r) => r.rev > since && (since >= 0 || r.item)).sort((a, b) => a.rev - b.rev);
      return { changes: news.map(({ id, item }) => ({ id, item })), rev: news.at(-1)?.rev ?? Math.max(since, 0), more: false };
    },
    async save(changes: Change[]) {
      changes.forEach((c) => rows.set(c.id, { ...c, rev: ++rev }));
    },
  };
  const join = (_: string, handlers: (typeof phones)[number]['handlers'], onStatus: (s: LiveStatus) => void) => {
    const phone = { handlers };
    phones.push(phone);
    queueMicrotask(() => onStatus('live'));
    return {
      send(event: string, payload: Record<string, unknown>) {
        sent.push(event);
        const copy = JSON.stringify(payload);
        phones.filter((p) => p !== phone).forEach((p) => p.handlers[event]?.(JSON.parse(copy)));
      },
      leave: () => void phones.splice(phones.indexOf(phone), 1),
    };
  };
  const person = async (id: string) => {
    const board = createBoard(remote, { read: async () => [], write() {} });
    const ui = createUi();
    const view = createView({ x: 0, y: 0, zoom: 1 });
    const announce = vi.fn(async () => {});
    const live = createLive({ board, view, ui, announce, join });
    await board.start();
    const leave = live.start({ id, name: id });
    await vi.advanceTimersByTimeAsync(100);
    return { board, ui, view, live, announce, leave };
  };
  return { person, sent, rows };
}

const note = (id: string, x = 0): BoardItem => ({ id, kind: 'note', z: 1, doc: { x, y: 0, w: 200, h: 200, text: '' } });
const at = (b: Board, id: string) => (b.item(id)?.doc as { x: number }).x;
const seenAt = (l: Live, id: string) => (l.get().friend?.moved.get(id) as { x: number } | undefined)?.x;
const drag = (ui: Ui, item: BoardItem, x: number) => ui.set({ moved: new Map([[item.id, { ...(item.doc as Doc), x }]]) });
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

describe('the live board', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('document', Object.assign(new EventTarget(), { visibilityState: 'visible' }));
    vi.stubGlobal('window', Object.assign(new EventTarget(), { innerWidth: 1000, innerHeight: 800 }));
    vi.stubGlobal('requestAnimationFrame', (fn: (t: number) => void) => setTimeout(() => fn(performance.now()), 16));
    vi.stubGlobal('cancelAnimationFrame', clearTimeout);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('knows who is there, and when they go', async () => {
    const w = world();
    const max = await w.person('max');
    expect(max.live.get().friend).toBeNull();
    const saumi = await w.person('saumi');
    expect(max.live.get().friend?.name).toBe('saumi');
    expect(saumi.live.get().friend?.name).toBe('max');
    saumi.leave();
    expect(max.live.get().friend).toBeNull();
  });

  it('gives up on someone who went silent', async () => {
    const w = world();
    const max = await w.person('max');
    await w.person('saumi');
    vi.stubGlobal('document', Object.assign(document, { visibilityState: 'hidden' }));
    document.dispatchEvent(new Event('visibilitychange')); // both pages go to the background
    expect(max.live.get().friend).toBeNull();
    await wait(GONE_MS * 2);
    expect(max.live.get().friend).toBeNull();
  });

  it("isn't fooled by your own second device, but keeps it up to date", async () => {
    const w = world();
    const phone = await w.person('max');
    const laptop = await w.person('max');
    expect(phone.live.get().friend).toBeNull();
    phone.board.commit([{ id: 'a', item: note('a') }]);
    await wait(1000);
    expect(laptop.board.item('a')).toBeTruthy();
  });

  it('shows a change at once, before it is saved', async () => {
    const w = world();
    const max = await w.person('max');
    const saumi = await w.person('saumi');
    max.board.commit([{ id: 'a', item: note('a') }]);
    expect(w.rows.size).toBe(0);
    expect(saumi.board.item('a')).toBeTruthy();
    max.board.undo();
    expect(saumi.board.item('a')).toBeUndefined();
  });

  it('ends up the same on both when they change one thing at the same time', async () => {
    const w = world();
    const max = await w.person('max');
    const saumi = await w.person('saumi');
    max.board.commit([{ id: 'a', item: note('a') }]);
    await wait(1000);
    max.board.commit([{ id: 'a', item: note('a', 10) }]);
    await wait(200);
    saumi.board.commit([{ id: 'a', item: note('a', 20) }]);
    await wait(3000);
    expect(at(max.board, 'a')).toBe(at(saumi.board, 'a'));
  });

  it("follows their cursor and shows the stroke they're drawing, softly", async () => {
    const w = world();
    const max = await w.person('max');
    const saumi = await w.person('saumi');
    saumi.live.point({ x: 100, y: 50 });
    await wait(500);
    expect(max.live.pen()).toMatchObject({ at: { x: 100, y: 50 }, resting: false, draft: null });

    const draft: Draft = { pen: 'marker', color: '#f00', size: 6, stylus: false, points: [[0, 0, 0.5], [5, 5, 0.5]] };
    saumi.live.draw(draft);
    await wait(100);
    for (let i = 2; i < 40; i++) draft.points.push([i * 5, i * 5, 0.5]);
    saumi.live.draw(draft);
    await wait(70);
    const partly = max.live.pen().draft!.points.length;
    expect(partly).toBeGreaterThan(2);
    expect(partly).toBeLessThan(40);
    await wait(500);
    expect(max.live.pen().draft!.points).toEqual(draft.points);
    saumi.live.draw(null);
    expect(max.live.pen().draft).toBeNull();
  });

  it('shows someone arriving mid-stroke the whole stroke', async () => {
    const w = world();
    const max = await w.person('max');
    const draft: Draft = { pen: 'marker', color: '#f00', size: 6, stylus: false, points: [[0, 0, 0.5], [5, 5, 0.5], [9, 9, 0.5]] };
    max.live.draw(draft);
    const saumi = await w.person('saumi');
    draft.points.push([20, 20, 0.5]);
    max.live.draw(draft);
    await wait(600);
    expect(saumi.live.pen().draft!.points).toHaveLength(4);
  });

  it('slides what they drag, and lets go of it where it landed', async () => {
    const w = world();
    const max = await w.person('max');
    const saumi = await w.person('saumi');
    const a = note('a');
    max.board.commit([{ id: 'a', item: a }]);
    drag(max.ui, a, 100);
    await wait(80);
    expect(seenAt(saumi.live, 'a')).toBeGreaterThan(0);
    expect(seenAt(saumi.live, 'a')).toBeLessThan(100);
    expect(at(saumi.board, 'a')).toBe(0); // only on its way
    await wait(500);
    expect(seenAt(saumi.live, 'a')).toBe(100);

    max.board.commit([{ id: 'a', item: note('a', 140) }]);
    max.ui.set({ moved: STILL });
    await wait(600);
    expect(at(saumi.board, 'a')).toBe(140);
    expect(saumi.live.get().friend!.moved.size).toBe(0);
  });

  it('puts back what they called off dragging, or removed', async () => {
    const w = world();
    const max = await w.person('max');
    const saumi = await w.person('saumi');
    const [a, b] = [note('a'), note('b')];
    max.board.commit([{ id: 'a', item: a }, { id: 'b', item: b }]);
    max.ui.set({ moved: new Map([a, b].map((i) => [i.id, { ...(i.doc as Doc), x: 300 }])) });
    await wait(600);
    expect(saumi.live.get().friend!.moved.size).toBe(2);
    max.board.remove(['b']);
    max.ui.set({ moved: STILL });
    await wait(600);
    expect(saumi.live.get().friend!.moved.size).toBe(0);
    expect(at(saumi.board, 'a')).toBe(0);
  });

  it("says nothing about your pointer while you're alone", async () => {
    const w = world();
    const max = await w.person('max');
    max.live.point({ x: 1, y: 1 });
    max.view.set({ x: 5, y: 5, zoom: 1 });
    await wait(500);
    expect(w.sent).not.toContain('now');
  });

  it('buzzes the other phone once when you draw alone, and never when they are there', async () => {
    const w = world();
    const max = await w.person('max');
    max.board.commit([{ id: 'a', item: note('a') }]);
    await wait(5000);
    expect(max.announce).not.toHaveBeenCalled();
    await wait(6000);
    max.board.commit([{ id: 'b', item: note('b') }]);
    await wait(20_000);
    expect(max.announce).toHaveBeenCalledTimes(1);

    const saumi = await w.person('saumi');
    saumi.board.commit([{ id: 'c', item: note('c') }]);
    await wait(20_000);
    expect(saumi.announce).not.toHaveBeenCalled();
  });

  it('still buzzes when you leave something and go straight away', async () => {
    const w = world();
    const max = await w.person('max');
    max.board.commit([{ id: 'a', item: note('a') }]);
    max.leave();
    expect(max.announce).toHaveBeenCalledTimes(1);
  });
});

it('slides position and size, and takes the rest as it is', () => {
  const from = { x: 0, y: 0, w: 10, h: 10, color: '#000' } as Doc;
  const to = { x: 10, y: 0.1, w: 10, h: 10, color: '#fff' } as Doc;
  expect(slide(from, to, 0.5)).toEqual({ x: 5, y: 0.1, w: 10, h: 10, color: '#fff' });
  expect(slide({ ...to, x: 9.9 }, to, 0.5)).toBe(to);
});
