-- Shared tables for the smaller board games, starting with Paw-do (cat ludo).
-- Run in Supabase: SQL Editor > New query (after 0017). Only adds new things.
-- To undo: drop function public.get_table, public.start_table, public.move_table; drop table
-- public.game_tables; drop the two "pawdo channel" policies on realtime.messages.
--
-- One game of each kind at a time. `doc` is the whole table as the phone that moved left it (the
-- rules run in the app, between two people who trust each other). `version` makes writes
-- compare-and-set: a phone that moved from an old picture is refused and re-reads.

create table if not exists public.game_tables (
  id         uuid primary key default gen_random_uuid(),
  kind       text not null check (kind in ('pawdo')),
  players    uuid[] not null check (cardinality(players) = 2 and players[1] <> players[2]),
  doc        jsonb not null check (jsonb_typeof(doc) = 'object'),
  version    int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists game_tables_kind on public.game_tables (kind, created_at desc);

alter table public.game_tables enable row level security;

-- Players can look; nobody writes the table directly (the functions below do)
grant select on public.game_tables to authenticated;
drop policy if exists "game table readable by its players" on public.game_tables;
create policy "game table readable by its players" on public.game_tables
  for select to authenticated using ((select auth.uid()) = any (players));

-- The current game of a kind, or null. `seat` is which of the two you are (0 or 1).
create or replace function public.get_table(p_kind text)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  select jsonb_build_object(
    'id', g.id,
    'version', g.version,
    'seat', array_position(g.players, auth.uid()) - 1,
    'doc', g.doc)
  from public.game_tables g
  where g.kind = p_kind and auth.uid() = any (g.players)
  order by g.created_at desc
  limit 1;
$$;

-- Begin a new game, replacing the one you were looking at. If someone else already replaced it
-- (both pressed Start at once), theirs stands and nothing is lost.
create or replace function public.start_table(p_kind text, p_players uuid[], p_doc jsonb, p_replace uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
  v_other uuid := public.other_user(auth.uid());
  v_current uuid;
  v_id uuid;
begin
  if v_me is null then
    raise exception 'not signed in';
  end if;
  if v_other is null or cardinality(p_players) <> 2 or not (p_players @> array[v_me, v_other]) then
    raise exception 'a game is for the two of you';
  end if;
  if p_kind is distinct from 'pawdo' or jsonb_typeof(p_doc) <> 'object' or pg_column_size(p_doc) > 100000 then
    raise exception 'bad table';
  end if;

  perform pg_advisory_xact_lock(hashtext('table:' || p_kind));
  select id into v_current from public.game_tables where kind = p_kind order by created_at desc limit 1;
  if v_current is distinct from p_replace then
    return v_current;
  end if;

  delete from public.game_tables where kind = p_kind;
  insert into public.game_tables (kind, players, doc) values (p_kind, p_players, p_doc) returning id into v_id;

  insert into public.notifications (recipient, kind, title, body, url)
  values (v_other, 'game', public.display_name_of(v_me) || ' set up Paw-do', 'your cats are waiting :3', '/games/pawdo');
  return v_id;
end;
$$;

-- Write a move. Returns the new version, or null when your picture was stale (re-read and retry).
create or replace function public.move_table(p_game uuid, p_version int, p_doc jsonb)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_version int;
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  if jsonb_typeof(p_doc) <> 'object' or pg_column_size(p_doc) > 100000 then
    raise exception 'bad table';
  end if;
  update public.game_tables
  set doc = p_doc, version = version + 1, updated_at = now()
  where id = p_game and version = p_version and auth.uid() = any (players)
  returning version into v_version;
  return v_version;
end;
$$;

revoke all on function public.get_table(text) from public, anon;
revoke all on function public.start_table(text, uuid[], jsonb, uuid) from public, anon;
revoke all on function public.move_table(uuid, int, jsonb) from public, anon;
grant execute on function public.get_table(text) to authenticated;
grant execute on function public.start_table(text, uuid[], jsonb, uuid) to authenticated;
grant execute on function public.move_table(uuid, int, jsonb) to authenticated;

-- Realtime: only signed-in users (the two of you) can join the private "pawdo" channel
drop policy if exists "pawdo channel listen" on realtime.messages;
create policy "pawdo channel listen" on realtime.messages
  for select to authenticated using (realtime.topic() = 'pawdo');

drop policy if exists "pawdo channel send" on realtime.messages;
create policy "pawdo channel send" on realtime.messages
  for insert to authenticated with check (realtime.topic() = 'pawdo');
