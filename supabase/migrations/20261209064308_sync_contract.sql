-- Incremental sync contract (docs/SYNCHRONIZATION.md).
--
-- Every synced row records WHICH TRANSACTION last wrote it (change_txid, a
-- 64-bit xid8) plus a sequence number for ordering inside that transaction.
-- Clients pull pages ordered by (change_txid, change_seq), but only up to a
-- "horizon": the oldest transaction still running when the sync started
-- (pg_snapshot_xmin). Everything below the horizon has committed, so a page
-- boundary can never skip a row that commits late. A plain updated_at or
-- sequence cursor does skip such rows silently.
--
-- Hard deletes (permanent delete from trash, untagging, removing an emotion)
-- leave a row in sync_tombstones so other devices learn about them.

create sequence private.change_seq as bigint;
grant usage on sequence private.change_seq to authenticated, service_role;

create function private.stamp_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.change_txid := pg_current_xact_id();
  new.change_seq := nextval('private.change_seq');
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Change columns on every synced table
-- ---------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array[
    'profiles', 'user_preferences', 'journal_entries', 'tags',
    'entry_tags', 'entry_emotions', 'attachments'
  ] loop
    execute format(
      'alter table public.%I
         add column change_txid xid8 not null default pg_current_xact_id(),
         add column change_seq bigint not null default nextval(''private.change_seq'')', t);
    execute format(
      'create trigger stamp_change before insert or update on public.%I
         for each row execute function private.stamp_change()', t);
  end loop;
end;
$$;

-- Pull order per user. profiles/user_preferences are one row per user, so
-- their primary keys already make the scan trivial.
create index journal_entries_sync_idx on public.journal_entries (user_id, change_txid, change_seq);
create index tags_sync_idx on public.tags (user_id, change_txid, change_seq);
create index entry_tags_sync_idx on public.entry_tags (user_id, change_txid, change_seq);
create index entry_emotions_sync_idx on public.entry_emotions (user_id, change_txid, change_seq);
create index attachments_sync_idx on public.attachments (user_id, change_txid, change_seq);

-- ---------------------------------------------------------------------------
-- Tombstones for hard deletes
-- ---------------------------------------------------------------------------

create table public.sync_tombstones (
  id bigint generated always as identity primary key,
  -- No FK to auth.users: rows are written while an account deletion cascades.
  -- The account-deletion function removes them explicitly (docs/SECURITY.md).
  user_id uuid not null,
  table_name text not null check (
    table_name in ('journal_entries', 'tags', 'entry_tags', 'entry_emotions', 'attachments')
  ),
  -- Primary key of the deleted row, e.g. {"id": "…"} or {"entry_id": "…", "tag_id": "…"}.
  row_key jsonb not null,
  change_txid xid8 not null default pg_current_xact_id(),
  change_seq bigint not null default nextval('private.change_seq'),
  created_at timestamptz not null default now()
);
create index sync_tombstones_sync_idx on public.sync_tombstones (user_id, change_txid, change_seq);

alter table public.sync_tombstones enable row level security;
create policy "own tombstones: select" on public.sync_tombstones for select to authenticated
  using ((select auth.uid()) = user_id);
grant select on public.sync_tombstones to authenticated;
grant all on public.sync_tombstones to service_role;

-- SECURITY DEFINER: clients have no INSERT grant on tombstones. The function
-- only records the key of a row the caller was just allowed to delete.
create function private.record_tombstone()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- Generic over several tables: read fields through jsonb, because
  -- `old.entry_id` fails to plan on tables without that column.
  rec jsonb := to_jsonb(old);
  key jsonb;
begin
  -- The whole account is being deleted (auth.users cascade): nothing to sync.
  if not exists (select 1 from auth.users where id = old.user_id) then
    return old;
  end if;

  key := case tg_table_name
    when 'entry_tags' then jsonb_build_object('entry_id', rec -> 'entry_id', 'tag_id', rec -> 'tag_id')
    when 'entry_emotions' then jsonb_build_object('entry_id', rec -> 'entry_id', 'emotion_id', rec -> 'emotion_id')
    else jsonb_build_object('id', rec -> 'id')
  end;

  insert into public.sync_tombstones (user_id, table_name, row_key)
  values (old.user_id, tg_table_name, key);
  return old;
end;
$$;
revoke all on function private.record_tombstone() from public, anon, authenticated;

do $$
declare
  t text;
begin
  foreach t in array array['journal_entries', 'tags', 'entry_tags', 'entry_emotions', 'attachments'] loop
    execute format(
      'create trigger record_tombstone after delete on public.%I
         for each row execute function private.record_tombstone()', t);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Pull API
-- ---------------------------------------------------------------------------

-- Start of every sync: one horizon shared by all tables in that sync.
create function public.sync_horizon()
returns text
language sql
stable
security invoker
set search_path = ''
as $$
  select pg_snapshot_xmin(pg_current_snapshot())::text;
$$;

-- One page of rows from `p_table` changed after the cursor and below the
-- horizon. SECURITY INVOKER: RLS limits rows to the caller's own.
create function public.sync_pull(
  p_table text,
  p_after_txid text,
  p_after_seq bigint,
  p_horizon text,
  p_limit integer default 500
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  page jsonb;
  n integer;
  last jsonb;
begin
  if p_table not in (
    'profiles', 'user_preferences', 'journal_entries', 'tags',
    'entry_tags', 'entry_emotions', 'attachments', 'sync_tombstones'
  ) then
    raise exception 'unknown sync table: %', p_table using errcode = '22023';
  end if;
  if p_limit not between 1 and 1000 then
    raise exception 'p_limit must be 1..1000' using errcode = '22023';
  end if;

  -- %I quotes the whitelisted identifier; values are bound with USING.
  execute format(
    'select coalesce(jsonb_agg(to_jsonb(r) order by r.change_txid, r.change_seq), ''[]''::jsonb)
       from (select * from public.%I
              where (change_txid, change_seq) > ($1::xid8, $2)
                and change_txid < $3::xid8
              order by change_txid, change_seq
              limit $4) r', p_table)
    into page
    using p_after_txid, p_after_seq, p_horizon, p_limit + 1;

  n := jsonb_array_length(page);
  if n > p_limit then
    page := page - p_limit; -- drop the probe row
  end if;
  last := page -> (jsonb_array_length(page) - 1);

  return jsonb_build_object(
    'rows', page,
    'has_more', n > p_limit,
    'next_txid', coalesce(last ->> 'change_txid', p_after_txid),
    'next_seq', coalesce((last ->> 'change_seq')::bigint, p_after_seq)
  );
end;
$$;

revoke all on function public.sync_horizon() from public, anon;
revoke all on function public.sync_pull(text, text, bigint, text, integer) from public, anon;
grant execute on function public.sync_horizon() to authenticated, service_role;
grant execute on function public.sync_pull(text, text, bigint, text, integer) to authenticated, service_role;
