-- Gold & Glory: the board game you two play from your own phones.
-- Run in Supabase: SQL Editor > New query (after 0015). Only adds new things.
--
-- One game at a time. `doc` is the whole table as the phone that moved left it (the rules run in
-- the app, between two people who trust each other), plus a note of the last move so the other
-- phone can animate it. `version` makes writes compare-and-set: a phone that moved from an old
-- picture is refused and re-reads. Nudges and reactions travel on the private "realm" channel.

create table if not exists public.realm_games (
  id         uuid primary key default gen_random_uuid(),
  players    uuid[] not null check (cardinality(players) = 2 and players[1] <> players[2]),
  doc        jsonb not null check (jsonb_typeof(doc) = 'object'),
  version    int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.realm_chat (
  id         bigint generated always as identity primary key,
  game_id    uuid not null references public.realm_games (id) on delete cascade,
  sender     uuid not null references auth.users (id) on delete cascade,
  body       text not null check (char_length(body) between 1 and 300),
  created_at timestamptz not null default now()
);

create index if not exists realm_chat_game on public.realm_chat (game_id, id);

alter table public.realm_games enable row level security;
alter table public.realm_chat enable row level security;

-- Players can look; nobody writes the tables directly (the functions below do)
drop policy if exists "realm readable by its players" on public.realm_games;
create policy "realm readable by its players" on public.realm_games
  for select to authenticated using ((select auth.uid()) = any (players));

drop policy if exists "realm chat readable by its players" on public.realm_chat;
create policy "realm chat readable by its players" on public.realm_chat
  for select to authenticated using (
    exists (select 1 from public.realm_games g where g.id = game_id and (select auth.uid()) = any (g.players)));

-- The current game with its chat, or null. `seat` is which of the two you are (0 or 1).
create or replace function public.get_realm()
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
    'doc', g.doc,
    'chat', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', c.id, 'seat', array_position(g.players, c.sender) - 1, 'text', c.body,
               'at', (extract(epoch from c.created_at) * 1000)::bigint) order by c.id)
      from (select * from public.realm_chat where game_id = g.id order by id desc limit 80) c
    ), '[]'::jsonb))
  from public.realm_games g
  where auth.uid() = any (g.players)
  order by g.created_at desc
  limit 1;
$$;

-- Begin a new tale, replacing the one you were looking at. If someone else already replaced it
-- (both pressed Begin at once), theirs stands and nothing is lost.
create or replace function public.start_realm(p_players uuid[], p_doc jsonb, p_replace uuid)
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
    raise exception 'a tale is for the two of you';
  end if;
  if jsonb_typeof(p_doc) <> 'object' or pg_column_size(p_doc) > 500000 then
    raise exception 'bad table';
  end if;

  perform pg_advisory_xact_lock(hashtext('realm'));
  select id into v_current from public.realm_games order by created_at desc limit 1;
  if v_current is distinct from p_replace then
    return v_current;
  end if;

  delete from public.realm_games where true;
  insert into public.realm_games (players, doc) values (p_players, p_doc) returning id into v_id;

  insert into public.notifications (recipient, kind, title, body, url)
  values (v_other, 'game', public.display_name_of(v_me) || ' opened the tavern door', 'a game of Gold & Glory awaits :3', '/games/realm');
  return v_id;
end;
$$;

-- Write a move. Returns the new version, or null when your picture was stale (re-read and retry).
create or replace function public.move_realm(p_game uuid, p_version int, p_doc jsonb)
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
  if jsonb_typeof(p_doc) <> 'object' or pg_column_size(p_doc) > 500000 then
    raise exception 'bad table';
  end if;
  update public.realm_games
  set doc = p_doc, version = version + 1, updated_at = now()
  where id = p_game and version = p_version and auth.uid() = any (players)
  returning version into v_version;
  return v_version;
end;
$$;

create or replace function public.say_realm(p_game uuid, p_body text)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id bigint;
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  if not exists (select 1 from public.realm_games where id = p_game and auth.uid() = any (players)) then
    raise exception 'not your table';
  end if;
  insert into public.realm_chat (game_id, sender, body)
  values (p_game, auth.uid(), left(trim(p_body), 300))
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.get_realm() from public, anon;
revoke all on function public.start_realm(uuid[], jsonb, uuid) from public, anon;
revoke all on function public.move_realm(uuid, int, jsonb) from public, anon;
revoke all on function public.say_realm(uuid, text) from public, anon;
grant execute on function public.get_realm() to authenticated;
grant execute on function public.start_realm(uuid[], jsonb, uuid) to authenticated;
grant execute on function public.move_realm(uuid, int, jsonb) to authenticated;
grant execute on function public.say_realm(uuid, text) to authenticated;

-- Realtime: only signed-in users (the two of you) can join the private "realm" channel
drop policy if exists "realm channel listen" on realtime.messages;
create policy "realm channel listen" on realtime.messages
  for select to authenticated using (realtime.topic() = 'realm');

drop policy if exists "realm channel send" on realtime.messages;
create policy "realm channel send" on realtime.messages
  for insert to authenticated with check (realtime.topic() = 'realm');
