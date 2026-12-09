# supabase

The database is the security boundary: the browser holds only the publishable key, so row-level
security and `security definer` functions decide everything. A rule enforced only in the app isn't
enforced.

## Migrations

- Numbered `00NN_name.sql`, run in order by hand in the Supabase SQL editor. Append-only: **never
  edit a migration that has been applied**; write the next number instead.
- Open each file with the header the others use: what it adds, "Run in Supabase: SQL Editor > New
  query (after 00NN)", and how to undo it.
- Make them re-runnable: `create table if not exists`, `create or replace function`,
  `drop policy if exists` before `create policy`, `drop trigger if exists` before `create trigger`.
- A new table gets `enable row level security`, its policies and its grants in the same file. The
  app writes game and thread state only through functions, so those tables grant `select` and nothing
  more.
- `security definer` functions always `set search_path = public` and check `auth.uid()` themselves.
- **A new private Realtime topic needs two policies on `realtime.messages`** (`select` and
  `insert`, matching `realtime.topic()`), as in 0011, 0014, 0016 and 0018. Without them the channel
  never connects.
- Two placeholder emails, `YOUR_EMAIL_HERE` and `HER_EMAIL_HERE`, are filled in by hand when run. The
  real ones never go in the repo.
- A new RPC also needs a branch in `frontend/src/demo/fakeFetch.ts` (see `frontend/CLAUDE.md`).
- A change to the letter lock rules goes in three places: the SQL, the copy in
  `frontend/src/demo/fakeFetch.ts` (`lockOf`), and `tests/10_locks.sql`.

## Tests

`tests/` runs every migration against a throwaway Postgres 16 in Docker, with a stub of what
Supabase provides (`00_supabase_stub.sql`: roles, `auth.uid()`, storage, `pg_net`, `pg_cron`, Vault).
The exact commands are in the header of `00_supabase_stub.sql`. Each test file prints its
expectations in `---` lines; read the output against them, since nothing fails automatically.

- Each migration that adds rules gets a numbered test file (`90_game_tables.sql` tests 0018).
- Tests switch users with `set role authenticated` plus
  `set_config('request.jwt.claim.sub', <uuid>, false)`, and always try a stranger too.
- When a migration uses something Supabase provides that the stub lacks, add it to the stub.

## Gotchas

- **Adding a game kind to `game_tables` is a migration:** the `kind in (...)` check, the
  `p_kind` check inside `start_table`, the notification's URL, and Realtime policies for its topic.
