// The thin layer between the UI and the rules engine.
//
// The engine (./engine) is a pure reducer that resolves a whole turn in one command. The UI wants the
// turn in beats: dice tumble, the pawn hops square by square, THEN the deed or card appears. So the
// state here holds two engine states: `engine` (the truth, already resolved) and `held` (what to show
// while the beat plays). The shared record (`RealmDoc`) is only ever the truth plus a note of the last
// move, so a phone can refresh at any moment and the other phone can replay the same beat.
// Nothing here decides a rule.

import { TILES, pathFrom } from './board';
import { line } from './lore';
import { getExpectedActorId, getAssetHolderId } from './engine/rules/actor.utils';
import { createGameState, executeGameCommand } from './engine/rules/gameEngine';
import { getNetWorth } from './engine/rules/holdings.utils';
import { rulesOf } from './engine/rules/houseRules';
import { getSiteActions } from './engine/rules/playerActions.utils';
import { SeededRandomSource, type RandomSource } from './engine/rules/rng';
import { CardEffectKind, GameCommandType, PendingDecisionType, TurnPhase } from './engine/types/game.enums';
import type { DeckCard, GameState, HouseRules, PlayerId, RuntimeGameCommand } from './engine/types/game.interfaces';

export interface Player {
  name: string;
  title: string;
  color: string;
  gold: number;
  pos: number;
  inDungeon: boolean;
  pardons: number;
  bankrupt: boolean;
}

/** towers: 0–4, and 5 means a keep. */
export interface Holding {
  owner: number;
  towers: number;
  mortgaged: boolean;
}

export type Phase =
  | 'intro' | 'roll' | 'rolling' | 'moving' | 'decide' | 'card'
  | 'auction' | 'debt' | 'trade' | 'place' | 'done' | 'over';

export interface LogEntry {
  id: string;
  /** When it was said, so chat and narration interleave in order. */
  at: number;
  kind: 'dm' | 'chat';
  who?: number;
  text: string;
  /** The line that hands the turn over. It sits above the story instead of covering it. */
  passes?: boolean;
}

/** The last move, for the other phone to replay. `rolled` = the dice were thrown. */
export interface Move {
  path: number[];
  rolled: boolean;
}

export interface RealmDoc {
  engine: GameState;
  log: LogEntry[];
  dice: { a: number; b: number; id: number } | null;
  startedAt: number | null;
  /** Seat that proposed ending the tale on wealth, waiting for the other's answer. */
  call: number | null;
  /** Set when both agreed to end on wealth. Bankruptcy wins live in the engine. */
  winner: number | null;
  move: Move | null;
}

export interface RealmState extends RealmDoc {
  players: [Player, Player];
  /** Whose turn it is. */
  turn: number;
  /** Whose input the game is waiting for (may differ from `turn`: auctions, trades, debts). */
  actor: number;
  round: number;
  holdings: Record<number, Holding>;
  phase: Phase;
  doubles: number;
  /** Squares the pawn is about to hop through. */
  path: number[];
  pending: { kind: 'buy'; tile: number } | { kind: 'card'; card: DeckCard } | null;
  /** What the table shows while a beat plays (the state before the move), else null. */
  held: GameState | null;
  /** The log once the beat is over. */
  after: LogEntry[] | null;
}

export type Action =
  | { type: 'start'; now: number }
  | { type: 'roll'; a: number; b: number }
  | { type: 'diceSettled' }
  | { type: 'arrived' }
  | { type: 'applyCard' }
  /** Any other engine command: buy, bid, mortgage, trade, end turn… */
  | { type: 'command'; command: RuntimeGameCommand }
  | { type: 'call'; by: number }
  | { type: 'answerCall'; agree: boolean };

const SEATS = [
  { title: 'Arcane Wizard', color: '#b892ff' },
  { title: 'Shadow Rogue', color: '#5ee6e8' },
] as const;

const LOG_KEPT = 60;

