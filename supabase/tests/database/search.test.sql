-- Server-side search: matching, isolation between accounts, hostile input.
-- Run: pnpm db:test   (supabase test db — local stack must be running)
-- Everything runs in one transaction and is rolled back.

begin;
create extension if not exists pgtap with schema extensions;

select plan(15);

-- ---------------------------------------------------------------------------
-- Fixtures (as postgres)
-- ---------------------------------------------------------------------------
insert into auth.users (id, email, aud, role) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'a@example.test', 'authenticated', 'authenticated'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'b@example.test', 'authenticated', 'authenticated');

insert into public.journal_entries (id, user_id, title, content_text, journal_at, deleted_at) values
  ('a1000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
   'Día de campo', 'Fuimos a León con la familia', '2026-12-01T10:00:00Z', null),
  ('a1000000-0000-4000-8000-000000000002', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
   null, 'Notes about the garden', '2026-12-02T10:00:00Z', null),
  ('a1000000-0000-4000-8000-000000000003', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
   'Garden', 'Planted tomatoes', '2026-12-03T10:00:00Z', null),
  ('a1000000-0000-4000-8000-000000000004', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
   null, 'garden in the trash', '2026-12-04T10:00:00Z', now()),
  ('b1000000-0000-4000-8000-000000000001', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
   'Garden of B', 'León', '2026-12-05T10:00:00Z', null);

insert into public.tags (id, user_id, name) values
  ('a2000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Vacaciones');
insert into public.entry_tags (entry_id, tag_id, user_id) values
  ('a1000000-0000-4000-8000-000000000002', 'a2000000-0000-4000-8000-000000000001',
   'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');

insert into public.attachments (id, user_id, entry_id, storage_path, original_filename, mime_type, size_bytes, deleted_at) values
  ('a3000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
   'a1000000-0000-4000-8000-000000000003', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/a3/Receta.pdf',
   'Receta de la abuela.pdf', 'application/pdf', 10, null),
  ('a3000000-0000-4000-8000-000000000002', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
   'a1000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/a3b/old.pdf',
   'Factura vieja.pdf', 'application/pdf', 10, now()),
  ('b3000000-0000-4000-8000-000000000001', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
   'b1000000-0000-4000-8000-000000000001', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb/b3/r.pdf',
   'Receta secreta.pdf', 'application/pdf', 10, null);

select has_index('public', 'journal_entries', 'journal_entries_search_idx', 'search index exists');

-- ---------------------------------------------------------------------------
-- As user A
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated"}';

select results_eq(
  $$select id from public.search_entries('leon')$$,
  $$values ('a1000000-0000-4000-8000-000000000001'::uuid)$$,
  'matches ignoring case and accents, and only the caller''s entries'
);
select results_eq(
  $$select id from public.search_entries('DIA camp')$$,
  $$values ('a1000000-0000-4000-8000-000000000001'::uuid)$$,
  'every word must match, each as a prefix'
);
select is_empty(
  $$select id from public.search_entries('leon unrelated')$$,
  'a word that appears nowhere excludes the entry'
);
select results_eq(
  $$select id from public.search_entries('garden')$$,
  $$values ('a1000000-0000-4000-8000-000000000003'::uuid),
           ('a1000000-0000-4000-8000-000000000002'::uuid)$$,
  'title hits rank first; trashed entries and other accounts are excluded'
);
select results_eq(
  $$select id from public.search_entries('vacac')$$,
  $$values ('a1000000-0000-4000-8000-000000000002'::uuid)$$,
  'tag names match'
);
select is_empty($$select id from public.search_entries('   ')$$, 'blank query returns nothing');
select is_empty($$select id from public.search_entries(null)$$, 'null query returns nothing');
select lives_ok(
  $$select id from public.search_entries($q$it's a \ & | ! <-> :* ( ' "$q$)$$,
  'tsquery syntax and quotes in the input never raise an error'
);
select results_eq(
  $$select id from public.search_entries('abuela')$$,
  $$values ('a1000000-0000-4000-8000-000000000003'::uuid)$$,
  'attachment file names match'
);
select is_empty(
  $$select id from public.search_entries('factura')$$,
  'removed attachments do not match'
);
select results_eq(
  $$select count(*) from public.search_entries('garden', 1)$$,
  $$values (1::bigint)$$,
  'p_limit caps the result'
);

-- ---------------------------------------------------------------------------
-- As user B: sees only their own entry
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","role":"authenticated"}';
select results_eq(
  $$select id from public.search_entries('garden')$$,
  $$values ('b1000000-0000-4000-8000-000000000001'::uuid)$$,
  'B finds only B''s entries'
);
select results_eq(
  $$select id from public.search_entries('receta')$$,
  $$values ('b1000000-0000-4000-8000-000000000001'::uuid)$$,
  'B never matches A''s attachment names'
);

-- ---------------------------------------------------------------------------
-- As anon
-- ---------------------------------------------------------------------------
reset role;
set local role anon;
select throws_ok(
  $$select * from public.search_entries('garden')$$,
  '42501',
  null,
  'anon cannot call search_entries'
);

select * from finish();
rollback;
