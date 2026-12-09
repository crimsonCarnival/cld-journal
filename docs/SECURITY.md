# Security and privacy

## Threat model in one paragraph

This is **standard cloud security, not end-to-end encryption**. Journal content
is stored in plaintext in Supabase Postgres and Storage, encrypted at rest by
the provider. Anyone with administrative access to the Supabase project
(you, Supabase operators, anyone holding the `service_role` key) can read
it. What the app guarantees is account isolation: one signed-in user can never
read or change another user's data, enforced in the database.

## Controls

- **RLS on every table.** Every policy is `TO authenticated` plus an ownership
  predicate `(select auth.uid()) = user_id`. UPDATE policies have both `USING`
  and `WITH CHECK`.
- **No anon access.** `anon` has no grants on any table. New tables are not
  auto-exposed (`auto_expose_new_tables: false`); every grant is explicit in
  a migration.
- **Constraint-level isolation.** Composite foreign keys make cross-account
  links impossible even if a policy is wrong (see DATABASE.md).
- **Private storage.** The `attachments` bucket is private. Objects live under
  `<user_id>/…`, and storage policies check that first path segment for
  read, upload, update and delete.
- **Privileged code** lives in the unexposed `private` schema. The SECURITY
  DEFINER functions are the signup trigger (writes only the new user's own
  rows) and the tombstone trigger (records the key of a row the caller was
  just allowed to delete). Clients have no INSERT grant on `sync_tombstones`.
- **Sync RPCs** (`sync_horizon`, `sync_pull`) are SECURITY INVOKER, so RLS
  limits them to the caller's rows. `sync_pull` only accepts whitelisted
  table names.
- **Session storage.** Tokens live in the iOS Keychain / Android Keystore via
  expo-secure-store, split into chunks (`services/chunked-storage.ts`).
  Auth email links use PKCE, so a link is useless without the code verifier
  stored on the device that requested it.
- **Local cache.** One SQLite file per account. An explicit sign-out deletes
  it (after warning about unsynced changes); a session that merely expires
  keeps it, so unsynced changes are never destroyed by a token problem.
- **Keys.** Only the Supabase URL and the publishable key ship in the app
  (`EXPO_PUBLIC_*`). The service-role key, the DB password and any future AI
  provider key never go into `mobile/` or any `EXPO_PUBLIC_*` variable. They
  belong in Edge Function secrets.
- **No logging of content.** `no-console` is an ESLint error in all
  packages. Journal text, credentials and file contents must never reach logs.
- **Auth.** Email confirmation is required, passwords are at least 8
  characters, a recent login is required for password change, and refresh
  tokens rotate.

## Verified by

`supabase/tests/database/rls.test.sql` covers two independent accounts plus
anon: cross-account reads, updates and deletes, forged link rows, ownership
handover, storage folder isolation, and server-controlled columns.

## Known gaps / later milestones

- **Account deletion (M7)** needs an Edge Function using the service role. It
  must delete storage objects explicitly, because they don't cascade from
  `auth.users`, and revoke sessions first: deleting a user does not
  invalidate access tokens that are already issued. It must also delete the
  user's `sync_tombstones` rows, which have no foreign key to `auth.users`.
- **Leftover local caches.** A session that expires without an explicit
  sign-out leaves that account's SQLite file on the device (protected by the
  OS app sandbox). SQLCipher in M7 closes this.
- **App lock and encrypted SQLite (M7).** SQLCipher via the expo-sqlite
  `useSQLCipher` plugin requires a development build (not Expo Go). App lock
  is a UI gate, not encryption.
- **Private registration (production).** Set `enable_signup = false` under
  `auth` on the hosted project after creating your account. Create further
  accounts from the dashboard (Authentication → Users → Add user).
- **AI (future).** Any external AI provider would receive journal text. It
  requires an explicit in-app consent step and a server-side key.