/** The engine rolls dice by asking its random source; the UI throws the dice, so hand it those. */
const thrown = (a: number, b: number, seed: number): RandomSource => {
  const queue = [a, b];
  const fallback = new SeededRandomSource(seed);
  return { nextInt: (lo, hi) => queue.shift() ?? fallback.nextInt(lo, hi) };
};

export const seatIds = (g: GameState): PlayerId[] => Object.keys(g.players);
const activeId = (g: GameState) => g.playerOrder[g.activePlayerIndex];
const seededFor = (g: GameState) => new SeededRandomSource(g.turnNumber * 7919 + g.history.length + 1);

const entry = (text: string): LogEntry => ({ id: crypto.randomUUID(), at: Date.now(), kind: 'dm', text });
const grow = (log: LogEntry[], texts: string[]) => [...log, ...texts.map(entry)].slice(-LOG_KEPT);

/** What to show under the board: the turn note if the turn has just passed, and the last two things
 *  that happened in the latest turn anything did. */
export function recap(log: LogEntry[]): { turn?: LogEntry; lines: LogEntry[] } {
  const told = log.filter((e) => e.kind === 'dm');
  const turn = told[told.length - 1]?.passes ? told.pop() : undefined;
  const from = told.findLastIndex((e) => e.passes) + 1;
  return { turn, lines: told.slice(from).slice(-2) };
}

// --- projection: engine state → what the UI reads -----------------------------------------------

const pendingOf = (g: GameState): RealmState['pending'] => {
  const d = g.pendingDecision;
  if (d.type === PendingDecisionType.LandedUnownedProperty) {
    return { kind: 'buy', tile: g.board.findIndex((s) => s.id === d.spaceId) };
  }
  if (d.type === PendingDecisionType.CardDraw) return { kind: 'card', card: d.card };
  return null;
};

const DECISION_PHASE: Partial<Record<GameState['pendingDecision']['type'], Phase>> = {
  [PendingDecisionType.GameOver]: 'over',
  [PendingDecisionType.LandedUnownedProperty]: 'decide',
  [PendingDecisionType.CardDraw]: 'card',
  [PendingDecisionType.AuctionBid]: 'auction',
  [PendingDecisionType.AssetLiquidation]: 'debt',
  [PendingDecisionType.TradeResponse]: 'trade',
  [PendingDecisionType.BuildingPlacement]: 'place',
  [PendingDecisionType.JailChoice]: 'roll',
};

/** The UI phase the engine is resting in, once nothing is animating. */
const restingPhase = (doc: RealmDoc): Phase => {
  const g = doc.engine;
  if (doc.winner !== null || g.winnerPlayerId) return 'over';
  if (doc.startedAt === null) return 'intro';
  const byDecision = DECISION_PHASE[g.pendingDecision.type];
  if (byDecision) return byDecision;
  if (g.turn.phase === TurnPhase.AwaitRoll) return 'roll';
  if (g.turn.phase === TurnPhase.AwaitExtraRollOrEnd && g.turn.canRollAgain) return 'roll';
  return 'done';
};

interface Beat {
  held: GameState;
  phase: 'rolling' | 'moving';
  /** What the log reads while the beat plays; `doc.log` is what it reads after. */
  log: LogEntry[];
}

const project = (doc: RealmDoc, beat?: Beat): RealmState => {
  const shown = beat?.held ?? doc.engine;
  const ids = seatIds(shown);
  const index = new Map(shown.board.map((s, i) => [s.id, i]));
  const holdings: Record<number, Holding> = {};
  for (const [spaceId, o] of Object.entries(shown.ownership)) {
    if (o.ownerPlayerId) {
      holdings[index.get(spaceId)!] = { owner: ids.indexOf(o.ownerPlayerId), towers: o.buildLevel, mortgaged: o.mortgaged };
    }
  }
  const players = ids.map((id, i) => {
    const p = shown.players[id];
    return {
      name: p.name,
      ...SEATS[i],
      gold: p.cash,
      pos: p.position,
      inDungeon: p.inJail,
      pardons: p.jailFreeCards.length,
      bankrupt: p.isBankrupt,
    };
  }) as [Player, Player];
  const turn = ids.indexOf(activeId(shown));
  const expected = getExpectedActorId(doc.engine);
  return {
    ...doc,
    players,
    turn,
    actor: doc.call !== null ? 1 - doc.call : expected ? ids.indexOf(expected) : turn,
    round: Math.ceil(shown.turnNumber / 2),
    holdings,
    phase: beat?.phase ?? restingPhase(doc),
    doubles: shown.turn.doublesCount,
    path: beat ? (doc.move?.path ?? []) : [],
    pending: beat ? null : pendingOf(doc.engine),
    log: beat?.log ?? doc.log,
    held: beat?.held ?? null,
    after: beat ? doc.log : null,
  };
};

