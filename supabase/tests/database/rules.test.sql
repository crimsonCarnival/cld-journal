-- SQL mirrors of rules that also exist in @journal/core. Same cases as
-- packages/core/src/tags.test.ts and dates.test.ts: if one side changes, the
-- other must too.

begin;
create extension if not exists pgtap with schema extensions;

select plan(8);

select is(private.normalize_tag_name('  road   trip '), 'road trip', 'tag: trims and collapses whitespace');
select is(private.normalize_tag_name('MÉXICO'), 'méxico', 'tag: lowercases non-ASCII (needs UTF-8 collation)');
select is(
  private.normalize_tag_name(E'México'),
  private.normalize_tag_name('México'),
  'tag: NFD and NFC spellings are the same tag'
);
select isnt(private.normalize_tag_name('año'), private.normalize_tag_name('ano'), 'tag: accents stay significant');

select ok(private.is_valid_timezone('Etc/GMT+5'), 'timezone: IANA Etc zones accepted');
select ok(not private.is_valid_timezone('UTC+5'), 'timezone: POSIX offsets rejected');

-- EMOTION_KEYS in packages/core/src/mood.ts, in order: id = position + 1.
select results_eq(
  'select stable_key from public.emotions order by id',
  $$values ('happy'), ('calm'), ('grateful'), ('excited'), ('hopeful'), ('sad'), ('anxious'),
    ('angry'), ('frustrated'), ('lonely'), ('tired'), ('confused'), ('reflective')$$,
  'emotions: ids and keys match EMOTION_KEYS'
);

select is_empty(
  $$select p.oid::regprocedure::text
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prosecdef
       and has_function_privilege('anon', p.oid, 'EXECUTE')$$,
  'no SECURITY DEFINER function in public is executable by anon'
);

select * from finish();
rollback;
