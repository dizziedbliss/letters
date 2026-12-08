// A small stand-in rules loop so the UI can be played today: roll, move, buy, rent, tax,
// cards, the Dungeon, towers. The real engine (auctions, trades, mortgages, bankruptcy)
// replaces this file later; the UI only reads `RealmState` and sends these actions.

import { DUNGEON, PASS_START, REALMS, TILES, ownable, pathFrom, type Realm } from './board';
import { line, type LoreCard } from './lore';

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

export type Phase = 'intro' | 'roll' | 'rolling' | 'moving' | 'decide' | 'card' | 'done';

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
  pending: { kind: 'buy'; tile: number } | { kind: 'card'; card: LoreCard } | null;
  log: LogEntry[];
  startedAt: number | null;
}

export type Action =
  | { type: 'start'; now: number }
  | { type: 'roll'; a: number; b: number }
  | { type: 'diceSettled' }
  | { type: 'arrived'; card?: LoreCard }
  | { type: 'buy' }
  | { type: 'pass' }
  | { type: 'applyCard' }
  | { type: 'bail' }
  | { type: 'build'; tile: number }
  | { type: 'endTurn' }
  | { type: 'chat'; who: number; text: string };

export function initialState(names: [string, string]): RealmState {
  const make = (name: string, title: string, color: string): Player => ({
    name, title, color, gold: 1500, pos: 0, inDungeon: false, dungeonTries: 0, pardons: 0,
  });
  return {
    players: [make(names[0], 'Arcane Wizard', '#b892ff'), make(names[1], 'Shadow Rogue', '#5ee6e8')],
    turn: 0,
    round: 1,
    holdings: {},
    phase: 'intro',
    dice: null,
    doubles: 0,
    path: [],
    pending: null,
    log: [],
    startedAt: null,
  };
}

let nextId = 1;
const dm = (s: RealmState, text: string): RealmState => ({ ...s, log: [...s.log, { id: nextId++, kind: 'dm', text }] });

const setPlayer = (s: RealmState, i: number, p: Partial<Player>): RealmState => {
  const players = [...s.players] as [Player, Player];
  players[i] = { ...players[i], ...p };
  return { ...s, players };
};

export const ownsRealm = (s: RealmState, who: number, realm: Realm) =>
  TILES.filter((t) => t.realm === realm).every((t) => s.holdings[t.i]?.owner === who);

export function rentFor(s: RealmState, tile: number): number {
  const t = TILES[tile];
  const h = s.holdings[tile];
  if (!h) return 0;
  if (t.kind === 'site') {
    const base = t.rent![h.towers];
    return h.towers === 0 && ownsRealm(s, h.owner, t.realm!) ? base * 2 : base;
  }
  if (t.kind === 'waystone') {
    const n = TILES.filter((x) => x.kind === 'waystone' && s.holdings[x.i]?.owner === h.owner).length;
    return 25 * 2 ** (n - 1);
  }
  const both = TILES.filter((x) => x.kind === 'guild').every((x) => s.holdings[x.i]?.owner === h.owner);
  return ((s.dice?.a ?? 0) + (s.dice?.b ?? 0)) * (both ? 10 : 4);
}

const toDungeon = (s: RealmState): RealmState =>
  dm({ ...setPlayer(s, s.turn, { pos: DUNGEON, inDungeon: true, dungeonTries: 0 }), phase: 'done', doubles: 0, path: [] },
    line('seized', { p: s.players[s.turn].name }));

/** After a square is dealt with: roll again on doubles, otherwise the turn can end. */
const after = (s: RealmState): RealmState => {
  const p = s.players[s.turn];
  if (s.doubles > 0 && !p.inDungeon) return dm({ ...s, phase: 'roll', pending: null }, line('doubles', { p: p.name }));
  return { ...s, phase: 'done', pending: null };
};

