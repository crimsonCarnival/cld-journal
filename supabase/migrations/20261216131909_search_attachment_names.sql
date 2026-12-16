-- Server search also matches attachment file names (M5), like offline search
-- on the phone. Only the function body changes: a third source of hits.
-- Removed attachments (deleted_at set) do not match.

create or replace function public.search_entries(p_query text, p_limit integer default 50)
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
    union
    select a.entry_id
      from public.attachments a, q
     where a.deleted_at is null
       and to_tsvector('simple'::regconfig, private.search_text(a.original_filename)) @@ q.tsq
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

-- create or replace keeps existing grants; restated so the intent is explicit.
revoke all on function public.search_entries(text, integer) from public, anon;
grant execute on function public.search_entries(text, integer) to authenticated, service_role;
