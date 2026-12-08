import { realmTheme } from './realm.theme';
import type { GameTheme } from './theme.interfaces';

/** The themes a game can be played as. There is one; the registry keeps the engine's lookups honest. */
export const availableThemes: readonly GameTheme[] = [realmTheme];

export const defaultTheme: GameTheme = realmTheme;

/** The theme a game is played as, falling back rather than throwing (the id may come off a save). */
export const getThemeOrDefault = (themeId: string): GameTheme =>
  availableThemes.find((theme) => theme.id === themeId) ?? defaultTheme;