/** What both phones keep. Safe to call mid-beat: it always describes where the beat ends. */
export const toDoc = (s: RealmState): RealmDoc => ({
  engine: s.engine,
  log: s.after ?? s.log,
  dice: s.dice,
  startedAt: s.startedAt,
  call: s.call,
  winner: s.winner,
  move: s.move,
});

export const fromDoc = (doc: RealmDoc): RealmState => project(doc);

/** The other phone moved: play the same beat from what we're showing now. */
export const replay = (shown: RealmState, doc: RealmDoc): RealmState =>
  doc.move
    ? project(doc, { held: shown.engine, phase: doc.move.rolled ? 'rolling' : 'moving', log: shown.log })
    : project(doc);

export function newDoc(names: [string, string], rules?: HouseRules): RealmDoc {
  const engine = createGameState(
    {
      name: 'Gold & Glory',
      playerConfigs: names.map((name) => ({ name })),
      themeId: 'realm',
      rules,
      createdAt: new Date().toISOString(),
    },
    new SeededRandomSource(Date.now() % 2147483647)
  );
  return { engine, log: [], dice: null, startedAt: null, call: null, winner: null, move: null };
}

// --- narration ----------------------------------------------------------------------------------

/** The dungeon master's account of a walk, read off the states either side of it. */
const narrateWalk = (before: GameState, after: GameState, path: number[]): string[] => {
  const id = activeId(before);
  const me = before.players[id];
  const other = seatIds(before).map((i) => before.players[i].name).find((n) => n !== me.name) ?? '';
  const tile = TILES[path[path.length - 1]];
  const forward = (path[0] - me.position + 40) % 40 === 1;
  const passed = forward && path.includes(0);
  const { wages } = rulesOf(before);
  const out: string[] = [];
  if (passed) out.push(line('start', { p: me.name, g: wages }));
  const v = { p: me.name, o: other, t: tile.name };
  const owned = after.ownership[after.board[tile.i].id];
  const d = after.pendingDecision;
  switch (tile.kind) {
    case 'site':
    case 'waystone':
    case 'guild': {
      if (!owned?.ownerPlayerId) out.push(line('land', v));
      else if (owned.ownerPlayerId === id) out.push(line('own', v));
      else {
        const paid = me.cash + (passed ? wages : 0) - after.players[id].cash;
        const owed = d.type === PendingDecisionType.AssetLiquidation ? d.amountDue : paid;
        if (owed > 0) out.push(line('rent', { ...v, g: owed }));
        else out.push(line('land', v));
      }
      break;
    }
    case 'tax':
      out.push(line('tax', { ...v, g: tile.tax ?? 0 }));
      break;
    case 'seized':
      out.push(line('seized', v));
      break;
    case 'rest':
      out.push(line('rest', v));
      break;
    case 'dungeon':
      out.push(line('dungeonVisit', v));
      break;
    default:
      break;
  }
  if (d.type === PendingDecisionType.AssetLiquidation) out.push(line('broke', { p: after.players[d.playerId].name }));
  if (after.turn.canRollAgain && after.turn.doublesCount > 0 && !after.players[id].inJail) {
    out.push(line('doubles', { p: me.name }));
  }
  return out;
};

const winnerName = (g: GameState) => (g.winnerPlayerId ? g.players[g.winnerPlayerId].name : null);

