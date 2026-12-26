# frontend

Commands are in the root `CLAUDE.md`. Vite 8 (rolldown), React 19 with the React Compiler,
Tailwind v4 (tokens in `src/theme.css`), BlockNote for every rich-text editor, react-three-fiber for
the 3D games.

## Where things live

- `src/utils/api.ts`: the data layer. Every table and RPC call goes through it and maps
  `snake_case` rows to camelCase types. Exceptions, kept in `src/lib/`: storage uploads and signed
  URLs (`media.ts`), push subscriptions (`push.ts`). Pages and components don't call
  `supabase.from` or `supabase.rpc` themselves.
- `src/lib/`: the Supabase client (`supabase.ts`, which swaps in the demo's fetch), live rooms
  (`live.ts`: a private Realtime broadcast channel, or a `BroadcastChannel` in the demo), media
  references, push, KLIPY GIF and sticker search.
- `src/demo/`: the fake Supabase for `npm run demo`. `fakeFetch.ts` speaks just enough PostgREST,
  GoTrue and Storage, and copies the real lock rules; `seed.ts` is the starting data.
- `src/pages/`: one per route, each lazy-loaded through `src/routes.ts`.
- `src/features/<area>/`: the code for one area (letters, intro, editor, gate, board, games, media).
  `src/components/`: shared pieces (page transitions, the dock, tile background, toast, confirm, guards).

## Rules

- **A new page touches three places:** the `<Route>` in `App.tsx`, and in `routes.ts` the `loaders`
  entry, the `pages` entry and a `BY_PATH` row (most specific prefix first). Without the `BY_PATH`
  row the page isn't preloaded when its door is tapped.
- **Change page with `go()`** from `usePageTransition()`, not `navigate()`. Pass `{ from: element }` and
  the page grows out of it; put `data-door="<path>"` on that element and the page folds back into it on
  return, scrolled where it was. The main pages show `<Dock />`.
- Lists that should show at once on return go through `utils/remember.ts` (memory only, wiped at sign-out).
- **A new RPC or table the app uses is also built in `src/demo/fakeFetch.ts`** (an `rpc()` branch,
  or a `PK` entry for a table), or the demo breaks. Bump `STORE_KEY` when the fake data changes shape.
- Demo-only code stays behind `import.meta.env.VITE_DEMO === '1'` and a dynamic `import()`, so the
  production build never contains it.
- **Media in saved docs is a reference, never a URL:** `storage:<path>` (private bucket) or
  `asset:<name>` (bundled). Signed URLs expire after an hour; `resolveMedia()` makes them when shown.
- A component file exports only components (`react-refresh/only-export-components`). Constants and
  helpers go in a `.ts` file beside it.
- New fonts go in the Google Fonts link in `index.html`.

## Gotchas

- **Route names are historical:** `/letters` is the intro page ("Hello, ___"), rendered by
  `pages/SorryUpdating.tsx` (which exports `LettersPage`). The letters list is `/lettersPage`
  (`pages/LettersPage.tsx`).
- **Give every effect a braced body** unless the expression is the cleanup itself.
  `useEffect(() => el?.scrollIntoView())` crashed React ("destroy is not a function"), because newer
  Chromium returns a promise from `scrollIntoView`.
- **React Compiler lint (`react-hooks/immutability`):** a closure that reassigns a `let` during
  render is flagged, so put seeded-random helpers at module level (`seeded()` in
  `features/games/realm/hud/Cards.tsx`). Don't keep an array of `useRef`s; use one ref array set
  through callback refs (`features/games/realm/scene/Dice.tsx`).
