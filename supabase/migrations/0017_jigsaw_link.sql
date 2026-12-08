-- The jigsaw moved to its own page: point its notification there.
-- Run in Supabase: SQL Editor > New query (after 0016). Only the link in start_jigsaw changes.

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
    values (v_other, 'game', public.display_name_of(auth.uid()) || ' started a jigsaw', 'come help finish it :3', '/games/jigsaw');
  end if;
  return v_id;
end;
$$;
