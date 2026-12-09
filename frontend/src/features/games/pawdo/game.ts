// The rules, as a pure reducer. A throw (and the move it forces, if there is only one choice) is
// worked out at once; `cats` in the state lags behind while the die and the hops play out.
import {
  CUCUMBER, FISH, FLEE_BY, HOME, LAST, SAFE, YARD, ZOOM, ZOOM_BY, cellOf,
} from './board';

export type Seat = 0 | 1;
export type Cats = [number[], number[]];

export interface Rules {
  /** One cat starts outside, and a 1 lets cats out as well as a 6. */
  quick: boolean;
  /** Arrow, cucumber and fish squares do things. */
  chaos: boolean;
}

/** What a cat just did, for both phones to animate. */
export interface Move {
  who: Seat;
  cat: number;
  /** Each square it hops to, ending where the dice put it. */
  path: number[];
  /** Where a chaos square then flung it. */
  flung: number | null;
  /** Which of the other seat's cats went back to the yard. */
  caught: number[];
}

export interface PawDoc {
  rules: Rules;
  names: [string, string];
  cats: Cats;
  turn: Seat;
  dice: { value: number; id: number } | null;
  /** The die is down and `turn` still has to choose a cat. */
  rolled: boolean;
  /** Sixes in a row. */
  sixes: number;
  winner: Seat | null;
  move: Move | null;
  /** What just happened, in words. */
  note: string;
}

export type Phase = 'roll' | 'rolling' | 'pick' | 'moving' | 'over';

export interface PawState {
  doc: PawDoc;
  phase: Phase;
  /** The cats as drawn right now. */
  cats: Cats;
}

export type Action =
  | { type: 'roll'; value: number }
  | { type: 'pick'; cat: number }
  | { type: 'diceSettled' }
  | { type: 'arrived' };

export function newDoc(names: [string, string], rules: Rules): PawDoc {
  const start = () => [rules.quick ? 0 : YARD, YARD, YARD, YARD];
  return { rules, names, cats: [start(), start()], turn: 0, dice: null, rolled: false, sixes: 0, winner: null, move: null, note: `${names[0]} goes first.` };
}

export const settle = (s: { doc: PawDoc }): PawState => ({
  doc: s.doc,
  cats: s.doc.cats,
  phase: s.doc.winner !== null ? 'over' : s.doc.rolled ? 'pick' : 'roll',
});
export const fromDoc = (doc: PawDoc) => settle({ doc });
export const toDoc = (s: PawState) => s.doc;

const letsOut = (rules: Rules, value: number) => value === 6 || (rules.quick && value === 1);
const canMove = (rules: Rules, progress: number, value: number) =>
  progress === YARD ? letsOut(rules, value) : progress < HOME && progress + value <= HOME;

/** The cats the thrower may move now. */
export function movable(doc: PawDoc): number[] {
  const value = doc.dice?.value;
  if (!doc.rolled || !value) return [];
  return doc.cats[doc.turn].flatMap((p, i) => (canMove(doc.rules, p, value) ? [i] : []));
}

const other = (seat: Seat): Seat => (seat === 0 ? 1 : 0);

function move(doc: PawDoc, cat: number): PawDoc {
  const who = doc.turn;
  const them = other(who);
  const value = doc.dice!.value;
  const [me, foe] = [doc.names[who], doc.names[them]];
  const from = doc.cats[who][cat];
  const to = from === YARD ? 0 : from + value;
  const path = from === YARD ? [0] : Array.from({ length: value }, (_, i) => from + i + 1);

  const tile = doc.rules.chaos && to <= LAST ? cellOf(who, to) : null;
  const flung = tile === null ? null : ZOOM.includes(tile) ? to + ZOOM_BY : CUCUMBER.includes(tile) ? Math.max(0, to - FLEE_BY) : null;
  const fish = tile !== null && FISH.includes(tile);
  const at = flung ?? to;

  const square = at <= LAST && !SAFE.has(cellOf(who, at)) ? cellOf(who, at) : null;
  const caught = square === null ? [] : doc.cats[them].flatMap((p, i) => (p !== YARD && p <= LAST && cellOf(them, p) === square ? [i] : []));

  const cats: Cats = [doc.cats[0].slice(), doc.cats[1].slice()];
  cats[who][cat] = at;
  for (const i of caught) cats[them][i] = YARD;

  const winner = cats[who].every((p) => p === HOME) ? who : null;
  const again = winner === null && (value === 6 || caught.length > 0 || fish);
  const note =
    winner !== null ? `All four of ${me}’s cats are home. ${me} wins!`
    : caught.length ? `${me} pounced! ${foe}’s cat is sent home.`
    : flung !== null && flung > to ? `Zoomies! ${me}’s cat bolts ahead.`
    : flung !== null ? `A cucumber! ${me}’s cat flees backwards.`
    : fish ? `${me}’s cat found a fish. Roll again.`
    : at === HOME ? `One of ${me}’s cats is home.`
    : from === YARD ? `${me} lets a cat out.`
    : `${me} moved ${value}.`;

  return {
    ...doc,
    cats,
    winner,
    note,
    rolled: false,
    turn: again || winner !== null ? who : them,
    sixes: again ? doc.sixes : 0,
    move: { who, cat, path, flung, caught },
  };
}

function thrown(doc: PawDoc, value: number): PawDoc {
  const who = doc.turn;
  const me = doc.names[who];
  const sixes = value === 6 ? doc.sixes + 1 : 0;
  const next: PawDoc = { ...doc, sixes, dice: { value, id: (doc.dice?.id ?? 0) + 1 }, rolled: true, move: null };
  const pass = (note: string): PawDoc => ({ ...next, rolled: false, sixes: 0, turn: other(who), note });

  if (sixes === 3) return pass(`Three sixes in a row. The cat gods say no, ${me}.`);
  const choices = movable(next);
  if (!choices.length) {
    return value === 6 ? { ...next, rolled: false, note: `${me} can’t use that 6. Roll again.` } : pass(`${me} rolled ${value}. No cat can move.`);
  }
  // cats standing on the same square are the same choice
  if (new Set(choices.map((i) => next.cats[who][i])).size === 1) return move(next, choices[0]);
  return { ...next, note: `${me} rolled ${value}. Pick a cat.` };
}

export function reduce(s: PawState, a: Action): PawState {
  switch (a.type) {
    case 'roll':
      return s.phase === 'roll' ? { doc: thrown(s.doc, a.value), phase: 'rolling', cats: s.cats } : s;
    case 'pick':
      return s.phase === 'pick' && movable(s.doc).includes(a.cat) ? { doc: move(s.doc, a.cat), phase: 'moving', cats: s.cats } : s;
    case 'diceSettled':
      if (s.phase !== 'rolling') return s;
      return s.doc.move ? { ...s, phase: 'moving' } : settle(s);
    case 'arrived':
      return s.phase === 'moving' ? settle(s) : s;
  }
}

/** Show the other phone's last write as it happened: the throw, then the hops. */
export function replay(before: PawState, doc: PawDoc): PawState {
  if (doc.dice && doc.dice.id !== before.doc.dice?.id) return { doc, phase: 'rolling', cats: before.doc.cats };
  if (doc.move) return { doc, phase: 'moving', cats: before.doc.cats };
  return fromDoc(doc);
}
