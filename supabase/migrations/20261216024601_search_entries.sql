-- Indexed full-text search over journal entries (spec §14), for clients that
-- search on the server (the future web app). The mobile app searches its own
-- offline cache with SQLite FTS5 and matches the same way: every word, as a
-- prefix, ignoring case and accents.
--
-- English and Spanish: the 'simple' configuration (no stemming, no stop
-- words) plus unaccent. Entries are not tagged with a language and often mix
-- both, so a language-specific stemmer would mangle half of them.
--
-- The tsvector is an expression index, not a stored column: a stored column
-- would be sent to every device by sync_pull (to_jsonb of the whole row).

create extension if not exists unaccent with schema extensions;

-- unaccent() is STABLE because its dictionary could be changed. Naming the
-- dictionary explicitly makes the result depend only on the input, which is
-- the documented way to use it in an index expression.
create function private.search_text(p_text text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(p_text, ''));
$$;

-- Title weighs more than body when ranking.
create function private.entry_search_vector(p_title text, p_body text)
returns tsvector
language sql
immutable
parallel safe
set search_path = ''
as $$
  select setweight(to_tsvector('simple'::regconfig, private.search_text(p_title)), 'A')
      || setweight(to_tsvector('simple'::regconfig, private.search_text(p_body)), 'D');
$$;

-- What the user typed → "w1:* & w2:*". The input is split into lexemes by the
-- text parser first, and each lexeme is quoted, so tsquery syntax typed by the
-- user (& | ! <-> :*) is plain text and can never raise a syntax error.
-- NULL when nothing is searchable.
create function private.search_query(p_input text)
returns tsquery
language sql
immutable
parallel safe
set search_path = ''
as $$
  select to_tsquery(
           'simple'::regconfig,
           string_agg(
             '''' || replace(replace(lexeme, '\', '\\'), '''', '''''') || ''':*',
             ' & '
           )
         )
    from unnest(to_tsvector('simple'::regconfig, private.search_text(p_input)));
$$;

create index journal_entries_search_idx on public.journal_entries
  using gin (private.entry_search_vector(title, content_text));

-- Live entries matching `p_query`, best first. An entry matches when its
-- title and text contain every word, or when one of its tags does (a query
-- whose words are split between the text and a tag does not match; the
-- offline search on the phone has no such limit). SECURITY INVOKER: RLS
-- limits rows to the caller's own.
create function public.search_entries(p_query text, p_limit integer default 50)
returns setof public.journal_entries
language sql
stable
security invoker
set search_path = ''
as $$
  with q as (
    select private.search_query(p_query) as tsq
  ),
  hits as (
    select e.id
      from public.journal_entries e, q
     where private.entry_search_vector(e.title, e.content_text) @@ q.tsq
    union
    select et.entry_id
      from public.entry_tags et
      join public.tags t on t.id = et.tag_id and t.user_id = et.user_id, q
     where t.deleted_at is null
       and to_tsvector('simple'::regconfig, private.search_text(t.name)) @@ q.tsq
  )
  select e.*
    from public.journal_entries e
    join hits h on h.id = e.id
    cross join q
   where e.deleted_at is null
   order by ts_rank(private.entry_search_vector(e.title, e.content_text), q.tsq) desc,
            e.journal_at desc,
            e.id
   limit least(greatest(coalesce(p_limit, 50), 1), 200);
$$;

revoke all on function private.search_text(text) from public, anon;
revoke all on function private.entry_search_vector(text, text) from public, anon;
revoke all on function private.search_query(text) from public, anon;
grant execute on function private.search_text(text) to authenticated, service_role;
grant execute on function private.entry_search_vector(text, text) to authenticated, service_role;
grant execute on function private.search_query(text) to authenticated, service_role;

revoke all on function public.search_entries(text, integer) from public, anon;
grant execute on function public.search_entries(text, integer) to authenticated, service_role;
