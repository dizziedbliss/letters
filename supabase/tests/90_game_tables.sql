-- See 00_supabase_stub.sql for how to run. Expected results in --- lines.
\set max '00000000-0000-0000-0000-00000000000a'
\set her '00000000-0000-0000-0000-00000000000b'
\set stranger '00000000-0000-0000-0000-00000000000c'
reset role;
delete from game_tables;
delete from notifications where kind = 'game';
insert into auth.users (id, email) values (:'stranger', 'c@x') on conflict do nothing;

\echo '--- 1. she sets up a game (expect seat=1, version=1)'
set role authenticated;
select set_config('request.jwt.claim.sub', :'her', false) \gset
select start_table('pawdo', array[:'max', :'her']::uuid[], '{"n":1}', null) as id \gset
select get_table('pawdo') ->> 'seat' as seat, get_table('pawdo') ->> 'version' as version;

\echo '--- 1b. Max got one notification pointing at Paw-do (expect 1, t, t)'
reset role;
select count(*) as n, bool_and(recipient = :'max') as to_max, bool_and(url = '/games/pawdo') as url_ok from notifications where kind = 'game';

\echo '--- 2. both pressing Start at once keeps the first game (expect t)'
set role authenticated;
select set_config('request.jwt.claim.sub', :'max', false) \gset
select start_table('pawdo', array[:'max', :'her']::uuid[], '{"n":2}', null) = :'id' as same_game;

\echo '--- 3. Max moves from version 1 (expect 2), a stale write is refused (expect blank), doc is n=3'
select move_table(:'id', 1, '{"n":3}') as moved;
select move_table(:'id', 1, '{"n":99}') as stale;
select get_table('pawdo') -> 'doc' as doc;

\echo '--- 4. a stranger sees nothing and changes nothing (expect blank, 0, blank)'
select set_config('request.jwt.claim.sub', :'stranger', false) \gset
select get_table('pawdo') as theirs;
select count(*) as rows_visible from game_tables;
select move_table(:'id', 2, '{"n":666}') as moved;

\echo '--- 5. direct writes, unknown kinds and signed out are refused (expect error, 0, error, error)'
insert into game_tables (kind, players, doc) values ('pawdo', array[:'max', :'her']::uuid[], '{}');
with u as (update game_tables set doc = '{}' returning 1) select count(*) as updated from u;
select set_config('request.jwt.claim.sub', :'max', false) \gset
select start_table('chess', array[:'max', :'her']::uuid[], '{}', null);
reset role;
set role anon;
select get_table('pawdo');

\echo '--- 6. a new game replaces the one you saw (expect t, 1)'
set role authenticated;
select set_config('request.jwt.claim.sub', :'max', false) \gset
select start_table('pawdo', array[:'max', :'her']::uuid[], '{"n":4}', :'id') <> :'id' as replaced;
reset role;
select count(*) as tables from game_tables;
