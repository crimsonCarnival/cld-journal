# Database

Supabase Postgres 17. All schema changes are SQL migrations in
`supabase/migrations/`, created with `supabase migration new <name>`. Never
change a hosted schema by hand.

## Tables (public schema)

| Table              | Purpose                                          | Notes                                                 |
| ------------------ | ------------------------------------------------ | ----------------------------------------------------- |
| `profiles`         | 1:1 with `auth.users`                            | Created by the signup trigger                         |
| `user_preferences` | language, theme, editor font size, app lock flag | Created by the signup trigger                         |
| `journal_entries`  | Entries                                          | Client-generated UUID; soft delete; server `revision` |
| `tags`             | Per-user tags                                    | `normalized_name` unique per user among live tags     |
| `entry_tags`       | Entry ↔ tag                                      | Carries `user_id`; composite FKs to both parents      |
| `emotions`         | Reference list (13 stable keys)                  | Labels live in `@journal/i18n`                        |
| `entry_emotions`   | Entry ↔ emotion                                  | Composite FK to entry                                 |
| `attachments`      | File metadata                                    | Bytes live in the private `attachments` bucket        |
| `entry_revisions`  | Content history                                  | Table only; written from milestone 6                  |

## Time model

`journal_at` (timestamptz, UTC) is the instant the entry is about.
`entry_timezone` (IANA) is where it was written. `entry_date` is computed by a
trigger as the local date of `journal_at` in `entry_timezone`. The calendar
groups by `entry_date`, so an entry written at 23:30 in Bogotá stays on that
day when viewed from Madrid. The client mirror is `localDateOf()` in
`@journal/core`.

POSIX zone strings such as `UTC+5` are rejected, because their sign is the
reverse of what people expect.

## Server-controlled columns

Triggers overwrite these, ignoring any client value: `revision` (1 on insert,
+1 per update), `created_at`, `updated_at`, `entry_date`, `normalized_name`.
`id` and `user_id` are immutable after insert.

## Cross-account integrity

Join and child tables (`entry_tags`, `entry_emotions`, `attachments`,
`entry_revisions`) store `user_id` and reference parents through
`(id, user_id)` composite foreign keys. A row linking user A's entry to user
B's tag cannot exist, whatever RLS does. RLS is the second layer.

## Tag normalization

`private.normalize_tag_name()` (SQL) and `normalizeTagName()`
(`packages/core/src/tags.ts`) **must implement the same rule**. The client
uses its copy for offline duplicate detection, and the server's copy is
enforced by a unique index. If they disagree, an offline-created tag fails on
sync. Current SQL rule: NFC, trim, collapse whitespace, lowercase. Accents are
preserved.

## Search

Not built yet (milestone 4). Plan: the Postgres `simple` text search config
plus `unaccent` (wrapped in an immutable function), with a GIN index. It
covers English and Spanish without a language column. The cost is no stemming.

## Commands

```powershell
pnpm db:start     # start local stack (Docker)
pnpm db:reset     # re-apply all migrations + seed.sql
pnpm db:test      # pgTAP tests in supabase/tests
pnpm db:types     # regenerate packages/core/src/database.types.ts
```
