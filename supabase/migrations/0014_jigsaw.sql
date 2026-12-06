-- A jigsaw you both play at once. One puzzle at a time: starting a new one replaces the last.
-- Run in Supabase: SQL Editor > New query (after 0013).
--
-- What's saved here is the cut and where every piece is, written when a piece is let go.
-- Pieces being dragged, and who's holding what, travel over a private Realtime channel
-- ("jigsaw"). The photo itself lives in the intro-media bucket under games/, which both of
-- you can already read (0006 only locks letters/).

create table if not exists public.jigsaws (
  id          uuid primary key default gen_random_uuid(),
  created_by  uuid references auth.users (id) on delete set null default auth.uid(),
  cols        smallint not null check (cols between 2 and 8),
  rows        smallint not null check (rows between 2 and 8),
  cut         jsonb not null,  -- {"h": [[1,-1,...]], "v": [[...]]}: which edges stick out
  image       text not null check (image like 'games/%' and image not like '%..%'),
  -- one entry per piece, in id order (id = row * cols + col):
  -- {"row": 0, "col": 2, "x": 1.4, "y": 3.2, "placed": false}
  pieces      jsonb not null,
  started_at  timestamptz not null default now(),
  finished_at timestamptz
);

alter table public.jigsaws enable row level security;

-- Both can look; nobody writes the table directly
drop policy if exists "jigsaw readable by both" on public.jigsaws;
create policy "jigsaw readable by both" on public.jigsaws
  for select to authenticated using (true);

-- The outbox learns about games
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('sent', 'unlocked', 'page', 'reply', 'reaction', 'test', 'game'));

-- The newest puzzle, or null. elapsed_ms / duration_ms are measured by the database, so two
-- phones with different clocks still agree on the time.
create or replace function public.get_jigsaw()
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  select jsonb_build_object(
    'id', j.id, 'cols', j.cols, 'rows', j.rows, 'cut', j.cut, 'image', j.image, 'pieces', j.pieces,
    'elapsed_ms', (extract(epoch from now() - j.started_at) * 1000)::bigint,
    'duration_ms', case when j.finished_at is null then null
                        else (extract(epoch from j.finished_at - j.started_at) * 1000)::bigint end)
  from public.jigsaws j
  order by j.started_at desc
  limit 1;
$$;

-- Start a puzzle (replacing any old one) and tell the other person
create or replace function public.start_jigsaw(p_cols int, p_rows int, p_cut jsonb, p_image text, p_pieces jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_other uuid := public.other_user(auth.uid());
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  if p_cols not between 2 and 8 or p_rows not between 2 and 8 then
    raise exception 'bad size';
  end if;
  if jsonb_typeof(p_pieces) <> 'array' or jsonb_array_length(p_pieces) <> p_cols * p_rows then
    raise exception 'wrong number of pieces';
  end if;
  if jsonb_typeof(p_cut) <> 'object' or p_image not like 'games/%' or p_image like '%..%' then
    raise exception 'bad puzzle';
  end if;

  delete from public.jigsaws where true;
  insert into public.jigsaws (created_by, cols, rows, cut, image, pieces)
  values (auth.uid(), p_cols, p_rows, p_cut, p_image, p_pieces)
  returning id into v_id;

  if v_other is not null then
    insert into public.notifications (recipient, kind, title, body, url)
    values (v_other, 'game', public.display_name_of(auth.uid()) || ' started a jigsaw', 'come help finish it :3', '/games');
  end if;
  return v_id;
end;
$$;

-- A piece was let go at (x, y), in cells from the board's top-left. placed = it clicked into
-- its spot; the database only believes that if it really is close to the right place.
create or replace function public.move_piece(p_game uuid, p_piece int, p_x real, p_y real, p_placed boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  g public.jigsaws;
  pc jsonb;
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;

  select * into g from public.jigsaws where id = p_game for update;
  if not found or g.finished_at is not null then
    return; -- replaced by a newer puzzle, or already done: nothing to move
  end if;
  if p_piece < 0 or p_piece >= jsonb_array_length(g.pieces) then
    raise exception 'no such piece';
  end if;
  if p_x not between -4 and 14 or p_y not between -2 and 16 then
    raise exception 'off the table';
  end if;

  pc := g.pieces -> p_piece;
  if (pc ->> 'placed')::boolean then
    return; -- already in place for good
  end if;

  if p_placed then
    if abs(p_x - (pc ->> 'col')::real) > 0.5 or abs(p_y - (pc ->> 'row')::real) > 0.5 then
      raise exception 'that piece does not go there';
    end if;
    pc := pc || jsonb_build_object('x', (pc ->> 'col')::int, 'y', (pc ->> 'row')::int, 'placed', true);
  else
    pc := pc || jsonb_build_object('x', p_x, 'y', p_y);
  end if;

  update public.jigsaws
  set pieces = jsonb_set(pieces, array[p_piece::text], pc)
  where id = p_game;

  update public.jigsaws j set finished_at = now()
  where j.id = p_game
    and not exists (select 1 from jsonb_array_elements(j.pieces) e where not (e ->> 'placed')::boolean);
end;
$$;

revoke all on function public.get_jigsaw() from public, anon;
revoke all on function public.start_jigsaw(int, int, jsonb, text, jsonb) from public, anon;
revoke all on function public.move_piece(uuid, int, real, real, boolean) from public, anon;
grant execute on function public.get_jigsaw() to authenticated;
grant execute on function public.start_jigsaw(int, int, jsonb, text, jsonb) to authenticated;
grant execute on function public.move_piece(uuid, int, real, real, boolean) to authenticated;

-- Realtime: only the two of you can join the private "jigsaw" channel, listen, or send on it
drop policy if exists "jigsaw channel listen" on realtime.messages;
create policy "jigsaw channel listen" on realtime.messages
  for select to authenticated using (realtime.topic() = 'jigsaw');

drop policy if exists "jigsaw channel send" on realtime.messages;
create policy "jigsaw channel send" on realtime.messages
  for insert to authenticated with check (realtime.topic() = 'jigsaw');
