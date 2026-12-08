// The thin layer between the UI and the rules engine.
//
// The engine (./engine) is a pure reducer that resolves a whole turn in one command. The UI wants the
// turn in beats: dice tumble, the pawn hops square by square, THEN the deed or card appears. So the
// state here holds two engine states: `engine` (the truth) and `held` (what to show while the beat is
// playing), and every field the UI reads is projected from one of them. Nothing here decides a rule.

import { PASS_START, TILES, pathFrom } from './board';
import { line } from './lore';
import { chooseBotCommand } from './engine/ai/botPolicy';
import { buildBlockedReason } from './engine/rules/buildings.utils';
import { createGameState, executeGameCommand } from './engine/rules/gameEngine';
import { SeededRandomSource, type RandomSource } from './engine/rules/rng';
import {
  CardEffectKind,
  GameCommandType,
  PendingDecisionType,
  TurnPhase,
} from './engine/types/game.enums';
import type { DeckCard, GameState, PlayerId, RuntimeGameCommand } from './engine/types/game.interfaces';
import { HOTEL_BUILD_LEVEL } from './engine/constants/game.constants';

export interface Player {
  name: string;
  title: string;
  color: string;
  gold: number;
  pos: number;
  inDungeon: boolean;
  dungeonTries: number;
  pardons: number;
}

/** towers: 0–4, and 5 means a keep. */
export interface Holding {
  owner: number;
  towers: number;
}

export type Phase = 'intro' | 'roll' | 'rolling' | 'moving' | 'decide' | 'card' | 'done' | 'over';

export interface LogEntry {
  id: number;
  kind: 'dm' | 'chat';
  who?: number;
  text: string;
}

export interface RealmState {
  players: [Player, Player];
  turn: number;
  round: number;
  holdings: Record<number, Holding>;
  phase: Phase;
  dice: { a: number; b: number; id: number } | null;
  doubles: number;
  /** Squares the pawn is about to hop through. */
  path: number[];
  pending: { kind: 'buy'; tile: number } | { kind: 'card'; card: DeckCard } | null;
  log: LogEntry[];
  startedAt: number | null;
  /** The engine's truth. */
  engine: GameState;
  /** What the table shows while a beat plays (the state before the move), else null. */
  held: GameState | null;
}

export type Action =
  | { type: 'start'; now: number }
  | { type: 'roll'; a: number; b: number }
  | { type: 'diceSettled' }
  | { type: 'arrived' }
  | { type: 'buy' }
  | { type: 'pass' }
  | { type: 'applyCard' }
  | { type: 'bail' }
  | { type: 'build'; tile: number }
  | { type: 'endTurn' }
  | { type: 'chat'; who: number; text: string };

const SEATS = [
  { title: 'Arcane Wizard', color: '#b892ff' },
  { title: 'Shadow Rogue', color: '#5ee6e8' },
] as const;

/** The engine rolls dice by asking its random source; the UI throws the dice, so hand it those. */
const thrown = (a: number, b: number, seed: number): RandomSource => {
  const queue = [a, b];
  const fallback = new SeededRandomSource(seed);
  return { nextInt: (lo, hi) => queue.shift() ?? fallback.nextInt(lo, hi) };
};

const seatIds = (g: GameState): PlayerId[] => Object.keys(g.players);

let nextLogId = 1;
const dm = (text: string): LogEntry => ({ id: nextLogId++, kind: 'dm', text });

// --- projection: engine state → what the UI reads -----------------------------------------------

const pendingOf = (g: GameState): RealmState['pending'] => {
  const d = g.pendingDecision;
  if (d.type === PendingDecisionType.LandedUnownedProperty) {
    return { kind: 'buy', tile: g.board.findIndex((s) => s.id === d.spaceId) };
  }
  if (d.type === PendingDecisionType.CardDraw) return { kind: 'card', card: d.card };
  return null;
};

/** The UI phase the engine is resting in, once nothing is animating. */
const restingPhase = (g: GameState): Phase => {
  const d = g.pendingDecision;
  if (d.type === PendingDecisionType.GameOver || g.winnerPlayerId) return 'over';
  if (d.type === PendingDecisionType.LandedUnownedProperty) return 'decide';
  if (d.type === PendingDecisionType.CardDraw) return 'card';
  if (d.type === PendingDecisionType.JailChoice) return 'roll';
  if (g.turn.phase === TurnPhase.AwaitRoll) return 'roll';
  if (g.turn.phase === TurnPhase.AwaitExtraRollOrEnd && g.turn.canRollAgain) return 'roll';
  return 'done';
};

interface Beat {
  phase: Phase;
  path: number[];
  dice: RealmState['dice'];
  log: LogEntry[];
  startedAt: number | null;
}

