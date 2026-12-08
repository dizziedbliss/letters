-- Bigger jigsaws (100 to 1000 pieces). Run in Supabase: SQL Editor > New query (after 0014).

alter table public.jigsaws drop constraint if exists jigsaws_cols_check;
alter table public.jigsaws add constraint jigsaws_cols_check check (cols between 2 and 50);
alter table public.jigsaws drop constraint if exists jigsaws_rows_check;
alter table public.jigsaws add constraint jigsaws_rows_check check (rows between 2 and 50);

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
  if p_cols not between 2 and 50 or p_rows not between 2 and 50 or p_cols * p_rows > 1100 then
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
  if not found then
    return; -- replaced by a newer puzzle: nothing to move
  end if;
  if g.finished_at is not null then
    raise exception 'already finished'; -- the caller then reloads what is really saved
  end if;
  if p_piece < 0 or p_piece >= jsonb_array_length(g.pieces) then
    raise exception 'no such piece';
  end if;
  if p_x not between -45 and 95 or p_y not between -2 and 150 then
    raise exception 'off the table';
  end if;

  pc := g.pieces -> p_piece;
  if p_placed then
    if abs(p_x - (pc ->> 'col')::real) > 0.5 or abs(p_y - (pc ->> 'row')::real) > 0.5 then
      raise exception 'that piece does not go there';
    end if;
    pc := pc || jsonb_build_object('x', (pc ->> 'col')::int, 'y', (pc ->> 'row')::int, 'placed', true);
  else
    pc := pc || jsonb_build_object('x', p_x, 'y', p_y, 'placed', false); -- may be pulling it back out
  end if;

  -- one piece to a slot, even when you both drop into it at the same moment
  if (pc ->> 'x')::real = floor((pc ->> 'x')::real) and (pc ->> 'y')::real = floor((pc ->> 'y')::real)
     and (pc ->> 'x')::real between 0 and g.cols - 1 and (pc ->> 'y')::real between 0 and g.rows - 1
     and exists (
       select 1 from jsonb_array_elements(g.pieces) with ordinality o(e, i)
       where o.i - 1 <> p_piece
         and (o.e ->> 'x')::real = (pc ->> 'x')::real and (o.e ->> 'y')::real = (pc ->> 'y')::real) then
    raise exception 'that slot is taken';
  end if;

  update public.jigsaws
  set pieces = jsonb_set(pieces, array[p_piece::text], pc)
  where id = p_game;

  update public.jigsaws j set finished_at = now()
  where j.id = p_game
    and not exists (select 1 from jsonb_array_elements(j.pieces) e where not (e ->> 'placed')::boolean);
end;
$$;

-- Who placed what, kept after a puzzle is replaced (that's what scores and streaks count)
create table if not exists public.jigsaw_places (
  game_id uuid not null,
  piece   int not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  at      timestamptz not null default now(),
  primary key (game_id, piece)
);
alter table public.jigsaw_places enable row level security;
drop policy if exists "jigsaw places readable by both" on public.jigsaw_places;
create policy "jigsaw places readable by both" on public.jigsaw_places
  for select to authenticated using (true);

create or replace function public.log_jigsaw_places()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.jigsaw_places (game_id, piece, user_id)
  select new.id, n.i - 1, auth.uid()
  from jsonb_array_elements(new.pieces) with ordinality n(e, i)
  where (n.e ->> 'placed')::boolean
    and not (old.pieces -> (n.i - 1)::int ->> 'placed')::boolean
    and auth.uid() is not null
  on conflict do nothing;
  -- pulled back out: it no longer counts for anyone
  delete from public.jigsaw_places p
  where p.game_id = new.id and not (new.pieces -> p.piece ->> 'placed')::boolean;
  return new;
end;
$$;

drop trigger if exists jigsaw_places_log on public.jigsaws;
create trigger jigsaw_places_log after update of pieces on public.jigsaws
  for each row execute function public.log_jigsaw_places();

-- Scores for the two of you. p_tz decides where a "day" ends for the day streak.
create or replace function public.get_jigsaw_stats(p_game uuid, p_tz text)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  with days as (
    select distinct user_id, (at at time zone p_tz)::date as d from public.jigsaw_places
  ),
  runs as ( -- consecutive days share the same d + position-from-newest
    select user_id, d, d + (row_number() over (partition by user_id order by d desc))::int as grp from days
  ),
  streaks as (
    select r.user_id, count(*) as n
    from runs r
    where r.grp = (select x.grp from runs x where x.user_id = r.user_id order by x.d desc limit 1)
    group by r.user_id
    having max(r.d) >= (now() at time zone p_tz)::date - 1
  ),
  people as (
    select p.user_id,
           count(*) as total,
           count(*) filter (where p.game_id = p_game) as here
    from public.jigsaw_places p
    group by p.user_id
  ),
  game as (
    select user_id, row_number() over (order by at desc, piece desc) as n
    from public.jigsaw_places where game_id = p_game
  ),
  last as (select user_id from game where n = 1)
  select jsonb_build_object(
    'people', coalesce((
      select jsonb_agg(jsonb_build_object(
        'mine', p.user_id = auth.uid(), 'name', public.display_name_of(p.user_id),
        'here', p.here, 'total', p.total, 'days', coalesce(s.n, 0)))
      from people p left join streaks s using (user_id)), '[]'::jsonb),
    -- pieces in a row by whoever placed the latest one
    'run', (
      select jsonb_build_object('mine', l.user_id = auth.uid(), 'count',
        coalesce((select min(g.n) - 1 from game g where g.user_id <> l.user_id), (select count(*) from game)))
      from last l));
$$;

revoke all on function public.log_jigsaw_places() from public, anon, authenticated;
revoke all on function public.get_jigsaw_stats(uuid, text) from public, anon;
grant execute on function public.get_jigsaw_stats(uuid, text) to authenticated;
