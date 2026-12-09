import { describe, expect, it } from 'vitest';
import { TILES } from './board';
import { fromDoc, newDoc, recap, reduce, replay, seatIds, siteActions, toDoc, winnerOf, type Action, type RealmState } from './game';
import { minimumBidFor } from './engine/rules/auctionBids.utils';
import { getPlacementSites } from './engine/rules/buildings.utils';
import { buildBoard } from './engine/themes/buildBoard.utils';
import { realmTheme } from './engine/themes/realm.theme';
import { GameCommandType, PendingDecisionType, PropertyAction, SpaceKind } from './engine/types/game.enums';
import type { RuntimeGameCommand, TradeState } from './engine/types/game.interfaces';

const table = () => fromDoc(newDoc(['Max', 'Saumi']));
const started = () => reduce(table(), { type: 'start', now: 0 });
const command = (s: RealmState, c: RuntimeGameCommand) => reduce(s, { type: 'command', command: c });
/** What the other phone receives. */
const wire = (s: RealmState) => JSON.parse(JSON.stringify(toDoc(s))) as ReturnType<typeof toDoc>;
const land = (s: RealmState) => reduce(reduce(s, { type: 'diceSettled' }), { type: 'arrived' });

/** The sites on which this seat may do `action` now. */
const sitesFor = (s: RealmState, seat: number, action: PropertyAction) =>
  Object.keys(s.holdings)
    .map(Number)
    .flatMap((tile) =>
      siteActions(s, tile, seat)
        .filter((a) => a.action === action && a.isEnabled)
        .map((a) => ({ type: a.command, spaceId: s.engine.board[tile].id }) as RuntimeGameCommand),
    );

