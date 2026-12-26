-- The scrapbook: one endless board you both draw on.
-- Run in Supabase: SQL Editor > New query (after 0018). Only adds new things.
-- To undo: drop function public.get_board, public.save_board, public.announce_board; drop table
-- public.board_items; drop sequence public.board_rev; drop the two "board channel" policies on
-- realtime.messages.
--
-- One row per thing on the board (a stroke, a note, a photo...).
-- `doc` is what the app needs to draw it. The last write to an item wins. Every write gets the next
-- `rev`, so a phone asks only for what changed since it last looked. A removed item stays as an
-- empty row (doc null), or the other phone would never hear that it's gone.

create sequence if not exists public.board_rev;

create table if not exists public.board_items (
  id         uuid primary key,
  kind       text not null check (kind ~ '^[a-z]{1,20}$'),
  z          double precision not null,
  doc        jsonb check (doc is null or jsonb_typeof(doc) = 'object'),
  rev        bigint not null,
  created_by uuid references auth.users (id) on delete set null,
  updated_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists board_items_rev on public.board_items (rev);

alter table public.board_items enable row level security;
revoke all on sequence public.board_rev from anon, authenticated;

-- The two of you can look; nobody writes the table directly (save_board does)
revoke all on public.board_items from anon, authenticated;
grant select on public.board_items to authenticated;
drop policy if exists "board readable by both" on public.board_items;
create policy "board readable by both" on public.board_items
  for select to authenticated
  using (exists (select 1 from public.profiles p where p.id = (select auth.uid())));

-- What changed after p_since, oldest first, in pages. p_since = -1 is the whole board, without the
-- removed items (0 would hide removals from a phone that first looked at an empty board). Ask
-- again from the returned rev while `more` is true.
create or replace function public.get_board(p_since bigint default -1)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  with news as (
    select id, kind, z, doc, rev from public.board_items
    where rev > p_since and (p_since >= 0 or doc is not null)
    order by rev
    limit 1001
  ), page as (
    select * from news order by rev limit 1000
  )
  select jsonb_build_object(
    'rev', coalesce((select max(rev) from page), greatest(p_since, 0)),
    'more', (select count(*) from news) > 1000,
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'z', z, 'doc', doc) order by rev) from page), '[]'));
$$;

-- Save a batch: [{"id", "kind", "z", "doc"}, ...], or {"id", "doc": null} to remove one.
create or replace function public.save_board(p_items jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
  it jsonb;
begin
  if v_me is null or not exists (select 1 from public.profiles where id = v_me) then
    raise exception 'not signed in';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 200 then
    raise exception 'bad batch';
  end if;

  -- One save at a time. Without this, a slower save could land with a lower rev after the other
  -- phone had already read past it, and never be seen.
  perform pg_advisory_xact_lock(hashtext('board'));

  for it in select value from jsonb_array_elements(p_items) loop
    if jsonb_typeof(it -> 'doc') = 'object' then
      if length(it ->> 'doc') > 200000 then
        raise exception 'too big for the board';
      end if;
      insert into public.board_items (id, kind, z, doc, rev, created_by, updated_by)
      values ((it ->> 'id')::uuid, it ->> 'kind', (it ->> 'z')::double precision, it -> 'doc',
              nextval('public.board_rev'), v_me, v_me)
      on conflict (id) do update
      set kind = excluded.kind, z = excluded.z, doc = excluded.doc, rev = excluded.rev,
          updated_by = v_me, updated_at = now();
    elsif it -> 'doc' = 'null'::jsonb then
      update public.board_items
      set doc = null, rev = nextval('public.board_rev'), updated_by = v_me, updated_at = now()
      where id = (it ->> 'id')::uuid and doc is not null;
    else
      raise exception 'bad item';
    end if;
  end loop;
end;
$$;

revoke all on function public.get_board(bigint) from public, anon;
revoke all on function public.save_board(jsonb) from public, anon;
grant execute on function public.get_board(bigint) to authenticated;
grant execute on function public.save_board(jsonb) to authenticated;

-- The outbox learns about the board
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('sent', 'unlocked', 'page', 'reply', 'reaction', 'test', 'game', 'board'));

-- "I'm drawing and you're not here": buzz the other one, at most once an hour, and not while they're
-- drawing too. Returns whether it did.
create or replace function public.announce_board()
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
  v_other uuid := public.other_user(auth.uid());
begin
  if v_me is null or not exists (select 1 from public.profiles where id = v_me) then
    raise exception 'not signed in';
  end if;
  perform pg_advisory_xact_lock(hashtext('board-news'));
  if v_other is null
     or exists (select 1 from public.notifications
                where recipient = v_other and kind = 'board' and created_at > now() - interval '1 hour')
     or exists (select 1 from public.board_items
                where updated_by = v_other and updated_at > now() - interval '2 minutes') then
    return false;
  end if;
  insert into public.notifications (recipient, kind, title, body, url)
  values (v_other, 'board', public.display_name_of(v_me) || ' is on your scrapbook', 'come draw too :3', '/board');
  return true;
end;
$$;

revoke all on function public.announce_board() from public, anon;
grant execute on function public.announce_board() to authenticated;

-- Realtime: only the two of you can join the private "board" channel
drop policy if exists "board channel listen" on realtime.messages;
create policy "board channel listen" on realtime.messages
  for select to authenticated
  using (realtime.topic() = 'board' and exists (select 1 from public.profiles p where p.id = (select auth.uid())));

drop policy if exists "board channel send" on realtime.messages;
create policy "board channel send" on realtime.messages
  for insert to authenticated
  with check (realtime.topic() = 'board' and exists (select 1 from public.profiles p where p.id = (select auth.uid())));