const project = (engine: GameState, held: GameState | null, beat: Beat): RealmState => {
  const shown = held ?? engine;
  const ids = seatIds(shown);
  const index = new Map(shown.board.map((s, i) => [s.id, i]));
  const holdings: Record<number, Holding> = {};
  for (const [spaceId, o] of Object.entries(shown.ownership)) {
    if (o.ownerPlayerId) holdings[index.get(spaceId)!] = { owner: ids.indexOf(o.ownerPlayerId), towers: o.buildLevel };
  }
  const players = ids.map((id, i) => {
    const p = shown.players[id];
    return {
      name: p.name,
      ...SEATS[i],
      gold: p.cash,
      pos: p.position,
      inDungeon: p.inJail,
      dungeonTries: p.jailTurnsServed,
      pardons: p.jailFreeCards.length,
    };
  }) as [Player, Player];
  return {
    players,
    turn: ids.indexOf(shown.playerOrder[shown.activePlayerIndex]),
    round: Math.ceil(shown.turnNumber / 2),
    holdings,
    phase: beat.phase,
    dice: beat.dice,
    doubles: shown.turn.doublesCount,
    path: beat.path,
    pending: held ? null : pendingOf(engine),
    log: beat.log,
    startedAt: beat.startedAt,
    engine,
    held,
  };
};

const beatOf = (s: RealmState, over: Partial<Beat>): Beat => ({
  phase: s.phase,
  path: s.path,
  dice: s.dice,
  log: s.log,
  startedAt: s.startedAt,
  ...over,
});

export function initialState(names: [string, string]): RealmState {
  const engine = createGameState(
    {
      name: 'Gold & Glory',
      playerConfigs: names.map((name) => ({ name })),
      themeId: 'realm',
      createdAt: new Date().toISOString(),
    },
    new SeededRandomSource(Date.now() % 2147483647)
  );
  return project(engine, null, { phase: 'intro', path: [], dice: null, log: [], startedAt: null });
}

// --- running the engine -------------------------------------------------------------------------

/**
 * The decisions this UI has no screen for yet (auctions, debts, trades, building sites, bankruptcy)
 * are answered by the table's steward so the game can never stall. An auction nobody bids in leaves the
 * deed unclaimed; a debt is settled the way the bot would. The real screens arrive with the rules UI.
 */
const asBot = (g: GameState, id: PlayerId): GameState => ({
  ...g,
  players: { ...g.players, [id]: { ...g.players[id], isBot: true } },
});

const steward = (g: GameState): RuntimeGameCommand | null => {
  const d = g.pendingDecision;
  if (d.type === PendingDecisionType.AuctionBid) return { type: GameCommandType.PassAuction };
  if (
    d.type === PendingDecisionType.AssetLiquidation ||
    d.type === PendingDecisionType.BuildingPlacement ||
    d.type === PendingDecisionType.TradeResponse ||
    d.type === PendingDecisionType.BankruptcyResolution
  ) {
    const actor = g.playerOrder[g.activePlayerIndex];
    const who =
      d.type === PendingDecisionType.TradeResponse ? d.recipientPlayerId
      : d.type === PendingDecisionType.AssetLiquidation ? d.playerId
      : d.type === PendingDecisionType.BuildingPlacement ? d.playerId
      : actor;
    return chooseBotCommand(asBot(g, who));
  }
  return null;
};

interface Run {
  engine: GameState;
  /** Engine messages from steward-answered decisions, which nothing else narrates. */
  extra: string[];
}

const run = (g: GameState, command: RuntimeGameCommand, random: RandomSource): Run => {
  const first = executeGameCommand(g, command, random);
  let engine = first.nextState;
  const extra: string[] = [];
  for (let i = 0; i < 50; i += 1) {
    const next = steward(engine);
    if (!next) break;
    const result = executeGameCommand(engine, next, random);
    extra.push(...result.events.map((e) => e.message));
    engine = result.nextState;
  }
  return { engine, extra };
};

const seedFor = (g: GameState) => g.turnNumber * 7919 + g.history.length;

const activeId = (g: GameState) => g.playerOrder[g.activePlayerIndex];

// --- narration ----------------------------------------------------------------------------------