/** Lines for a command that moves nobody: the realm's voice where it has one, else the engine's. */
const narrateCommand = (before: GameState, after: GameState, command: RuntimeGameCommand, said: string[]): string[] => {
  const me = before.players[activeId(before)];
  const d = before.pendingDecision;
  const tileOf = (spaceId: string) => TILES[before.board.findIndex((s) => s.id === spaceId)];
  const out = ((): string[] => {
    switch (command.type) {
      case GameCommandType.BuyLandedAsset: {
        if (d.type !== PendingDecisionType.LandedUnownedProperty) return said;
        const t = tileOf(d.spaceId);
        return [line('buy', { p: me.name, t: t.name, g: t.price ?? 0 })];
      }
      case GameCommandType.DeclineLandedAsset: {
        if (d.type !== PendingDecisionType.LandedUnownedProperty) return said;
        return [line('pass', { p: me.name, t: tileOf(d.spaceId).name }), 'The deed goes under the hammer.'];
      }
      case GameCommandType.BuildHouse:
        return after.auctionState ? said : [line('build', { t: tileOf(command.spaceId).name })];
      case GameCommandType.BuildHotel:
        return after.auctionState ? said : [line('keep', { t: tileOf(command.spaceId).name })];
      case GameCommandType.PayJailFine:
        return [line('dungeonBail', { p: me.name, g: rulesOf(before).bail })];
      case GameCommandType.UseJailFreeCard:
        return [`${me.name} shows the Writ of Pardon. The jailer grumbles and opens the cell.`];
      case GameCommandType.EndTurn:
        return [line('turn', { p: after.players[activeId(after)].name })];
      default:
        return said;
    }
  })();
  const won = winnerName(after);
  return won && !before.winnerPlayerId ? [...out, line('win', { p: won })] : out;
};

// --- the reducer --------------------------------------------------------------------------------

/** Where a card's move takes the pawn, square by square. */
const cardPath = (before: GameState, card: DeckCard): number[] => {
  const pos = before.players[activeId(before)].position;
  const e = card.effect;
  if (e.kind === CardEffectKind.MoveTo) return pathFrom(pos, (e.index - pos + 40) % 40 || 40);
  if (e.kind === CardEffectKind.MoveSteps) {
    return e.steps >= 0
      ? pathFrom(pos, e.steps)
      : Array.from({ length: -e.steps }, (_, k) => (pos - k - 1 + 40) % 40);
  }
  return [];
};

/** The engine refuses an illegal command by throwing; the table then simply doesn't change. */
const attempt = (g: GameState, command: RuntimeGameCommand, random: RandomSource) => {
  try {
    return executeGameCommand(g, command, random);
  } catch {
    return null;
  }
};

