import { describe, expect, it } from 'vitest';
import { TILES } from './board';
import { canBuild, initialState, reduce, type Action, type RealmState } from './game';
import { buildBoard } from './engine/themes/buildBoard.utils';
import { realmTheme } from './engine/themes/realm.theme';
import { SpaceKind } from './engine/types/game.enums';

/** Plays the UI's side of the contract: whatever the screen offers in this phase, do the sensible thing. */
const step = (s: RealmState, rng: () => number): RealmState => {
  const die = () => 1 + Math.floor(rng() * 6);
  const go = (a: Action) => reduce(s, a);
  switch (s.phase) {
    case 'intro': return go({ type: 'start', now: 0 });
    case 'roll': return go({ type: 'roll', a: die(), b: die() });
    case 'rolling': return go({ type: 'diceSettled' });
    case 'moving': return go({ type: 'arrived' });
    case 'decide': {
      const tile = s.pending?.kind === 'buy' ? s.pending.tile : -1;
      return s.players[s.turn].gold >= (TILES[tile].price ?? Infinity) + 100 ? go({ type: 'buy' }) : go({ type: 'pass' });
    }
    case 'card': return go({ type: 'applyCard' });
    case 'done': {
      const mine = Object.keys(s.holdings).map(Number).find((t) => canBuild(s, t));
      return mine !== undefined && rng() < 0.5 ? go({ type: 'build', tile: mine }) : go({ type: 'endTurn' });
    }
    case 'over': return s;
  }
};

const seeded = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};

describe('the board data matches the engine economics', () => {
  const board = buildBoard(realmTheme);

  it('has the same square kinds, prices and tolls in both places', () => {
    expect(board).toHaveLength(TILES.length);
    board.forEach((space, i) => {
      const tile = TILES[i];
      expect(space.name).toBe(tile.name);
      if ('price' in space) expect(space.price).toBe(tile.price);
      if (space.kind === SpaceKind.Tax) expect(space.amount).toBe(tile.tax);
      if (space.kind === SpaceKind.Street) {
        const r = space.rents;
        expect([r.baseRent, r.with1House, r.with2Houses, r.with3Houses, r.with4Houses, r.withHotel]).toEqual(tile.rent);
      }
    });
  });
});

describe('playing through the adapter', () => {
  it.each([1, 5, 12])('never gets stuck and keeps its promises (seed %i)', (seed) => {
    const rng = seeded(seed);
    let s = initialState(['Max', 'Saumi']);
    let steps = 0;
    for (; steps < 6000 && s.phase !== 'over'; steps += 1) {
      const next = step(s, rng);
      // A beat that changes nothing is a stuck table.
      expect(next).not.toBe(s);
      s = next;
      expect(s.players[0].gold).toBeGreaterThanOrEqual(0);
      expect(s.players[1].gold).toBeGreaterThanOrEqual(0);
      // The deed or card only shows once the pawn has landed.
      if (s.held) expect(s.pending).toBeNull();
      if (s.phase === 'decide') expect(s.pending?.kind).toBe('buy');
      if (s.phase === 'card') expect(s.pending?.kind).toBe('card');
    }
    expect(steps).toBeGreaterThan(200);
    expect(s.log.length).toBeGreaterThan(50);
  });

  it('shows the move from the old state until the pawn lands', () => {
    let s = reduce(initialState(['Max', 'Saumi']), { type: 'start', now: 0 });
    const from = s.players[s.turn].pos;
    const who = s.turn;
    s = reduce(s, { type: 'roll', a: 3, b: 4 });
    expect(s.phase).toBe('rolling');
    expect(s.path).toEqual([from + 1, from + 2, from + 3, from + 4, from + 5, from + 6, from + 7].map((n) => n % 40));
    expect(s.players[who].pos).toBe(from);
    s = reduce(s, { type: 'diceSettled' });
    expect(s.phase).toBe('moving');
    s = reduce(s, { type: 'arrived' });
    expect(s.players[who].pos).toBe(7);
    expect(s.held).toBeNull();
  });
});
