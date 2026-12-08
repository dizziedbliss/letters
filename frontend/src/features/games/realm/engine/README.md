# Gold & Glory rules engine

The rules for the realm board game: a pure reducer, `executeGameCommand(state, command, randomSource)`,
that returns the next state and the events it caused. No React, no I/O, no clock; the same state and the
same dice give the same result, which is what makes it testable and what live play between two phones
will rely on.

## Where it comes from

Vendored from [Amankori2307/monopoly](https://github.com/Amankori2307/monopoly) (MIT, commit `dce7eef`).
The upstream licence is kept in `LICENSE`. This is a copy that we own and change, not a dependency.

## What we changed

- **Dropped the Speed Die** (its enums, decisions, commands, state fields, bot rows and tests).
- **One theme, ours.** `themes/realm.theme.ts` names the forty squares and holds the two decks; the
  economics (prices, rents, what each square does) stay in `themes/boardLayout.constants.ts`.
  `themes/themes.registry.ts` is a one-entry lookup so the engine's `getThemeOrDefault` still works.
- **Our own words and cards.** Fate and Bounty decks (16 cards each) live in `../lore.ts` as engine cards,
  so what a card says and what it does are one object. Money prints as `50 gp` (`rules/gold.ts`).
  Houses and hotels are towers and keeps; Jail is the Dungeon; Go is Start.
- **`erasableSyntaxOnly`-safe enums:** `export const X = {...} as const` plus a type, instead of `enum`.
- `test/scriptedRandomSource.ts` is trimmed to two dice per roll.

## How the UI uses it

`../game.ts` is the only adapter. It runs engine commands, keeps the state from *before* a move to show
while the dice and pawn animate, and turns the before/after difference into dungeon-master lines.
Decisions that have no screen yet (auctions, debts, trades, bankruptcy) are answered by `steward()` there
so a game can never stall; those screens belong to a later phase.

## Tests

`npm test` from `frontend/`. Includes whole bot-vs-bot games (`ai/botPolicy.test.ts`) that check building
counts are conserved and cash never goes negative, and `../game.test.ts`, which plays the adapter the way
the screen does and checks our board data against the engine's.

## Known limits

- **No end condition but bankruptcy.** With every site owned, the 200 gp salary can outpace rent
  indefinitely; bot games on some seeds never finish (all players solvent past 150k gp). Needs a rule
  (turn limit, or wealth win) with the win screen.
- Auction, trade, mortgage and bankruptcy have engine support but no UI yet.