/** The dungeon master's account of what a move did, read off the two states either side of it. */
const narrateLanding = (before: GameState, after: GameState, sum: number, forward: boolean): string[] => {
  const id = activeId(before);
  const names = seatIds(before).map((i) => before.players[i].name);
  const me = before.players[id];
  const other = names.find((n) => n !== me.name) ?? '';
  const landed = after.players[id].position;
  const tile = TILES[forward ? (me.position + sum) % 40 : landed];
  const passed = forward && me.position + sum >= 40;
  const out: string[] = [];
  if (passed) out.push(line('start', { p: me.name, g: PASS_START }));
  const v = { p: me.name, o: other, t: tile.name };
  const paid = me.cash + (passed ? PASS_START : 0) - after.players[id].cash;
  const owner = after.ownership[after.board[tile.i].id]?.ownerPlayerId ?? null;
  switch (tile.kind) {
    case 'site':
    case 'waystone':
    case 'guild':
      if (!owner) out.push(line('land', v));
      else if (owner === id) out.push(line('own', v));
      else out.push(line('rent', { ...v, g: Math.max(paid, 0) }));
      break;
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
  if (after.turn.canRollAgain && after.turn.doublesCount > 0 && !after.players[id].inJail) {
    out.push(line('doubles', { p: me.name }));
  }
  return out;
};

const logOf = (s: RealmState, texts: string[]): LogEntry[] => [...s.log, ...texts.map(dm)];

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

export function reduce(s: RealmState, a: Action): RealmState {
  const g = s.engine;
  const me = g.players[activeId(g)];

  switch (a.type) {
    case 'start':
      return project(g, null, beatOf(s, { phase: 'roll', startedAt: a.now, log: logOf(s, [line('opening')]) }));

    case 'roll': {
      if (s.phase !== 'roll') return s;
      const inDungeon = me.inJail;
      const command: RuntimeGameCommand = inDungeon
        ? { type: GameCommandType.AttemptJailRoll }
        : { type: GameCommandType.RollTurnDice };
      const { engine, extra } = run(g, command, thrown(a.a, a.b, seedFor(g)));
      const sum = a.a + a.b;
      const after = engine.players[activeId(g)];
      const moved = after.position !== me.position;
      const landed = (me.position + sum) % 40;
      // Three doubles jail the player where they stand; every other move walks the dice.
      const walked = moved && (!after.inJail || TILES[landed].kind === 'seized' || inDungeon);
      const log = logOf(s, [line('roll', { p: me.name }), ...extra]);
      return project(engine, g, {
        phase: 'rolling',
        path: walked ? pathFrom(me.position, sum) : [],
        dice: { a: a.a, b: a.b, id: (s.dice?.id ?? 0) + 1 },
        log,
        startedAt: s.startedAt,
      });
    }

    case 'diceSettled': {
      if (s.phase !== 'rolling' || !s.held) return s;
      if (s.path.length) return project(g, s.held, beatOf(s, { phase: 'moving' }));
      // No walking: a failed jail roll, or the third double.
      const before = s.held;
      const who = before.players[activeId(before)];
      const texts: string[] = [];
      if (g.players[activeId(g)].inJail) {
        texts.push(line(who.inJail ? 'dungeonStay' : 'seized', { p: who.name }));
      }
      return project(g, null, beatOf(s, { phase: restingPhase(g), path: [], log: logOf(s, texts) }));
    }

    case 'arrived': {
      if (!s.held) return s;
      const before = s.held;
      const sum = (s.dice?.a ?? 0) + (s.dice?.b ?? 0);
      const forward = s.path.length > 0 && (s.path[0] - before.players[activeId(before)].position + 40) % 40 === 1;
      // A card's move has no dice: its landing is narrated from where the pawn ended.
      const byCard = !!before.pendingDecision && before.pendingDecision.type === PendingDecisionType.CardDraw;
      const texts = byCard
        ? narrateCardLanding(before, g, s.path)
        : narrateLanding(before, g, sum, forward);
      return project(g, null, beatOf(s, { phase: restingPhase(g), path: [], log: logOf(s, texts) }));
    }

    case 'buy': {
      if (s.pending?.kind !== 'buy') return s;
      const tile = TILES[s.pending.tile];
      const { engine, extra } = run(g, { type: GameCommandType.BuyLandedAsset }, new SeededRandomSource(seedFor(g)));
      const texts = [line('buy', { p: me.name, t: tile.name, g: tile.price ?? 0 }), ...extra];
      return project(engine, null, beatOf(s, { phase: restingPhase(engine), log: logOf(s, texts) }));
    }

    case 'pass': {
      if (s.pending?.kind !== 'buy') return s;
      const tile = TILES[s.pending.tile];
      const { engine, extra } = run(g, { type: GameCommandType.DeclineLandedAsset }, new SeededRandomSource(seedFor(g)));
      const texts = [line('pass', { p: me.name, t: tile.name }), ...extra];
      return project(engine, null, beatOf(s, { phase: restingPhase(engine), log: logOf(s, texts) }));
    }

    case 'applyCard': {
      if (s.pending?.kind !== 'card') return s;
      const card = s.pending.card;
      const { engine, extra } = run(g, { type: GameCommandType.AcknowledgeCard }, new SeededRandomSource(seedFor(g)));
      const intro = dm(`${me.name} draws “${card.title}”. ${card.description}`);
      const base = [...s.log, intro, ...extra.map(dm)];
      const walked = engine.players[activeId(g)].position !== me.position && !engine.players[activeId(g)].inJail;
      if (walked) {
        return project(engine, g, { phase: 'moving', path: cardPath(g, card), dice: s.dice, log: base, startedAt: s.startedAt });
      }
      const texts = engine.players[activeId(g)].inJail && !me.inJail ? [line('seized', { p: me.name })] : [];
      return project(engine, null, beatOf(s, { phase: restingPhase(engine), log: [...base, ...texts.map(dm)] }));
    }

    case 'bail': {
      if (!me.inJail || s.phase !== 'roll') return s;
      const usePardon = me.jailFreeCards.length > 0;
      const command: RuntimeGameCommand = usePardon
        ? { type: GameCommandType.UseJailFreeCard }
        : { type: GameCommandType.PayJailFine };
      const { engine, extra } = run(g, command, new SeededRandomSource(seedFor(g)));
      const text = usePardon
        ? `${me.name} shows the Writ of Pardon. The jailer grumbles and opens the cell.`
        : line('dungeonBail', { p: me.name });
      return project(engine, null, beatOf(s, { phase: restingPhase(engine), log: logOf(s, [text, ...extra]) }));
    }

    case 'build': {
      if (!canBuild(s, a.tile)) return s;
      const spaceId = g.board[a.tile].id;
      const level = g.ownership[spaceId].buildLevel;
      const command: RuntimeGameCommand =
        level >= HOTEL_BUILD_LEVEL - 1
          ? { type: GameCommandType.BuildHotel, spaceId }
          : { type: GameCommandType.BuildHouse, spaceId };
      const { engine, extra } = run(g, command, new SeededRandomSource(seedFor(g)));
      const text = line(level >= HOTEL_BUILD_LEVEL - 1 ? 'keep' : 'build', { t: TILES[a.tile].name });
      return project(engine, null, beatOf(s, { phase: restingPhase(engine), log: logOf(s, [text, ...extra]) }));
    }

    case 'endTurn': {
      if (s.phase !== 'done') return s;
      const { engine, extra } = run(g, { type: GameCommandType.EndTurn }, new SeededRandomSource(seedFor(g)));
      const next = engine.players[activeId(engine)];
      return project(engine, null, beatOf(s, { phase: restingPhase(engine), log: logOf(s, [line('turn', { p: next.name }), ...extra]) }));
    }

    case 'chat':
      return { ...s, log: [...s.log, { id: nextLogId++, kind: 'chat', who: a.who, text: a.text }] };
  }
}

/** A card moved the pawn: say where it came to rest. */
function narrateCardLanding(before: GameState, after: GameState, path: number[]): string[] {
  const id = activeId(before);
  const me = before.players[id];
  const names = seatIds(before).map((i) => before.players[i].name);
  const other = names.find((n) => n !== me.name) ?? '';
  const landed = after.players[id].position;
  const tile = TILES[landed];
  const forward = path.length > 0 && (path[0] - me.position + 40) % 40 === 1;
  const passed = forward && path.includes(0);
  const out: string[] = [];
  if (passed) out.push(line('start', { p: me.name, g: PASS_START }));
  const v = { p: me.name, o: other, t: tile.name };
  const owner = after.ownership[after.board[landed].id]?.ownerPlayerId ?? null;
  if (tile.kind === 'site' || tile.kind === 'waystone' || tile.kind === 'guild') {
    if (!owner) out.push(line('land', v));
    else if (owner === id) out.push(line('own', v));
    else out.push(line('rent', { ...v, g: Math.max(me.cash + (passed ? PASS_START : 0) - after.players[id].cash, 0) }));
  } else if (tile.kind === 'tax') out.push(line('tax', { ...v, g: tile.tax ?? 0 }));
  else if (tile.kind === 'rest') out.push(line('rest', v));
  else if (tile.kind === 'dungeon') out.push(line('dungeonVisit', v));
  return out;
}

export const canBuild = (s: RealmState, tile: number) => {
  const g = s.engine;
  const space = g.board[tile];
  if (!space || s.held) return false;
  const o = g.ownership[space.id];
  if (!o?.ownerPlayerId) return false;
  // The engine says why not, or '' when the build is legal.
  return buildBlockedReason(g, space.id, o.ownerPlayerId) === '' && o.ownerPlayerId === activeId(g);
};

export const deedsOf = (s: RealmState, who: number) =>
  Object.entries(s.holdings)
    .filter(([, h]) => h.owner === who)
    .map(([i]) => Number(i))
    .sort((x, y) => x - y);
