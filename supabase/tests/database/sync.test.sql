-- Sync contract: change stamping, horizon safety, paging, tombstones, isolation.
-- Note: the whole test is ONE transaction, so every row written here carries
-- the same change_txid, and that transaction is still running. That is
-- exactly the case the horizon exists for.

begin;
create extension if not exists pgtap with schema extensions;

select plan(18);

insert into auth.users (id, email, aud, role) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'a@example.test', 'authenticated', 'authenticated'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'b@example.test', 'authenticated', 'authenticated'),
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'c@example.test', 'authenticated', 'authenticated');

-- A horizon just above this transaction: "pretend we already committed".
create temp table h as select (pg_current_xact_id()::text::bigint + 1)::text as past_us;
grant select on h to authenticated;

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated"}';

insert into public.journal_entries (id, entry_timezone, change_seq) values
  ('a0000000-0000-4000-8000-000000000001', 'UTC', 1),
  ('a0000000-0000-4000-8000-000000000002', 'UTC', 1),
  ('a0000000-0000-4000-8000-000000000003', 'UTC', 1);

select is(
  (select count(distinct change_seq) from public.journal_entries),
  3::bigint,
  'change_seq is server-assigned (client value 1 ignored)'
);
select is(
  (select count(*) from public.journal_entries where change_txid = pg_current_xact_id()),
  3::bigint,
  'change_txid records the writing transaction'
);

select is(
  (select jsonb_array_length(public.sync_pull('journal_entries', '0', 0, public.sync_horizon()) -> 'rows')),
  0,
  'rows from a still-running transaction are below no horizon: not returned yet'
);

-- Paging with a horizon past this transaction.
select is(
  (select jsonb_array_length(public.sync_pull('journal_entries', '0', 0, (select past_us from h), 2) -> 'rows')),
  2,
  'page 1 returns `limit` rows'
);
select ok(
  (select (public.sync_pull('journal_entries', '0', 0, (select past_us from h), 2) ->> 'has_more')::boolean),
  'page 1 reports has_more'
);
select is(
  (select jsonb_array_length(
     public.sync_pull('journal_entries',
       p1 ->> 'next_txid', (p1 ->> 'next_seq')::bigint, (select past_us from h), 2) -> 'rows')
   from (select public.sync_pull('journal_entries', '0', 0, (select past_us from h), 2) as p1) s),
  1,
  'page 2 resumes after the cursor and returns the remaining row'
);

update public.journal_entries set title = 'edited' where id = 'a0000000-0000-4000-8000-000000000001';
select ok(
  (select change_seq from public.journal_entries where id = 'a0000000-0000-4000-8000-000000000001')
    > (select max(change_seq) from public.journal_entries where id <> 'a0000000-0000-4000-8000-000000000001'),
  'an update re-stamps the row so it is pulled again'
);

select throws_ok(
  $$select public.sync_pull('auth.users', '0', 0, '1')$$,
  '22023', null,
  'sync_pull rejects tables outside the whitelist'
);
select throws_ok(
  $$select public.sync_pull('journal_entries', '0', 0, '1', 5000)$$,
  '22023', null,
  'sync_pull caps page size'
);

-- Tombstones
insert into public.tags (id, name) values ('a0000000-0000-4000-8000-0000000000a1', 'Work');
insert into public.entry_tags (entry_id, tag_id)
  values ('a0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-0000000000a1');
delete from public.entry_tags where entry_id = 'a0000000-0000-4000-8000-000000000002';
delete from public.journal_entries where id = 'a0000000-0000-4000-8000-000000000003';

select is(
  (select row_key from public.sync_tombstones where table_name = 'entry_tags'),
  '{"entry_id": "a0000000-0000-4000-8000-000000000002", "tag_id": "a0000000-0000-4000-8000-0000000000a1"}'::jsonb,
  'untagging leaves a tombstone with the composite key'
);
select is(
  (select row_key from public.sync_tombstones where table_name = 'journal_entries'),
  '{"id": "a0000000-0000-4000-8000-000000000003"}'::jsonb,
  'permanent delete leaves a tombstone'
);
select is(
  (select jsonb_array_length(public.sync_pull('sync_tombstones', '0', 0, (select past_us from h)) -> 'rows')),
  2,
  'tombstones are pullable'
);
select throws_ok(
  $$insert into public.sync_tombstones (user_id, table_name, row_key)
    values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'tags', '{}')$$,
  '42501', null,
  'clients cannot write tombstones directly'
);

-- Isolation
set local request.jwt.claims = '{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","role":"authenticated"}';

select is(
  (select jsonb_array_length(public.sync_pull('journal_entries', '0', 0, (select past_us from h)) -> 'rows')),
  0,
  'B pulls none of A''s entries'
);
select is(
  (select jsonb_array_length(public.sync_pull('sync_tombstones', '0', 0, (select past_us from h)) -> 'rows')),
  0,
  'B pulls none of A''s tombstones'
);
select is(
  (select jsonb_array_length(public.sync_pull('profiles', '0', 0, (select past_us from h)) -> 'rows')),
  1,
  'B pulls only own profile'
);

set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select throws_ok(
  $$select public.sync_pull('journal_entries', '0', 0, '1')$$,
  '42501', null,
  'anon cannot call sync_pull'
);

-- Account deletion cascades without leaving tombstones behind.
reset role;
insert into public.journal_entries (user_id, entry_timezone)
  values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'UTC');
delete from auth.users where id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
select is(
  (select count(*) from public.sync_tombstones where user_id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'),
  0::bigint,
  'deleting an account cascades and records no tombstones'
);

select * from finish();
rollback;
