-- See 00_supabase_stub.sql for how to run. Expected results in --- lines.
\set max '00000000-0000-0000-0000-00000000000a'
\set her '00000000-0000-0000-0000-00000000000b'
\set stranger '00000000-0000-0000-0000-00000000000c'
\set one '10000000-0000-4000-8000-000000000001'
\set two '10000000-0000-4000-8000-000000000002'
reset role;
delete from board_items;
insert into auth.users (id, email) values (:'stranger', 'c@x') on conflict do nothing;

\echo '--- 0. looking at an empty board, then hearing about something made and removed after (expect 0, then 1 null)'
set role authenticated;
select set_config('request.jwt.claim.sub', :'her', false) \gset
select (get_board() ->> 'rev')::bigint as empty_rev \gset
select :empty_rev as rev;
select save_board(jsonb_build_array(jsonb_build_object('id', :'one', 'kind', 'note', 'z', 1, 'doc', '{}'::jsonb)));
select save_board(jsonb_build_array(jsonb_build_object('id', :'one', 'doc', null)));
select right(i ->> 'id', 1) as item, i -> 'doc' as doc from jsonb_array_elements(get_board(:empty_rev) -> 'items') i;

\echo '--- 1. she draws two strokes (expect 2 items, more=f)'
set role authenticated;
select set_config('request.jwt.claim.sub', :'her', false) \gset
select save_board(jsonb_build_array(
  jsonb_build_object('id', :'one', 'kind', 'stroke', 'z', 1, 'doc', '{"n":1}'::jsonb),
  jsonb_build_object('id', :'two', 'kind', 'stroke', 'z', 2.5, 'doc', '{"n":2}'::jsonb)));
select jsonb_array_length(get_board() -> 'items') as items, get_board() ->> 'more' as more;
select (get_board() ->> 'rev')::bigint as seen \gset

\echo '--- 2. nothing new since then (expect 0, t)'
select jsonb_array_length(get_board(:seen) -> 'items') as items, (get_board(:seen) ->> 'rev')::bigint = :seen as same_rev;

\echo '--- 3. Max changes one and removes the other: she hears about exactly those (expect one n=9, two null)'
select set_config('request.jwt.claim.sub', :'max', false) \gset
select save_board(jsonb_build_array(
  jsonb_build_object('id', :'one', 'kind', 'stroke', 'z', 1, 'doc', '{"n":9}'::jsonb),
  jsonb_build_object('id', :'two', 'doc', null)));
select set_config('request.jwt.claim.sub', :'her', false) \gset
select right(i ->> 'id', 1) as item, i -> 'doc' as doc from jsonb_array_elements(get_board(:seen) -> 'items') i;

\echo '--- 3b. a fresh phone does not get the removed one (expect 1); she made it, he changed it (expect t, t)'
select jsonb_array_length(get_board() -> 'items') as items;
select created_by = :'her' as by_her, updated_by = :'max' as then_max from board_items where id = :'one';

\echo '--- 4. saving the same batch twice, or removing something that never existed, is fine (expect 1 item)'
select save_board(jsonb_build_array(jsonb_build_object('id', :'one', 'kind', 'stroke', 'z', 1, 'doc', '{"n":9}'::jsonb)));
select save_board(jsonb_build_array(jsonb_build_object('id', :'one', 'kind', 'stroke', 'z', 1, 'doc', '{"n":9}'::jsonb)));
select save_board('[{"id":"10000000-0000-4000-8000-0000000000ff","doc":null}]');
select jsonb_array_length(get_board() -> 'items') as items;

\echo '--- 5. a big board comes in pages (expect 1000 t, then 201 f)'
select save_board((select jsonb_agg(jsonb_build_object('id', gen_random_uuid(), 'kind', 'stroke', 'z', batch * n, 'doc', '{}'::jsonb)) from generate_series(1, 200) n))
from generate_series(1, 6) batch;
select jsonb_array_length(b -> 'items') as items, b ->> 'more' as more, (b ->> 'rev')::bigint as next from get_board() b \gset p1_
\echo :p1_items :p1_more
select jsonb_array_length(b -> 'items') as items, b ->> 'more' as more from get_board(:p1_next) b;

\echo '--- 6. refused: no doc at all, a doc that is not an object, a silly kind, too big, too many (expect 5 errors)'
select save_board('[{"id":"10000000-0000-4000-8000-0000000000aa","kind":"stroke","z":1}]');
select save_board('[{"id":"10000000-0000-4000-8000-0000000000aa","kind":"stroke","z":1,"doc":[1]}]');
select save_board('[{"id":"10000000-0000-4000-8000-0000000000aa","kind":"Bad Kind","z":1,"doc":{}}]');
select save_board(jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'kind', 'stroke', 'z', 1, 'doc', jsonb_build_object('a', repeat('x', 200001)))));
select save_board((select jsonb_agg(jsonb_build_object('id', gen_random_uuid(), 'doc', null)) from generate_series(1, 201)));

\echo '--- 7. direct writes are refused, even by the two of you (expect 3 errors)'
insert into board_items (id, kind, z, doc, rev) values (gen_random_uuid(), 'stroke', 1, '{}', 1);
update board_items set doc = '{}';
delete from board_items;

\echo '--- 8. a stranger sees nothing and saves nothing (expect 0, 0, error)'
select set_config('request.jwt.claim.sub', :'stranger', false) \gset
select count(*) as rows_visible from board_items;
select jsonb_array_length(get_board() -> 'items') as items;
select save_board(jsonb_build_array(jsonb_build_object('id', :'one', 'doc', null)));

\echo '--- 9. signed out: refused (expect 2 errors)'
reset role;
set role anon;
select get_board();
select save_board('[]');

\echo '--- 10. she draws alone: he gets one buzz, a second one within the hour is refused (expect t, f, then 1 row for Max to /board)'
reset role;
delete from board_items;
delete from notifications where kind = 'board';
set role authenticated;
select set_config('request.jwt.claim.sub', :'her', false) \gset
select announce_board() as first;
select announce_board() as second;
reset role;
select recipient = :'max' as for_max, title, url from notifications where kind = 'board';

\echo '--- 11. an hour later it buzzes again, but not while he is drawing too (expect t, then f)'
update notifications set created_at = now() - interval '61 minutes' where kind = 'board';
set role authenticated;
select announce_board() as an_hour_later;
reset role;
delete from notifications where kind = 'board';
set role authenticated;
select set_config('request.jwt.claim.sub', :'max', false) \gset
select save_board(jsonb_build_array(jsonb_build_object('id', :'one', 'kind', 'stroke', 'z', 1, 'doc', '{}'::jsonb)));
select set_config('request.jwt.claim.sub', :'her', false) \gset
select announce_board() as while_he_draws;

\echo '--- 12. a stranger and someone signed out cannot buzz anyone (expect 2 errors)'
select set_config('request.jwt.claim.sub', :'stranger', false) \gset
select announce_board();
reset role;
set role anon;
select announce_board();

\echo '--- 13. the live channel: she can send and listen, a stranger can do neither (expect INSERT ok, 1, then error, 0)'
reset role;
set role authenticated;
select set_config('realtime.topic', 'board', false) \gset
select set_config('request.jwt.claim.sub', :'her', false) \gset
insert into realtime.messages (topic) values ('board');
select count(*) as she_hears from realtime.messages;
select set_config('request.jwt.claim.sub', :'stranger', false) \gset
insert into realtime.messages (topic) values ('board');
select count(*) as stranger_hears from realtime.messages;
reset role;
delete from realtime.messages;
delete from notifications where kind = 'board';
delete from board_items;