/** Plays the screens' side of the contract: whatever is offered in this phase, do the sensible thing. */
const step = (s: RealmState, rng: () => number): RealmState => {
  const die = () => 1 + Math.floor(rng() * 6);
  const go = (a: Action) => reduce(s, a);
  const me = s.players[s.actor];
  switch (s.phase) {
    case 'intro': return go({ type: 'start', now: 0 });
    case 'roll': return go({ type: 'roll', a: die(), b: die() });
    case 'rolling': return go({ type: 'diceSettled' });
    case 'moving': return go({ type: 'arrived' });
    case 'decide': {
      const tile = s.pending?.kind === 'buy' ? s.pending.tile : -1;
      const wants = me.gold >= (TILES[tile].price ?? Infinity) + 100;
      return command(s, { type: wants ? GameCommandType.BuyLandedAsset : GameCommandType.DeclineLandedAsset });
    }
    case 'card': return go({ type: 'applyCard' });
    case 'auction': {
      const auction = s.engine.auctionState!;
      const bid = minimumBidFor(auction);
      return bid <= 120 && bid <= me.gold
        ? command(s, { type: GameCommandType.SubmitAuctionBid, amount: bid })
        : command(s, { type: GameCommandType.PassAuction });
    }
    case 'debt': {
      const d = s.engine.pendingDecision;
      if (d.type !== PendingDecisionType.AssetLiquidation) return s;
      if (me.gold >= d.amountDue) return command(s, { type: GameCommandType.SettleDebt });
      const raise = [...sitesFor(s, s.actor, PropertyAction.Sell), ...sitesFor(s, s.actor, PropertyAction.Mortgage)][0];
      return command(s, raise ?? { type: GameCommandType.ConfirmBankruptcy });
    }
    case 'place': {
      const d = s.engine.pendingDecision;
      if (d.type !== PendingDecisionType.BuildingPlacement) return s;
      const [site] = getPlacementSites(s.engine, d.playerId, d.buildingKind);
      return command(s, { type: GameCommandType.ChooseBuildingSite, spaceId: site.spaceId });
    }
    case 'trade': return command(s, { type: GameCommandType.RejectTrade });
    case 'done': {
      const [build] = sitesFor(s, s.turn, PropertyAction.Build);
      return build && rng() < 0.5 ? command(s, build) : command(s, { type: GameCommandType.EndTurn });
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
    let s = table();
    let steps = 0;
    for (; steps < 2500 && s.phase !== 'over'; steps += 1) {
      const next = step(s, rng);
      // A beat that changes nothing is a stuck table.
      expect(next, `stuck in ${s.phase}`).not.toBe(s);
      s = next;
      expect(s.players[0].gold).toBeGreaterThanOrEqual(0);
      expect(s.players[1].gold).toBeGreaterThanOrEqual(0);
      // The deed or card only shows once the pawn has landed.
      if (s.held) expect(s.pending).toBeNull();
      if (s.phase === 'decide') expect(s.pending?.kind).toBe('buy');
      if (s.phase === 'card') expect(s.pending?.kind).toBe('card');
      // A refresh at any resting moment lands on the same table.
      if (!s.held && steps % 25 === 0) {
        const again = fromDoc(wire(s));
        expect([again.phase, again.actor, again.players, again.holdings]).toEqual([s.phase, s.actor, s.players, s.holdings]);
      }
    }
    expect(steps).toBeGreaterThan(200);
    expect(s.log.length).toBeGreaterThan(50);
  });

  it('shows the move from the old state until the pawn lands', () => {
    let s = started();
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

describe('house rules', () => {
  const rules = { startingGold: 700, wages: 400, bail: 200 };
  const tale = () => reduce(fromDoc(newDoc(['Max', 'Saumi'], rules)), { type: 'start', now: 0 });

  it('deals the chosen gold and pays the chosen wages for passing the inn', () => {
    const s = tale();
    expect(s.players.map((p) => p.gold)).toEqual([700, 700]);
    // stand the player two squares short of the inn, then throw past it
    const doc = wire(s);
    const id = doc.engine.playerOrder[doc.engine.activePlayerIndex];
    doc.engine.players[id].position = 38;
    const after = land(reduce(fromDoc(doc), { type: 'roll', a: 1, b: 2 }));
    expect(after.players[s.turn].gold).toBe(700 + 400);
  });

  it('charges the chosen bribe to leave the Dungeon', () => {
    const doc = wire(tale());
    const id = doc.engine.playerOrder[doc.engine.activePlayerIndex];
    Object.assign(doc.engine.players[id], { inJail: true, position: 10 });
    const s = fromDoc(doc);
    const out = command(s, { type: GameCommandType.PayJailFine });
    expect(out.players[s.turn].gold).toBe(700 - 200);
  });

  it('plays a tale saved before the rules could be chosen by the usual ones', () => {
    const doc = wire(tale());
    delete doc.engine.rules;
    const id = doc.engine.playerOrder[doc.engine.activePlayerIndex];
    doc.engine.players[id].position = 38;
    const s = fromDoc(doc);
    expect(land(reduce(s, { type: 'roll', a: 1, b: 2 })).players[s.turn].gold).toBe(700 + 200);
  });
});

describe('two phones', () => {
  it('replays the other phone’s throw as the same beat, ending on the same table', () => {
    const watcher = started();
    const roller = reduce(watcher, { type: 'roll', a: 2, b: 3 });
    // the record is written as the dice leave the hand: it already holds where they land
    const seen = replay(watcher, wire(roller));
    expect(seen.phase).toBe('rolling');
    expect(seen.path).toEqual(roller.path);
    expect(seen.players[seen.turn].pos).toBe(0);
    expect(land(seen).players).toEqual(land(roller).players);
    expect(land(seen).phase).toBe(land(roller).phase);
  });

  it('ignores a command the rules refuse', () => {
    const s = started();
    expect(command(s, { type: GameCommandType.EndTurn })).toBe(s);
    expect(command(s, { type: GameCommandType.PassAuction })).toBe(s);
  });

  it('hands the decision to the other seat for a trade', () => {
    const s = started();
    const ids = seatIds(s.engine);
    const payload: TradeState = {
      proposerPlayerId: ids[s.turn],
      recipientPlayerId: ids[1 - s.turn],
      offeredCash: 50,
      requestedCash: 0,
      offeredSpaceIds: [],
      requestedSpaceIds: [],
      offeredJailCards: 0,
      requestedJailCards: 0,
    };
    const offered = command(s, { type: GameCommandType.ProposeTrade, payload });
    expect(offered.phase).toBe('trade');
    expect(offered.actor).toBe(1 - s.turn);
    const done = command(offered, { type: GameCommandType.AcceptTrade });
    expect(done.players[1 - s.turn].gold).toBe(s.players[1 - s.turn].gold + 50);
  });

  it('ends on wealth only when both agree', () => {
    const asked = reduce(started(), { type: 'call', by: 0 });
    expect(asked.actor).toBe(1);
    const kept = reduce(asked, { type: 'answerCall', agree: false });
    expect([kept.call, winnerOf(kept)]).toEqual([null, null]);
    const counted = reduce(asked, { type: 'answerCall', agree: true });
    expect(counted.phase).toBe('over');
    expect(winnerOf(fromDoc(wire(counted)))).toBe(0); // level on gold: the first seat takes it
  });
});

describe('what shows under the board', () => {
  it('keeps the last move on show when the turn passes', () => {
    let s = reduce(started(), { type: 'roll', a: 1, b: 2 });
    s = reduce(reduce(s, { type: 'diceSettled' }), { type: 'arrived' });
    const move = recap(s.log).lines.map((e) => e.text);
    s = command(s, { type: GameCommandType.DeclineLandedAsset });
    for (let i = 0; i < 4 && s.phase === 'auction'; i++) {
      s = command(s, { type: GameCommandType.PassAuction });
    }
    const before = recap(s.log).lines.map((e) => e.text);
    s = command(s, { type: GameCommandType.EndTurn });
    const { turn, lines } = recap(s.log);
    expect(move.length).toBeGreaterThan(0);
    expect(turn?.text).toContain(s.players[s.turn].name);
    expect(lines.map((e) => e.text)).toEqual(before);
  });

  it('starts a fresh story once the next player throws', () => {
    let s = reduce(started(), { type: 'roll', a: 4, b: 6 });
    s = reduce(reduce(s, { type: 'diceSettled' }), { type: 'arrived' });
    s = command(s, { type: GameCommandType.EndTurn });
    const old = recap(s.log).lines.map((e) => e.id);
    s = reduce(s, { type: 'roll', a: 1, b: 2 });
    expect(recap(s.log).turn).toBeUndefined();
    expect(recap(s.log).lines.some((e) => old.includes(e.id))).toBe(false);
  });
});