export function reduce(s: RealmState, a: Action): RealmState {
  const me = s.players[s.turn];
  const other = s.players[1 - s.turn];
  switch (a.type) {
    case 'start':
      return dm({ ...s, phase: 'roll', startedAt: a.now }, line('opening'));

    case 'roll': {
      const isDouble = a.a === a.b;
      let next: RealmState = dm({ ...s, dice: { a: a.a, b: a.b, id: (s.dice?.id ?? 0) + 1 }, phase: 'rolling', path: [] }, line('roll', { p: me.name }));
      if (me.inDungeon) {
        if (isDouble) {
          next = dm(setPlayer(next, s.turn, { inDungeon: false, dungeonTries: 0 }), line('dungeonOut', { p: me.name }));
          return { ...next, doubles: 0, path: pathFrom(me.pos, a.a + a.b) };
        }
        const tries = me.dungeonTries + 1;
        if (tries < 3) return dm({ ...setPlayer(next, s.turn, { dungeonTries: tries }), doubles: 0 }, line('dungeonStay', { p: me.name }));
        next = dm(setPlayer(next, s.turn, { inDungeon: false, dungeonTries: 0, gold: me.gold - 50 }), line('dungeonBail', { p: me.name }));
        return { ...next, doubles: 0, path: pathFrom(me.pos, a.a + a.b) };
      }
      const doubles = isDouble ? s.doubles + 1 : 0;
      if (doubles === 3) return { ...next, doubles: 3, path: [] };
      return { ...next, doubles, path: pathFrom(me.pos, a.a + a.b) };
    }

    case 'diceSettled':
      if (s.doubles === 3) return toDungeon(s);
      return { ...s, phase: s.path.length ? 'moving' : 'done' };

    case 'arrived': {
      const to = s.path[s.path.length - 1];
      const forward = s.path.length > 0 && (s.path[0] - me.pos + 40) % 40 === 1;
      const passed = forward && s.path.includes(0);
      let next = setPlayer({ ...s, path: [] }, s.turn, { pos: to, gold: me.gold + (passed ? PASS_START : 0) });
      if (passed) next = dm(next, line('start', { p: me.name, g: PASS_START }));
      const t = TILES[to];
      const v = { p: me.name, o: other.name, t: t.name };
      if (ownable(t)) {
        const h = next.holdings[to];
        if (!h) return dm({ ...next, phase: 'decide', pending: { kind: 'buy', tile: to } }, line('land', v));
        if (h.owner === s.turn) return after(dm(next, line('own', v)));
        const rent = rentFor(next, to);
        next = setPlayer(next, s.turn, { gold: next.players[s.turn].gold - rent });
        next = setPlayer(next, 1 - s.turn, { gold: next.players[1 - s.turn].gold + rent });
        return after(dm(next, line('rent', { ...v, g: rent })));
      }
      if (t.kind === 'tax') return after(dm(setPlayer(next, s.turn, { gold: next.players[s.turn].gold - t.tax! }), line('tax', { ...v, g: t.tax! })));
      if ((t.kind === 'fate' || t.kind === 'bounty') && a.card) return { ...next, phase: 'card', pending: { kind: 'card', card: a.card } };
      if (t.kind === 'seized') return toDungeon(next);
      if (t.kind === 'rest') return after(dm(next, line('rest', v)));
      if (t.kind === 'dungeon') return after(dm(next, line('dungeonVisit', v)));
      return after(next);
    }

    case 'buy': {
      if (s.pending?.kind !== 'buy') return s;
      const t = TILES[s.pending.tile];
      if (me.gold < t.price!) return s;
      const next = setPlayer({ ...s, holdings: { ...s.holdings, [t.i]: { owner: s.turn, towers: 0 } } }, s.turn, { gold: me.gold - t.price! });
      return after(dm(next, line('buy', { p: me.name, t: t.name, g: t.price! })));
    }

    case 'pass':
      if (s.pending?.kind !== 'buy') return s;
      return after(dm(s, line('pass', { p: me.name, t: TILES[s.pending.tile].name })));

    case 'applyCard': {
      if (s.pending?.kind !== 'card') return s;
      const e = s.pending.card.effect;
      const base = dm({ ...s, pending: null }, `${me.name} draws “${s.pending.card.title}”. ${s.pending.card.text}`);
      switch (e.kind) {
        case 'gain': return after(setPlayer(base, s.turn, { gold: me.gold + e.gold }));
        case 'pay': return after(setPlayer(base, s.turn, { gold: me.gold - e.gold }));
        case 'fromOther': return after(setPlayer(setPlayer(base, s.turn, { gold: me.gold + e.gold }), 1 - s.turn, { gold: other.gold - e.gold }));
        case 'freeCard': return after(setPlayer(base, s.turn, { pardons: me.pardons + 1 }));
        case 'dungeon': return toDungeon(base);
        case 'goto': return { ...base, phase: 'moving', path: pathFrom(me.pos, (e.to - me.pos + 40) % 40 || 40) };
        case 'back': return { ...base, phase: 'moving', path: Array.from({ length: e.steps }, (_, k) => (me.pos - k - 1 + 40) % 40) };
        default: return s;
      }
    }

    case 'bail': {
      if (!me.inDungeon || s.phase !== 'roll') return s;
      const usePardon = me.pardons > 0;
      const next = setPlayer(s, s.turn, { inDungeon: false, dungeonTries: 0, ...(usePardon ? { pardons: me.pardons - 1 } : { gold: me.gold - 50 }) });
      return dm(next, usePardon ? `${me.name} shows the Writ of Pardon. The jailer grumbles and opens the cell.` : line('dungeonBail', { p: me.name }));
    }

    case 'build': {
      const t = TILES[a.tile];
      const h = s.holdings[a.tile];
      if (!t.realm || !h || h.owner !== s.turn || h.towers >= 5 || !ownsRealm(s, s.turn, t.realm)) return s;
      const cost = REALMS[t.realm].tower;
      if (me.gold < cost) return s;
      const towers = h.towers + 1;
      const next = setPlayer({ ...s, holdings: { ...s.holdings, [a.tile]: { ...h, towers } } }, s.turn, { gold: me.gold - cost });
      return dm(next, line(towers === 5 ? 'keep' : 'build', { t: t.name }));
    }

    case 'endTurn': {
      if (s.phase !== 'done') return s;
      const turn = 1 - s.turn;
      return dm({ ...s, turn, round: turn === 0 ? s.round + 1 : s.round, phase: 'roll', doubles: 0, pending: null }, line('turn', { p: s.players[turn].name }));
    }

    case 'chat':
      return { ...s, log: [...s.log, { id: nextId++, kind: 'chat', who: a.who, text: a.text }] };
  }
}

export const canBuild = (s: RealmState, tile: number) => {
  const t = TILES[tile];
  const h = s.holdings[tile];
  return !!t.realm && !!h && h.owner === s.turn && h.towers < 5 && ownsRealm(s, s.turn, t.realm) && s.players[s.turn].gold >= REALMS[t.realm].tower;
};

export const deedsOf = (s: RealmState, who: number) =>
  Object.entries(s.holdings).filter(([, h]) => h.owner === who).map(([i]) => Number(i)).sort((a, b) => a - b);
