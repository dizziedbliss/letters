-- Run after 70_jigsaw.sql. Expected results in --- lines.
\set max '00000000-0000-0000-0000-00000000000a'
\set her '00000000-0000-0000-0000-00000000000b'
reset role;
delete from jigsaws;
delete from jigsaw_places;

set role authenticated;
select set_config('request.jwt.claim.sub', :'her', false) \gset
\echo '--- 1. a 40x25 (1000 pieces) starts (expect 1000); 51 wide is refused (error)'
select start_jigsaw(40, 25, '{}', 'games/big.jpg',
  (select jsonb_agg(jsonb_build_object('row', i / 40, 'col', i % 40, 'x', -20, 'y', 30, 'placed', false) order by i)
   from generate_series(0, 999) i)) as id \gset
select jsonb_array_length(get_jigsaw() -> 'pieces') as pieces;
select start_jigsaw(51, 2, '{}', 'games/big.jpg', '[]');

\echo '--- 2. far-off spots on the wide table save (expect no error)'
select move_piece(:'id', 5, -30, 60, false);

\echo '--- 3. she places 1, Max places 2: her here=1, his here=2, run is his x2, days 1'
select move_piece(:'id', 0, 0, 0, true);
select set_config('request.jwt.claim.sub', :'max', false) \gset
select move_piece(:'id', 1, 1, 0, true), move_piece(:'id', 2, 2, 0, true);
select jsonb_pretty(get_jigsaw_stats(:'id', 'Asia/Kolkata'));

\echo '--- 4. streak: add yesterday and 3 days ago for Max (expect days=2, here still 2)'
reset role;
insert into jigsaw_places values (gen_random_uuid(), 0, :'max', now() - interval '1 day'),
                                 (gen_random_uuid(), 0, :'max', now() - interval '3 days');
set role authenticated;
select jsonb_pretty(get_jigsaw_stats(:'id', 'Asia/Kolkata') -> 'people');

\echo '--- 4b. Max pulls piece 1 back out (expect placed=false, his here=1)'
select set_config('request.jwt.claim.sub', :'max', false) \gset
select move_piece(:'id', 1, 10, 10, false);
select get_jigsaw() -> 'pieces' -> 1 ->> 'placed' as piece1_placed;
select e ->> 'here' as here from jsonb_array_elements(get_jigsaw_stats(:'id', 'UTC') -> 'people') e where (e ->> 'mine')::boolean;

\echo '--- 4c. two pieces, one slot (expect an error: piece 3 cannot join piece 2)'
select move_piece(:'id', 3, 2, 0, false);

\echo '--- 5. no direct writes (expect an error), anon refused (error)'
insert into jigsaw_places values (gen_random_uuid(), 0, :'max');
reset role;
set role anon;
select get_jigsaw_stats(:'id', 'UTC');
reset role;
