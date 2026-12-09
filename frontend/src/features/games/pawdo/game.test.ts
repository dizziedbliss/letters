import { describe, expect, it } from 'vitest';
import { CUCUMBER, FISH, HOME, SAFE, ZOOM, YARD, cellOf } from './board';
import { fromDoc, movable, newDoc, reduce, replay, settle, toDoc, type PawState, type Rules, type Seat } from './game';

const CLASSIC: Rules = { quick: false, chaos: false };
const QUICK: Rules = { quick: true, chaos: false };
const CHAOS: Rules = { quick: false, chaos: true };

/** A table with the cats placed where a test wants them, seat 0 to throw. */
function table(a = [YARD, YARD, YARD, YARD], b = [YARD, YARD, YARD, YARD], rules = CLASSIC, turn: Seat = 0): PawState {
  const doc = newDoc(['Max', 'Saumi'], rules);
  return fromDoc({ ...doc, cats: [a, b], turn });
}
/** Throw, then let the animations finish. */
const roll = (s: PawState, value: number) => settle(reduce(s, { type: 'roll', value }));
const pick = (s: PawState, cat: number) => settle(reduce(s, { type: 'pick', cat }));

/** Where seat 1 must stand to be on the same square as seat 0 at `progress`. */
const facing = (progress: number) => (progress + 26) % 52;

describe('leaving the yard', () => {
  it('needs a six, and the six rolls again', () => {
    expect(roll(table(), 5).doc).toMatchObject({ turn: 1, rolled: false });
    const out = roll(table(), 6);
    expect(out.doc.cats[0].filter((p) => p === 0)).toHaveLength(1); // all four are the same choice: it just goes
    expect(out.doc).toMatchObject({ turn: 0, rolled: false });
  });

  it('starts one cat outside in Quick, and a one also lets cats out', () => {
    const s = fromDoc(newDoc(['Max', 'Saumi'], QUICK));
    expect(s.doc.cats[0]).toEqual([0, YARD, YARD, YARD]);
    const t = roll(table([YARD, YARD, YARD, YARD], undefined, QUICK), 1);
    expect(t.doc.cats[0]).toContain(0);
    expect(t.doc.turn).toBe(1);
  });
});

describe('moving', () => {
  it('asks which cat when there is a real choice', () => {
    const s = roll(table([3, 10, YARD, YARD]), 4);
    expect(s.phase).toBe('pick');
    expect(movable(s.doc)).toEqual([0, 1]);
    const after = pick(s, 1);
    expect(after.doc.cats[0]).toEqual([3, 14, YARD, YARD]);
    expect(after.doc.turn).toBe(1);
  });

  it('ignores a cat that cannot move', () => {
    const s = roll(table([3, 10, YARD, YARD]), 4);
    expect(reduce(s, { type: 'pick', cat: 2 })).toBe(s);
  });

  it('needs the exact number to get home', () => {
    expect(roll(table([54, YARD, YARD, YARD]), 3).doc.cats[0][0]).toBe(54);
    expect(roll(table([54, YARD, YARD, YARD]), 2).doc.cats[0][0]).toBe(HOME);
  });

  it('wins when the fourth cat is home', () => {
    const s = roll(table([HOME, HOME, HOME, 55]), 1);
    expect(s.doc.winner).toBe(0);
    expect(s.phase).toBe('over');
  });

  it('loses the turn on a third six in a row', () => {
    let s = roll(table([5, YARD, YARD, YARD]), 6);
    s = s.phase === 'pick' ? pick(s, 0) : s;
    s = roll(s, 6);
    s = s.phase === 'pick' ? pick(s, 0) : s;
    const before = s.doc.cats[0];
    s = roll(s, 6);
    expect(s.doc.cats[0]).toEqual(before);
    expect(s.doc.turn).toBe(1);
  });
});

describe('catching', () => {
  it('sends the other cat home and rolls again', () => {
    const s = roll(table([2, YARD, YARD, YARD], [facing(5), YARD, YARD, YARD]), 3);
    expect(cellOf(0, 5)).toBe(cellOf(1, facing(5)));
    expect(s.doc.cats[1][0]).toBe(YARD);
    expect(s.doc.turn).toBe(0);
  });

  it('leaves cats alone on a star', () => {
    expect(SAFE.has(8)).toBe(true);
    const s = roll(table([5, YARD, YARD, YARD], [facing(8), YARD, YARD, YARD]), 3);
    expect(s.doc.cats[1][0]).toBe(facing(8));
    expect(s.doc.turn).toBe(1);
  });
});

describe('chaos tiles', () => {
  it('are placed the same way for both seats and never on a safe square', () => {
    for (const set of [ZOOM, CUCUMBER, FISH]) {
      expect(set.every((c) => !SAFE.has(c))).toBe(true);
      expect(set.map((c) => (c + 26) % 52).sort((x, y) => x - y)).toEqual([...set].sort((x, y) => x - y));
    }
  });

  it('do nothing when switched off', () => {
    expect(roll(table([1, YARD, YARD, YARD]), 3).doc.cats[0][0]).toBe(4);
  });

  it('zoom ahead, flee a cucumber, and a fish rolls again', () => {
    expect(roll(table([1, YARD, YARD, YARD], undefined, CHAOS), 3).doc.cats[0][0]).toBe(ZOOM[0] + 4);
    expect(roll(table([8, YARD, YARD, YARD], undefined, CHAOS), 3).doc.cats[0][0]).toBe(CUCUMBER[0] - 5);
    const fish = roll(table([3, YARD, YARD, YARD], undefined, CHAOS), 3);
    expect(fish.doc.cats[0][0]).toBe(FISH[0]);
    expect(fish.doc.turn).toBe(0);
  });
});

describe('the other phone', () => {
  it('replays a throw from the table before it', () => {
    const before = table([3, YARD, YARD, YARD]);
    const mine = reduce(before, { type: 'roll', value: 4 });
    const theirs = replay(before, toDoc(mine));
    expect(theirs.phase).toBe('rolling');
    expect(theirs.cats[0][0]).toBe(3); // still where it was until the die lands
    const walking = reduce(theirs, { type: 'diceSettled' });
    expect(walking.phase).toBe('moving');
    expect(reduce(walking, { type: 'arrived' }).cats[0][0]).toBe(7);
  });

  it('holds a second throw until the first has played out', () => {
    const rolling = reduce(table([3, YARD, YARD, YARD]), { type: 'roll', value: 4 });
    expect(reduce(rolling, { type: 'roll', value: 2 })).toBe(rolling);
  });
});