export function reduce(s: RealmState, a: Action): RealmState {
  // finishing a beat
  if (a.type === 'diceSettled') {
    if (s.phase !== 'rolling' || !s.held) return s;
    return s.path.length ? { ...s, phase: 'moving' } : project(toDoc(s));
  }
  if (a.type === 'arrived') return s.held ? project(toDoc(s)) : s;

  // everything else waits for the beat to finish
  if (s.held) return s;
  const doc = toDoc(s);
  const g = s.engine;
  const me = g.players[activeId(g)];

  switch (a.type) {
    case 'start':
      if (s.phase !== 'intro') return s;
    {
      const { startingGold, wages, bail } = rulesOf(g);
      const stakes = `The stakes: ${startingGold} gp each, ${wages} gp for passing the inn, ${bail} gp to bribe the jailer.`;
      return project({ ...doc, startedAt: a.now, log: grow(doc.log, [stakes, line('opening')]), move: null });
    }

    case 'roll': {
      if (s.phase !== 'roll') return s;
      const result = attempt(
        g,
        { type: me.inJail ? GameCommandType.AttemptJailRoll : GameCommandType.RollTurnDice },
        thrown(a.a, a.b, g.turnNumber * 7919 + g.history.length + 1)
      );
      if (!result) return s;
      const engine = result.nextState;
      const after = engine.players[activeId(g)];
      const sum = a.a + a.b;
      const landed = (me.position + sum) % 40;
      // Three doubles jail the player where they stand; every other move walks the dice.
      const walked = after.position !== me.position && (!after.inJail || TILES[landed].kind === 'seized' || me.inJail);
      const path = walked ? pathFrom(me.position, sum) : [];
      const during = grow(doc.log, [line('roll', { p: me.name })]);
      const outcome = path.length
        ? narrateWalk(g, engine, path)
        : after.inJail
          ? [line(me.inJail ? 'dungeonStay' : 'seized', { p: me.name })]
          : [];
      const next: RealmDoc = {
        ...doc,
        engine,
        log: grow(during, outcome),
        dice: { a: a.a, b: a.b, id: (s.dice?.id ?? 0) + 1 },
        move: { path, rolled: true },
      };
      return project(next, { held: g, phase: 'rolling', log: during });
    }

    case 'applyCard': {
      if (s.pending?.kind !== 'card') return s;
      const card = s.pending.card;
      const result = attempt(g, { type: GameCommandType.AcknowledgeCard }, seededFor(g));
      if (!result) return s;
      const engine = result.nextState;
      const after = engine.players[activeId(g)];
      const during = grow(doc.log, [`${me.name} draws “${card.title}”. ${card.description}`]);
      const path = after.position !== me.position && !after.inJail ? cardPath(g, card) : [];
      const outcome = path.length ? narrateWalk(g, engine, path) : after.inJail && !me.inJail ? [line('seized', { p: me.name })] : [];
      const won = winnerName(engine);
      if (won) outcome.push(line('win', { p: won }));
      const next: RealmDoc = { ...doc, engine, log: grow(during, outcome), move: path.length ? { path, rolled: false } : null };
      return path.length ? project(next, { held: g, phase: 'moving', log: during }) : project(next);
    }

    case 'command': {
      if (s.phase === 'intro' || s.phase === 'over') return s;
      const result = attempt(g, a.command, seededFor(g));
      if (!result) return s;
      const engine = result.nextState;
      const said = [...result.events].reverse().map((e) => e.message);
      const log = grow(doc.log, narrateCommand(g, engine, a.command, said));
      if (a.command.type === GameCommandType.EndTurn) log[log.length - 1].passes = true;
      return project({ ...doc, engine, log, move: null });
    }

    case 'call':
      if (s.call !== null || s.phase === 'over') return s;
      return project({
        ...doc,
        call: a.by,
        log: grow(doc.log, [`${s.players[a.by].name} proposes to end the tale and count the gold.`]),
        move: null,
      });

    case 'answerCall': {
      if (s.call === null) return s;
      const answering = s.players[1 - s.call].name;
      if (!a.agree) {
        return project({ ...doc, call: null, log: grow(doc.log, [`${answering} wants one more round. The tale goes on.`]), move: null });
      }
      const [x, y] = seatIds(g).map((id) => getNetWorth(g, id));
      const winner = x >= y ? 0 : 1;
      return project({ ...doc, call: null, winner, log: grow(doc.log, [line('win', { p: s.players[winner].name })]), move: null });
    }
  }
}

// --- questions the screens ask ------------------------------------------------------------------

export const winnerOf = (s: RealmState): number | null =>
  s.winner ?? (s.engine.winnerPlayerId ? seatIds(s.engine).indexOf(s.engine.winnerPlayerId) : null);

export const netWorth = (s: RealmState, who: number) => getNetWorth(s.engine, seatIds(s.engine)[who]);

/** What this seat may do with a square right now (build, sell, mortgage, redeem), with reasons. */
export const siteActions = (s: RealmState, tile: number, seat: number) => {
  const g = s.engine;
  const id = seatIds(g)[seat];
  const space = g.board[tile];
  const calm = s.phase === 'roll' || s.phase === 'done' || s.phase === 'debt';
  if (!space || !calm || s.held || getAssetHolderId(g) !== id) return [];
  return getSiteActions(g, space.id, id);
};

export const deedsOf = (s: RealmState, who: number) =>
  Object.entries(s.holdings)
    .filter(([, h]) => h.owner === who)
    .map(([i]) => Number(i))
    .sort((x, y) => x - y);
