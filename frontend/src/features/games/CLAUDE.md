# games

The doors on `/games`: a jigsaw (`Jigsaw.tsx`, `jigsaw.ts`), Gold & Glory (`realm/`, see its
`CLAUDE.md`) and Paw-do, cat ludo (`pawdo/`). All are for the two of them, each on their own phone.

## How a two-phone game works

- **The database holds the truth; the live channel only nudges.** A turn-based game keeps its whole
  table as one `doc` with a `version`. A move writes the new doc only if the version still matches
  (compare-and-set); a stale phone is refused and re-reads. Then it broadcasts `moved` so the other
  phone fetches it. Never send game state over the channel.
- `useSharedTable.ts` does all of that (load, start, move, retry, replay the other phone's move, a
  phone-only `local` mode when the database isn't there yet). A new turn-based game supplies a
  `TableGame` object, as `pawdo/usePawGame.ts` does, rather than writing its own sync.
- `usePresenceRoom.ts` is the live channel plus "who's here" heartbeats. The jigsaw is real-time, not
  turn-based, so it uses that directly (`useJigsawRoom.ts`).
- **The rules run on the phones**, as pure reducers with tests (`realm/engine`, `pawdo/game.ts`).
  The database checks only who may write and that the move isn't stale.
- **A game in progress lives in the database as a `doc`.** When a doc's shape changes (`RealmDoc`,
  `PawDoc`), the new code must still load an old doc, or a refresh mid-game breaks the table.

## Adding a game

A migration (see the Gotchas in `supabase/CLAUDE.md`), a `TableGame` hook, a page (three places,
see `frontend/CLAUDE.md`), a card in `GameCards.tsx`, the demo's `get_table` and friends (already
generic over `kind`), and a `CHANGELOG.md` line.

## Look

- 3D games are anime cel-shaded: toon materials and ink outlines, nothing shiny or metallic. Static
  lights, with no flicker, embers or busy scenery animation.
- When a scene is slow, optimise the 3D. Don't add a 2D or "lite" fallback.
- HUD text floats over the scene; avoid stacks of boxes and panels.
- No emoji in game UI: draw our own symbols, with cats (`realm/art/`).
- Each game has its own look: Gold & Glory is a night fantasy, Paw-do is sunny and candy-bright.
- Sound is synthesised with Web Audio in `sound.ts`. No audio files.

## Gotchas

- **Instanced mesh colours:** `setColorAt` after the material has compiled renders grey or white.
  Use one colour per instanced layer.
- **`gl.debug.checkShaderErrors` stalls phones on the first draw.** Keep it on only in dev
  (`PawScene.tsx`).
