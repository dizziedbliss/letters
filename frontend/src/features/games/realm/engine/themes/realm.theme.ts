import { TILES } from '../../board';
import { BOUNTY_CARDS, FATE_CARDS } from '../../lore';
import type { GameTheme } from './theme.interfaces';

/** Gold & Glory: the realm's names and the realm's two decks, on the shared board layout. */
export const realmTheme: GameTheme = {
  id: 'realm',
  name: 'Gold & Glory',
  nouns: { site: 'site', sites: 'sites', railway: 'waystone', railways: 'waystones' },
  spaceNames: TILES.map((t) => t.name),
  cards: { fate: FATE_CARDS, bounty: BOUNTY_CARDS },
};
