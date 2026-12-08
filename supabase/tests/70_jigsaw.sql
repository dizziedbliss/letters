-- See 00_supabase_stub.sql for how to run. Expected results in --- lines.
\set max '00000000-0000-0000-0000-00000000000a'
\set her '00000000-0000-0000-0000-00000000000b'
reset role;
delete from jigsaws;
delete from notifications where kind = 'game';

\echo '--- 1. she starts a 2x2 (expect one id, then 4 loose pieces, not finished)'
set role authenticated;
select set_config('request.jwt.claim.sub', :'her', false) \gset
select start_jigsaw(2, 2, '{"h":[[1],[-1]],"v":[[1,-1]]}', 'games/x.jpg',
  '[{"row":0,"col":0,"x":3,"y":3,"placed":false},{"row":0,"col":1,"x":4,"y":3,"placed":false},
    {"row":1,"col":0,"x":3,"y":4,"placed":false},{"row":1,"col":1,"x":4,"y":4,"placed":false}]') as id \gset
select jsonb_array_length(get_jigsaw() -> 'pieces') as pieces, get_jigsaw() ->> 'duration_ms' as duration;

\echo '--- 1b. Max got a game notification (expect 1 row, to Max, url /games)'
reset role;
select count(*) as n, bool_and(recipient = :'max') as to_max, bool_and(url = '/games') as url_ok from notifications where kind = 'game';

\echo '--- 2. Max drags piece 0 to (0.9, 1.2): near but not placed (expect x=0.9, placed=false)'
set role authenticated;
select set_config('request.jwt.claim.sub', :'max', false) \gset
select move_piece(:'id', 0, 0.9, 1.2, false);
select get_jigsaw() -> 'pieces' -> 0 as piece0;

\echo '--- 3. he lets go of it on its spot (expect placed=true, x=0, y=0)'
select move_piece(:'id', 0, 0.2, -0.1, true);
select get_jigsaw() -> 'pieces' -> 0 as piece0;

\echo '--- 4. refused: claiming a far-off spot, a piece that does not exist, off the table, (expect 3 errors; piece 0 was pulled out again, so x=5)'
select move_piece(:'id', 1, 3, 3, true);
select move_piece(:'id', 9, 0, 0, false);
select move_piece(:'id', 1, 99, 0, false);
select move_piece(:'id', 0, 5, 5, false);
select get_jigsaw() -> 'pieces' -> 0 ->> 'x' as piece0_x;
select move_piece(:'id', 0, 0, 0, true); -- back in

\echo '--- 5. direct writes and signed out are refused (expect an insert error, 0 rows deleted, an anon error)'
insert into jigsaws (cols, rows, cut, image, pieces) values (2, 2, '{}', 'games/y.jpg', '[]');
with d as (delete from jigsaws returning 1) select count(*) as deleted from d;
reset role;
set role anon;
select get_jigsaw();

\echo '--- 6. the rest go in; last one finishes it (expect finished: duration set)'
set role authenticated;
select set_config('request.jwt.claim.sub', :'her', false) \gset
select move_piece(:'id', 1, 1, 0, true), move_piece(:'id', 2, 0, 1, true);
select get_jigsaw() ->> 'duration_ms' is null as still_running;
select move_piece(:'id', 3, 1.1, 0.9, true);
select get_jigsaw() ->> 'duration_ms' is not null as finished;

\echo '--- 7. a finished puzzle ignores moves (expect no error, no change)'
select move_piece(:'id', 3, 5, 5, false);
select get_jigsaw() -> 'pieces' -> 3 ->> 'placed' as piece3_placed;

\echo '--- 8. a new puzzle replaces it (expect 2 errors: wrong piece count, photo outside games/; then still 1 puzzle)'
select start_jigsaw(3, 3, '{}', 'games/z.jpg', '[]');
select start_jigsaw(2, 2, '{}', 'elsewhere/z.jpg',
  '[{"row":0,"col":0,"x":0,"y":0,"placed":false},{"row":0,"col":1,"x":0,"y":0,"placed":false},{"row":1,"col":0,"x":0,"y":0,"placed":false},{"row":1,"col":1,"x":0,"y":0,"placed":false}]');
reset role;
select count(*) as puzzles from jigsaws;

\echo '--- 9. channel policies: she can use "jigsaw", not another topic (expect t, an insert that works, then an RLS error)'
set role authenticated;
select set_config('realtime.topic', 'jigsaw', false) \gset
select count(*) >= 0 as can_listen from realtime.messages;
insert into realtime.messages (topic, payload) values ('jigsaw', '{}');
select set_config('realtime.topic', 'other', false) \gset
insert into realtime.messages (topic, payload) values ('other', '{}');
reset role;
