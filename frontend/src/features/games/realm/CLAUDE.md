# Gold & Glory (realm)

The rules engine in `engine/` is vendored and ours to change; `engine/README.md` says where it came
from, what we changed and its known limits.

## Rules

- **Only `game.ts` runs engine commands** (`executeGameCommand`). The HUD may import the engine's
  types and read-only helpers (`hud/Rules.tsx` asks it why a bid or trade is blocked), never change
  state itself. `game.ts` keeps two engine states (`engine`, the truth, and `held`, what to show
  while the dice and pawn animate) and turns each move into dungeon-master lines. It decides no rules.
- The engine stays pure: no React, I/O or clock. Dice come only through a `RandomSource`
  (`engine/rules/rng.ts`), so a test can script them (`engine/test/scriptedRandomSource.ts`).
- Write enums as `export const X = {...} as const` plus a type, not `enum` (`erasableSyntaxOnly`).
- Change the engine → update the "What we changed" list in `engine/README.md`. Keep `engine/LICENSE`
  (MIT).
- Words live in `lore.ts` (narration, and the Fate and Bounty decks as engine cards, so a card's text
  and its effect are one object). Square names and 3D positions in `board.ts`; prices and rents in
  `engine/themes/boardLayout.constants.ts`. `game.test.ts` checks the two agree.

## Gotchas

- **Canvas textures need their fonts loaded first** (`fontsReady()` in `scene/textures.ts`). A new
  font on a tile goes in `index.html` and in `fontsReady()`.
- To look at tile faces in Playwright: `await import('/src/features/games/realm/scene/textures.ts')`
  in `browser_evaluate`, call `tileTexture(TILES[i]).image`, and append the canvases to the page.
  Reload first so edits are picked up.
