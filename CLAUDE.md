# letters

A private site for two people, Max and Saumi: letters to each other (locks, quotas, replies), an
intro page each one builds for the other, a shared drawing gate, an endless board, and games (jigsaw, Gold & Glory,
Paw-do). Live at `us.dizziedbliss.lol`. Exactly two accounts; sign-ups are off.

Personal project, but it's live and they really use it: the git, secrets and production rules
apply in full.

## Layout

- `frontend/`: the whole app. Vite + React 19 + TypeScript, talking straight to Supabase (row-level
  security decides who sees what). → `frontend/CLAUDE.md`
- `supabase/`: numbered migrations, applied by hand, plus SQL tests in throwaway Docker Postgres.
  → `supabase/CLAUDE.md`
- `api/push.js`: the only server code. A Vercel function that sends web push from the
  `notifications` outbox (migration 0010). Its root `package.json` exists only for `web-push`.
- `vercel.json`: install, build, SPA rewrite (everything except `assets/` and `api/` → `index.html`).

## Commands

All from `frontend/`, in this order before calling anything done:

1. `npx tsc -b`: typecheck
2. `npm test`: vitest. One file: `npx vitest run src/features/games/pawdo/game.test.ts`; one test:
   add `-t "name"`.
3. `npm run lint`
4. `npm run build`

- `npm run demo`: the app on :5174 against an in-browser fake Supabase. Log in with `max` or
  `saumi`. A second tab with `?as=saumi` is the other person; `?reset-demo` wipes the fake data.
- `npm run dev`: the same port against the real Supabase in `frontend/.env`.
- SQL tests: see `supabase/CLAUDE.md`.

## Rules

- **IMPORTANT: merging to `main` ships to the live site** (Vercel deploys `main` automatically). No
  push, merge, deploy or live database change without Max's OK, and never while they're mid-game.
- **Migrations are Max's to apply** (Supabase SQL editor, or the Supabase MCP with him there). When
  he's away, write the file and test it in Docker; list it as unapplied in the report.
- Server-only secrets (`VAPID_PRIVATE_KEY`, `PUSH_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`) never get a
  `VITE_` prefix: every `VITE_` variable ends up in the public bundle. The root `.env` holds the push
  secrets and is never committed.
- Every user-visible change goes in `CHANGELOG.md` under `[Unreleased]`, in plain words, with
  "Needs migration `00NN`" when it does. A new migration also bumps the `0000 → 00NN` range in
  `README.md`'s setup.

## Not built

- No CI: the checks above run locally only.
- No offline mode: `frontend/public/sw.js` is there only for push notifications.
- More than two people. Code assumes "me and the other one" throughout (`otherUserId()` in
  `frontend/src/utils/api.ts`, the two-seat games).

## Known issues

- Supabase's security advisor flags some older `security definer` functions as callable by signed-out
  users.

## Gotchas

- **Playwright:** the first screenshot after navigating is blank (the page-transition wipe), so take
  a second one. A relative screenshot `filename` lands in the repo root; delete those PNGs before
  committing. Headless Chromium has no emoji font, so emoji show as boxes, which isn't a bug.
  `file:` URLs are blocked: serve scratch HTML with `python3 -m http.server`.
