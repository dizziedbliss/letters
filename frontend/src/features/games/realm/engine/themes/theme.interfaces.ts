import type { DeckCard } from '../types/game.interfaces';

/**
 * One theme, whole: what the forty squares are called, what the pieces on them are called, and the
 * two decks. The economics (prices, rents, mortgage values, what each square does) are the ruleset's
 * and live in `boardLayout.constants`, so a theme names the board; it does not re-price it.
 */

/** One entry in the player palette. Persisted on PlayerState.colorId. */
export interface PlayerColor {
  id: string;
  color: string;
}

/** What this realm calls the things on its board, for the rules the engine states. Lower case. */
export interface ThemeNouns {
  /** A single ordinary property square. */
  site: string;
  sites: string;
  /** One of the four squares in the railway slots. */
  railway: string;
  railways: string;
}

export interface GameTheme {
  id: string;
  name: string;
  nouns: ThemeNouns;
  /** The forty squares, in board order, index-aligned with `BOARD_LAYOUT`. */
  spaceNames: readonly string[];
  /** The two decks. */
  cards: { fate: DeckCard[]; bounty: DeckCard[] };
}
