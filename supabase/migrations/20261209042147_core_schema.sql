-- Core journal schema: profiles, preferences, entries, tags, emotions,
-- attachments metadata, revision history table.
--
-- Security model (docs/SECURITY.md):
--   * RLS on every table; every policy = `TO authenticated` + ownership predicate.
--   * `anon` gets no grants at all. Nothing in this app is public.
--   * Cross-account links are impossible at the constraint level: join tables
--     carry user_id and use composite FKs to (id, user_id) on both parents.
--   * Server-controlled columns (revision, created_at, updated_at, entry_date,
--     normalized_name) are overwritten by triggers; client values are ignored.
--   * Privileged helpers live in the unexposed `private` schema.

create schema if not exists private;
-- Not listed in config api.schemas, so PostgREST never exposes it. USAGE is
-- still needed because trigger functions call private.* helpers by name while
-- running as the requesting role.
revoke all on schema private from public, anon;
grant usage on schema private to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Duplicate-detection key for tag names. MUST stay in sync with
-- normalizeTagName() in packages/core/src/tags.ts (see docs/DATABASE.md).
-- Current rule: NFC, trim, collapse whitespace, lowercase. Accents preserved.
create function private.normalize_tag_name(name text)
returns text
language sql
immutable
strict
set search_path = ''
as $$
  select lower(regexp_replace(btrim(normalize(name, NFC)), '\s+', ' ', 'g'));
$$;

-- Accepts IANA names ("America/Bogota", "Etc/GMT+5", "UTC") and rejects POSIX
-- offset strings like "UTC+5", whose sign is inverted and would silently
-- shift entries by 10 hours.
create function private.is_valid_timezone(tz text)
returns boolean
language plpgsql
stable
set search_path = ''
as $$
begin
  if tz !~ '^[A-Za-z_]+(/[A-Za-z0-9_+\-]+)*$' then
    return false;
  end if;
  perform now() at time zone tz;
  return true;
exception when others then
  return false;
end;
$$;

