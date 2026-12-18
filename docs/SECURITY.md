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
- **Web session.** `@supabase/ssr` keeps the session in cookies; `src/proxy.ts`
  checks it on every request (`getClaims()`) and sends signed-out visitors to
  /sign-in. Email links use PKCE through `/auth/callback`, whose `next`
  parameter only accepts `/reset-password` (no open redirect).
- **Web CSP.** A per-request nonce for scripts (`'strict-dynamic'`) and, in
  production, for styles; `'wasm-unsafe-eval'` lets SQLite's WebAssembly
  compile without allowing JavaScript eval. `connect-src` and `img-src` allow
  only this app and the Supabase origin. `frame-ancestors`, `object-src` and
  `base-uri` are `'none'`. Headers add `Referrer-Policy: no-referrer` and
  `nosniff`. Development adds `'unsafe-eval'` and inline styles for Next's dev
  tools only (`src/security/csp.ts`).
- **Web local cache.** The browser keeps an **unencrypted** SQLite copy of the
  account in OPFS (origin-private, one file per account). This is why the web
  client is meant for the owner's own computers only. Explicit sign-out
  deletes it before ending the session; an expired session keeps it, as on
  mobile.
- **Keys.** Only the Supabase URL and the publishable key ship in the app
  (`EXPO_PUBLIC_*`). The service-role key, the DB password and any future AI
  provider key never go into `mobile/`, `web/`, or any `EXPO_PUBLIC_*` or
  `NEXT_PUBLIC_*` variable. They belong in Edge Function secrets.
- **No logging of content.** `no-console` is an ESLint error in all
  packages. Journal text, credentials and file contents must never reach logs.
- **Auth.** Email confirmation is required, passwords are at least 8
  characters, a recent login is required for password change, and refresh
  tokens rotate. Signup and recovery resends use the app callback. The app
  blocks duplicate resend taps and waits 60 seconds per email address and
  flow after a successful request or a rate-limited resend. The timer lives
  in memory. Supabase enforces the server-side limits.

## Verified by

`supabase/tests/database/rls.test.sql` covers two independent accounts plus
anon: cross-account reads, updates and deletes, forged link rows, ownership
handover, storage folder isolation, and server-controlled columns.

## Privacy features (M7)

- **App lock** (`services/app-lock.tsx`). Optional and per device (kept in
  SecureStore, not in the synced `user_preferences.app_lock_enabled` column,
  which stays unused), because whether it can work depends on each device's
  own screen lock. It asks for biometrics with the device PIN as fallback on
  cold start and after 30 seconds in the background, and covers the screen
  while the app is not in the foreground, so the iOS app switcher shows no
  content. Turning it on or off requires unlocking once. It is a UI gate
  only: the SQLite file and attachment copies are not encrypted, and anyone
  with file-system access to the device (root, backup extraction) can read
  them. Limitations: Android may capture the recents thumbnail before the
  cover renders (FLAG_SECURE would prevent this but also blocks all
  screenshots); Face ID needs `NSFaceIDUsageDescription`, which Expo Go
  provides; for custom builds the `expo-local-authentication` config plugin
  in `app.json` sets it. Any error from the authentication call other than
  a missing native module keeps the app locked.
- **Journal lock on web** (`web/src/lock/`). Optional and per browser and
  account (localStorage), like mobile's: on page load and after 30 seconds
  with the tab hidden (`shouldLockOnResume`, shared in `@journal/core`), an
  opaque cover hides the app, which is `inert` and `aria-hidden` behind it;
  a hidden tab is covered too. It opens with the user's own passcode (4+
  characters; stored only as a salted PBKDF2-HMAC-SHA512 hash, 210,000
  iterations), or with fingerprint/face through WebAuthn on the computer's
  own authenticator (Windows Hello, Touch ID; `userVerification:
'required'`, and the UV flag is checked). After 5 wrong passcodes every
  attempt is refused for 30 seconds, doubling up to 15 minutes. A forgotten
  passcode is reset with the account password, checked by Supabase.
  Turning the lock off needs the passcode. It is a UI gate only, weaker
  than mobile's: anyone at the computer can open devtools and read the OPFS
  copy, remove the lock record, or skip the assertion check, whose
  signature is not verified for that reason. It keeps out someone glancing
  at an unattended screen, not someone with time at the keyboard. Deleting
  the account forgets the lock.
- **Encrypted SQLite: evaluated, not adopted yet.** SQLCipher through the
  expo-sqlite `useSQLCipher` config plugin works only in a development or
  production build, not in Expo Go, which is how this app is tested today. It
  needs a random key per account kept in SecureStore (Keychain/Keystore) and
  a migration that re-encrypts existing databases. Do it together with the
  first EAS build.
- **Export** (`app/export.tsx`). Writes `journal.json` (format
  `journal-export`, version 1: ids, titles, rich text, dates, moods,
  emotions, tags, attachment metadata), `journal.md` and copies of
  attachments stored on this device into a folder the user picks. The screen
  warns that the files are not encrypted. Import is not implemented, so the
  app never calls an export a backup. The web client builds the same files
  into one zip in memory and hands it to the browser's download
  (`web/src/screens/export-screen.tsx`); nothing is uploaded. That zip is
  always encrypted with a password the user types twice (AES-256, WinZip
  AE-2; never the legacy ZipCrypto, which a known-plaintext attack breaks).
  Entry names stay readable, as in any zip, but reveal only attachment ids.
  A forgotten password cannot be recovered.
- **Account deletion** (`deleteAccountOnServer` in
  `packages/data/src/auth/account-deletion.ts`, shared by both apps; migration
  `20261216140629_delete_account`). The user re-enters their password; the
  app deletes every object in the user's storage folder through the Storage
  API (SQL cannot delete `storage.objects`), then calls
  `public.delete_account()`. That SECURITY DEFINER function acts only on
  `auth.uid()`, refuses while any stored file remains, deletes the auth
  user (cascading to every table and to sessions and refresh tokens) and the
  user's tombstones. This replaces the planned Edge Function: no service-role
  key is needed anywhere. Access tokens already issued stay valid until they
  expire (at most an hour) but the rows they could reach are gone; other
  devices cannot refresh and keep their local cache until signed out (see
  "Leftover local caches"). Only after the server deleted the account does
  the deleting device wipe its own copy (mobile: database, files, app lock;
  web: OPFS database and files), then end the session.

## Known gaps / later milestones

- **Web on shared computers.** The OPFS copy is readable by anyone using the
  same browser profile. Do not sign in on a computer you do not control.
  The service worker's page cache holds only server HTML, which carries no
  journal data or session; sign-out and account deletion drop it anyway.
- **Private registration (production).** Set `enable_signup = false` under
  `auth` on the hosted project after creating your account. Create further
  accounts from the dashboard (Authentication → Users → Add user).
- **AI (future).** Any external AI provider would receive journal text. It
  requires an explicit in-app consent step and a server-side key.
