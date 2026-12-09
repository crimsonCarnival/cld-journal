-- Authorization tests with two independent accounts (A, B) plus anon.
-- Run: pnpm db:test   (supabase test db — local stack must be running)
-- Everything runs in one transaction and is rolled back.

begin;
create extension if not exists pgtap with schema extensions;

select plan(30);

-- ---------------------------------------------------------------------------
-- Fixtures (as postgres)
-- ---------------------------------------------------------------------------
insert into auth.users (id, email, aud, role) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'a@example.test', 'authenticated', 'authenticated'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'b@example.test', 'authenticated', 'authenticated');

select is(
  (select count(*) from pg_tables where schemaname = 'public' and not rowsecurity),
  0::bigint,
  'RLS is enabled on every public table'
);
select is((select count(*) from public.profiles), 2::bigint, 'signup trigger creates profiles');
select is(
  (select count(*) from public.user_preferences where language = 'system' and theme = 'system'),
  2::bigint,
  'signup trigger creates default preferences'
);

-- ---------------------------------------------------------------------------
-- As user A
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated"}';

select lives_ok(
  $$insert into public.journal_entries (id, title, journal_at, entry_timezone, revision, created_at)
    values ('a1a1a1a1-0000-4000-8000-000000000001', 'A first', '2026-03-01T03:30:00Z',
            'America/Bogota', 99, '2000-01-01')$$,
  'A can create an entry (user_id defaults to auth.uid())'
);
select is(
  (select entry_date from public.journal_entries where id = 'a1a1a1a1-0000-4000-8000-000000000001'),
  '2026-02-28'::date,
  'entry_date is the local date in entry_timezone, not the UTC date'
);
select is(
  (select revision from public.journal_entries where id = 'a1a1a1a1-0000-4000-8000-000000000001'),
  1::bigint,
  'client-supplied revision is ignored on insert'
);
select isnt(
  (select created_at from public.journal_entries where id = 'a1a1a1a1-0000-4000-8000-000000000001'),
  '2000-01-01'::timestamptz,
  'client-supplied created_at is ignored on insert'
);

update public.journal_entries set title = 'A edited', revision = 500
  where id = 'a1a1a1a1-0000-4000-8000-000000000001';
select is(
  (select revision from public.journal_entries where id = 'a1a1a1a1-0000-4000-8000-000000000001'),
  2::bigint,
  'revision increments by exactly one per update, ignoring client value'
);

select throws_ok(
  $$insert into public.journal_entries (user_id, entry_timezone)
    values ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'UTC')$$,
  '42501', null,
  'A cannot create an entry owned by B'
);
select throws_ok(
  $$insert into public.journal_entries (entry_timezone) values ('UTC+5')$$,
  '23514', null,
  'POSIX offset timezones are rejected'
);
select throws_ok(
  $$insert into public.journal_entries (content_json) values ('{"type":"paragraph"}')$$,
  '23514', null,
  'content_json must be a doc node'
);

select lives_ok(
  $$insert into public.tags (id, name) values ('a1a1a1a1-0000-4000-8000-0000000000a1', 'Work')$$,
  'A can create a tag'
);
select throws_ok(
  $$insert into public.tags (name) values ('  WORK ')$$,
  '23505', null,
  'tag names are unique per user after normalization'
);
select is(
  (select normalized_name from public.tags where id = 'a1a1a1a1-0000-4000-8000-0000000000a1'),
  'work',
  'normalized_name is server-computed'
);
select lives_ok(
  $$insert into public.entry_tags (entry_id, tag_id)
    values ('a1a1a1a1-0000-4000-8000-000000000001', 'a1a1a1a1-0000-4000-8000-0000000000a1')$$,
  'A can tag own entry with own tag'
);
select lives_ok(
  $$insert into public.entry_emotions (entry_id, emotion_id)
    values ('a1a1a1a1-0000-4000-8000-000000000001', 2)$$,
  'A can add an emotion to own entry'
);
select throws_ok(
  $$insert into public.attachments (entry_id, storage_path, original_filename, mime_type, size_bytes)
    values ('a1a1a1a1-0000-4000-8000-000000000001',
            'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb/x/photo.jpg', 'photo.jpg', 'image/jpeg', 10)$$,
  '23514', null,
  'attachment storage_path must live under the owner''s folder'
);
select lives_ok(
  $$insert into storage.objects (bucket_id, name)
    values ('attachments', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/att1/photo.jpg')$$,
  'A can upload into own storage folder'
);
select is((select count(*) from public.emotions), 13::bigint, 'emotions reference data is readable');

-- ---------------------------------------------------------------------------
-- As user B
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","role":"authenticated"}';

select is((select count(*) from public.journal_entries), 0::bigint, 'B cannot see A''s entries');
select is((select count(*) from public.tags), 0::bigint, 'B cannot see A''s tags');
select is((select count(*) from public.entry_tags), 0::bigint, 'B cannot see A''s entry_tags');
select is((select count(*) from public.profiles), 1::bigint, 'B sees only own profile');
select is(
  (select count(*) from storage.objects where bucket_id = 'attachments'),
  0::bigint,
  'B cannot see A''s stored files'
);

-- Silent no-ops under RLS (0 rows affected); verified as postgres below.
update public.journal_entries set title = 'hacked' where id = 'a1a1a1a1-0000-4000-8000-000000000001';
delete from public.journal_entries where id = 'a1a1a1a1-0000-4000-8000-000000000001';

insert into public.tags (id, name) values ('b1b1b1b1-0000-4000-8000-0000000000b1', 'Mine');
select throws_ok(
  $$insert into public.entry_tags (entry_id, tag_id)
    values ('a1a1a1a1-0000-4000-8000-000000000001', 'b1b1b1b1-0000-4000-8000-0000000000b1')$$,
  '23503', null,
  'B cannot attach own tag to A''s entry (composite FK)'
);
select throws_ok(
  $$insert into public.entry_tags (entry_id, tag_id, user_id)
    values ('a1a1a1a1-0000-4000-8000-000000000001', 'a1a1a1a1-0000-4000-8000-0000000000a1',
            'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')$$,
  '42501', null,
  'B cannot forge a link row owned by A'
);

insert into public.journal_entries (id, entry_timezone)
  values ('b1b1b1b1-0000-4000-8000-000000000001', 'Europe/Madrid');
select throws_ok(
  $$update public.journal_entries set user_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
    where id = 'b1b1b1b1-0000-4000-8000-000000000001'$$,
  '23514', null,
  'B cannot hand an entry over to A (user_id is immutable)'
);
select throws_ok(
  $$insert into storage.objects (bucket_id, name)
    values ('attachments', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/evil/file.jpg')$$,
  '42501', null,
  'B cannot upload into A''s storage folder'
);

-- ---------------------------------------------------------------------------
-- As anon
-- ---------------------------------------------------------------------------
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';

select throws_ok(
  $$select count(*) from public.journal_entries$$,
  '42501', null,
  'anon has no access to journal tables at all'
);

-- ---------------------------------------------------------------------------
-- Back to postgres: confirm B's update/delete were no-ops
-- ---------------------------------------------------------------------------
reset role;

select is(
  (select title from public.journal_entries where id = 'a1a1a1a1-0000-4000-8000-000000000001'),
  'A edited',
  'B''s update of A''s entry changed nothing, and B''s delete removed nothing'
);

select * from finish();
rollback;