-- ---------------------------------------------------------------------------
-- Profiles and preferences (1:1 with auth.users, created on signup)
-- ---------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (char_length(display_name) <= 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.user_preferences (
  user_id uuid primary key references auth.users (id) on delete cascade,
  language text not null default 'system' check (language in ('system', 'en', 'es')),
  theme text not null default 'system' check (theme in ('system', 'light', 'dark')),
  editor_font_size text not null default 'medium'
    check (editor_font_size in ('small', 'medium', 'large')),
  app_lock_enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger profiles_updated_at before update on public.profiles
  for each row execute function private.set_updated_at();
create trigger user_preferences_updated_at before update on public.user_preferences
  for each row execute function private.set_updated_at();

-- SECURITY DEFINER is required: the inserting role (supabase_auth_admin) has
-- no rights on public tables. It touches only the new user's own rows.
create function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id) values (new.id);
  insert into public.user_preferences (user_id) values (new.id);
  return new;
end;
$$;
revoke all on function private.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

-- ---------------------------------------------------------------------------
-- Journal entries
-- ---------------------------------------------------------------------------

create table public.journal_entries (
  -- Client-generated UUID so offline creates are idempotent on retry.
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text check (char_length(title) <= 200),
  -- Tiptap/ProseMirror JSON. Size cap (~2 MB serialized) guards against abuse;
  -- images are attachments, never inlined as base64.
  content_json jsonb not null default '{"type":"doc","content":[{"type":"paragraph"}]}'
    check (jsonb_typeof(content_json) = 'object' and content_json ->> 'type' = 'doc')
    check (octet_length(content_json::text) <= 2000000),
  -- Plain text derived from content_json by the client; used for search/previews.
  content_text text not null default '' check (octet_length(content_text) <= 1000000),
  content_schema_version smallint not null default 1 check (content_schema_version >= 1),
  -- The instant the entry is about (UTC) + the zone it was written in.
  journal_at timestamptz not null default now(),
  entry_timezone text not null default 'UTC',
  -- Local calendar date of journal_at in entry_timezone. Trigger-computed.
  entry_date date not null,
  mood smallint check (mood between 1 and 5),
  is_favorite boolean not null default false,
  -- Optimistic-concurrency counter. Server-controlled: +1 on every update.
  revision bigint not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Soft delete (trash). Rows stay as tombstones so deletes sync to all devices.
  deleted_at timestamptz,
  -- Target for composite FKs from child tables (prevents cross-account links).
  unique (id, user_id)
);

create function private.journal_entries_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not private.is_valid_timezone(new.entry_timezone) then
    raise exception 'invalid entry_timezone: %', new.entry_timezone
      using errcode = 'check_violation';
  end if;

  new.entry_date := (new.journal_at at time zone new.entry_timezone)::date;

  if tg_op = 'INSERT' then
    new.revision := 1;
    new.created_at := now();
    new.updated_at := now();
  else
    if new.user_id is distinct from old.user_id or new.id is distinct from old.id then
      raise exception 'id and user_id are immutable' using errcode = 'check_violation';
    end if;
    new.created_at := old.created_at;
    new.revision := old.revision + 1;
    new.updated_at := now();
  end if;
  return new;
end;
$$;

create trigger journal_entries_before_write
  before insert or update on public.journal_entries
  for each row execute function private.journal_entries_before_write();

-- Timeline (newest first), calendar month ranges, and trash.
create index journal_entries_timeline_idx
  on public.journal_entries (user_id, journal_at desc) where deleted_at is null;
create index journal_entries_date_idx
  on public.journal_entries (user_id, entry_date) where deleted_at is null;
create index journal_entries_trash_idx
  on public.journal_entries (user_id, deleted_at) where deleted_at is not null;

-- ---------------------------------------------------------------------------
-- Tags
-- ---------------------------------------------------------------------------

create table public.tags (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 50),
  normalized_name text not null,
  color text check (color ~ '^#[0-9A-Fa-f]{6}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, user_id)
);

-- One live tag per normalized name per user; deleted tags free the name.
create unique index tags_user_normalized_name_key
  on public.tags (user_id, normalized_name) where deleted_at is null;

create function private.tags_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.normalized_name := private.normalize_tag_name(new.name);
  if tg_op = 'INSERT' then
    new.created_at := now();
    new.updated_at := now();
  else
    if new.user_id is distinct from old.user_id or new.id is distinct from old.id then
      raise exception 'id and user_id are immutable' using errcode = 'check_violation';
    end if;
    new.created_at := old.created_at;
    new.updated_at := now();
  end if;
  return new;
end;
$$;

create trigger tags_before_write before insert or update on public.tags
  for each row execute function private.tags_before_write();

create table public.entry_tags (
  entry_id uuid not null,
  tag_id uuid not null,
  user_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  primary key (entry_id, tag_id),
  -- Both parents must belong to the same user as this row.
  foreign key (entry_id, user_id) references public.journal_entries (id, user_id) on delete cascade,
  foreign key (tag_id, user_id) references public.tags (id, user_id) on delete cascade
);
create index entry_tags_tag_idx on public.entry_tags (tag_id);
create index entry_tags_user_idx on public.entry_tags (user_id);

-- ---------------------------------------------------------------------------
-- Emotions (reference data, language-independent keys; labels live in i18n)
-- ---------------------------------------------------------------------------

create table public.emotions (
  id smallint primary key,
  stable_key text not null unique check (stable_key ~ '^[a-z_]+$')
);

-- Keys mirror EMOTION_KEYS in packages/core/src/mood.ts. Append-only: never
-- renumber or rename, exports and synced rows reference these ids.
insert into public.emotions (id, stable_key) values
  (1, 'happy'), (2, 'calm'), (3, 'grateful'), (4, 'excited'), (5, 'hopeful'),
  (6, 'sad'), (7, 'anxious'), (8, 'angry'), (9, 'frustrated'), (10, 'lonely'),
  (11, 'tired'), (12, 'confused'), (13, 'reflective');

create table public.entry_emotions (
  entry_id uuid not null,
  emotion_id smallint not null references public.emotions (id),
  user_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  primary key (entry_id, emotion_id),
  foreign key (entry_id, user_id) references public.journal_entries (id, user_id) on delete cascade
);
create index entry_emotions_emotion_idx on public.entry_emotions (emotion_id);
create index entry_emotions_user_idx on public.entry_emotions (user_id);

-- ---------------------------------------------------------------------------
-- Attachments (metadata only; bytes live in the private `attachments` bucket)
-- ---------------------------------------------------------------------------

create table public.attachments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  entry_id uuid not null,
  -- "<user_id>/<attachment_id>/<filename>"; the first segment is what storage RLS checks.
  storage_path text not null unique,
  original_filename text not null check (char_length(original_filename) between 1 and 255),
  mime_type text not null check (mime_type ~ '^[a-z]+/[a-z0-9.+\-]+$'),
  size_bytes bigint not null check (size_bytes > 0),
  width integer check (width > 0),
  height integer check (height > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (storage_path like user_id::text || '/%'),
  foreign key (entry_id, user_id) references public.journal_entries (id, user_id) on delete cascade
);
create index attachments_entry_idx on public.attachments (entry_id);
create index attachments_user_idx on public.attachments (user_id);

create trigger attachments_updated_at before update on public.attachments
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
-- Entry revisions (history / conflict preservation)
-- Table and access rules only. When snapshots are written (and how often —
-- autosave must not create one per keystroke batch) is decided with the sync
-- engine in milestone 6.
-- ---------------------------------------------------------------------------

create table public.entry_revisions (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null,
  user_id uuid not null default auth.uid(),
  revision bigint not null,
  content_snapshot jsonb not null,
  created_at timestamptz not null default now(),
  unique (entry_id, revision),
  foreign key (entry_id, user_id) references public.journal_entries (id, user_id) on delete cascade
);
create index entry_revisions_user_idx on public.entry_revisions (user_id);

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.user_preferences enable row level security;
alter table public.journal_entries enable row level security;
alter table public.tags enable row level security;
alter table public.entry_tags enable row level security;
alter table public.emotions enable row level security;
alter table public.entry_emotions enable row level security;
alter table public.attachments enable row level security;
alter table public.entry_revisions enable row level security;

-- profiles / preferences: rows are created by the signup trigger and removed by
-- the auth.users cascade, so clients may only read and update their own.
create policy "own profile: select" on public.profiles for select to authenticated
  using ((select auth.uid()) = id);
create policy "own profile: update" on public.profiles for update to authenticated
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

create policy "own preferences: select" on public.user_preferences for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "own preferences: update" on public.user_preferences for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Full CRUD on own rows. Hard DELETE of entries = "delete permanently" from trash.
create policy "own entries: select" on public.journal_entries for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "own entries: insert" on public.journal_entries for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "own entries: update" on public.journal_entries for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own entries: delete" on public.journal_entries for delete to authenticated
  using ((select auth.uid()) = user_id);

create policy "own tags: select" on public.tags for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "own tags: insert" on public.tags for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "own tags: update" on public.tags for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own tags: delete" on public.tags for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Join rows are immutable: add or remove, never update.
create policy "own entry_tags: select" on public.entry_tags for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "own entry_tags: insert" on public.entry_tags for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "own entry_tags: delete" on public.entry_tags for delete to authenticated
  using ((select auth.uid()) = user_id);

create policy "emotions: readable by signed-in users" on public.emotions for select to authenticated
  using (true);

create policy "own entry_emotions: select" on public.entry_emotions for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "own entry_emotions: insert" on public.entry_emotions for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "own entry_emotions: delete" on public.entry_emotions for delete to authenticated
  using ((select auth.uid()) = user_id);

create policy "own attachments: select" on public.attachments for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "own attachments: insert" on public.attachments for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "own attachments: update" on public.attachments for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own attachments: delete" on public.attachments for delete to authenticated
  using ((select auth.uid()) = user_id);

-- History is append-only from the client's point of view.
create policy "own revisions: select" on public.entry_revisions for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "own revisions: insert" on public.entry_revisions for insert to authenticated
  with check ((select auth.uid()) = user_id);

-- ---------------------------------------------------------------------------
-- Grants (explicit: auto_expose_new_tables = false; anon gets nothing)
-- ---------------------------------------------------------------------------

revoke all on all tables in schema public from anon;

grant select, update on public.profiles, public.user_preferences to authenticated;
grant select, insert, update, delete
  on public.journal_entries, public.tags, public.attachments to authenticated;
grant select, insert, delete
  on public.entry_tags, public.entry_emotions to authenticated;
grant select on public.emotions to authenticated;
grant select, insert on public.entry_revisions to authenticated;

-- service_role: used only server-side (Edge Functions, e.g. account deletion).
grant all on all tables in schema public to service_role;
