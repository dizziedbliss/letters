-- See 00_supabase_stub.sql for how to run. Expected results in --- lines.
\set max '00000000-0000-0000-0000-00000000000a'
\set her '00000000-0000-0000-0000-00000000000b'
\set stranger '00000000-0000-0000-0000-00000000000c'
reset role;
delete from realm_games;
delete from notifications where kind = 'game';
insert into auth.users (id, email) values (:'stranger', 'c@x') on conflict do nothing;

\echo '--- 1. she begins a tale (expect seat=1 for her, version=1, empty chat)'
set role authenticated;
select set_config('request.jwt.claim.sub', :'her', false) \gset
select start_realm(array[:'max', :'her']::uuid[], '{"n":1}', null) as id \gset
select get_realm() ->> 'seat' as seat, get_realm() ->> 'version' as version, get_realm() -> 'chat' as chat;

\echo '--- 1b. Max got one game notification pointing at the board (expect 1, t, t)'
reset role;
select count(*) as n, bool_and(recipient = :'max') as to_max, bool_and(url = '/games/realm') as url_ok from notifications where kind = 'game';

\echo '--- 2. both pressing Begin at once keeps the first tale (expect t)'
set role authenticated;
select set_config('request.jwt.claim.sub', :'max', false) \gset
select start_realm(array[:'max', :'her']::uuid[], '{"n":2}', null) = :'id' as same_tale;

\echo '--- 3. Max moves from version 1 (expect 2), then a stale write from version 1 (expect blank)'
select move_realm(:'id', 1, '{"n":3}') as moved;
select move_realm(:'id', 1, '{"n":99}') as stale;
select get_realm() -> 'doc' as doc;

\echo '--- 4. chat shows who said it (expect seat 0 then seat 1)'
select say_realm(:'id', '  hi  ') > 0 as said;
select set_config('request.jwt.claim.sub', :'her', false) \gset
select say_realm(:'id', 'yo') > 0 as said;
select jsonb_agg((c ->> 'seat') || ':' || (c ->> 'text')) as chat from jsonb_array_elements(get_realm() -> 'chat') c;

\echo '--- 5. a stranger sees nothing and changes nothing (expect blank, 0, blank, error)'
select set_config('request.jwt.claim.sub', :'stranger', false) \gset
select get_realm() as theirs;
select count(*) as rows_visible from realm_games;
select move_realm(:'id', 2, '{"n":666}') as moved;
select say_realm(:'id', 'boo');

\echo '--- 6. direct writes and signed out are refused (expect insert error, 0 rows updated, anon error)'
insert into realm_games (players, doc) values (array[:'max', :'her']::uuid[], '{}');
with u as (update realm_games set doc = '{}' returning 1) select count(*) as updated from u;
reset role;
set role anon;
select get_realm();

\echo '--- 7. a new tale replaces the one you saw, chat goes with it (expect t, 0)'
set role authenticated;
select set_config('request.jwt.claim.sub', :'max', false) \gset
select start_realm(array[:'max', :'her']::uuid[], '{"n":4}', :'id') <> :'id' as replaced;
select jsonb_array_length(get_realm() -> 'chat') as chat_rows;
reset role;
