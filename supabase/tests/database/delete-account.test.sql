-- Account deletion: removes only the caller's account and data.
-- Run: pnpm db:test   (supabase test db — local stack must be running)

begin;
create extension if not exists pgtap with schema extensions;

select plan(8);

insert into auth.users (id, email, aud, role) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'a@example.test', 'authenticated', 'authenticated'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'b@example.test', 'authenticated', 'authenticated');

insert into public.journal_entries (id, user_id, title, content_text, journal_at) values
  ('a1000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'A', 'a', now()),
  ('b1000000-0000-4000-8000-000000000001', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'B', 'b', now());
insert into public.tags (id, user_id, name) values
  ('a2000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Tag');
insert into public.entry_tags (entry_id, tag_id, user_id) values
  ('a1000000-0000-4000-8000-000000000001', 'a2000000-0000-4000-8000-000000000001',
   'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');

-- A stored file blocks deletion until the app has removed it.
insert into storage.objects (bucket_id, name, owner_id) values
  ('attachments', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/x/photo.jpg', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');

set local role anon;
select throws_ok($$select public.delete_account()$$, '42501', null, 'anon cannot call delete_account');

reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated"}';
select throws_ok(
  $$select public.delete_account()$$,
  'P0001',
  'stored files remain',
  'refuses while the caller still has stored files'
);

reset role;
set local storage.allow_delete_query = 'true';
delete from storage.objects where bucket_id = 'attachments';

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated"}';
select lives_ok($$select public.delete_account()$$, 'A deletes their own account');

reset role;
select is_empty(
  $$select 1 from auth.users where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'$$,
  'A''s auth user is gone'
);
select is_empty(
  $$select 1 from public.journal_entries where user_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
    union all select 1 from public.tags where user_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
    union all select 1 from public.entry_tags where user_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'$$,
  'A''s rows are gone'
);
select is_empty(
  $$select 1 from public.sync_tombstones where user_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'$$,
  'no tombstones are left for A'
);
select isnt_empty(
  $$select 1 from public.journal_entries where user_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'$$,
  'B''s entries are untouched'
);
select isnt_empty(
  $$select 1 from auth.users where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'$$,
  'B''s account is untouched'
);

select * from finish();
rollback;
