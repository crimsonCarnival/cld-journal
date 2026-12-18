# Testing

| Layer                             | Tool                         | Location                      | Status       |
| --------------------------------- | ---------------------------- | ----------------------------- | ------------ |
| Unit (shared logic)               | Vitest                       | `packages/*/src/**/*.test.ts` | Active       |
| Database / RLS / storage policies | pgTAP (`supabase test db`)   | `supabase/tests/database/`    | Active       |
| Mobile storage + sync engine      | Vitest + `node:sqlite`       | `mobile/src/**/*.test.ts`     | Active       |
| Mobile components                 | React Native Testing Library | `mobile/`                     | Milestone 3+ |
| Mobile E2E                        | Maestro                      | `mobile/.maestro/`            | Milestone 8  |
| Web unit and components           | Vitest + Testing Library     | `web/src/**/*.test.ts(x)`     | Active       |
| Web E2E (local stack, CI `e2e`)   | Playwright                   | `web/e2e/`                    | Active       |

## Current coverage

- `core`: timezone/local-date derivation (DST, half-hour and +14 offsets),
  date validation, tag cleaning and normalization.
- `design-tokens`: WCAG contrast of every text/background pair in both themes.
- `i18n`: language resolution, every mood/emotion key labelled in both
  languages, pluralization.
- `core` sync rules: 64-bit change ordering, pull paging and cursor
  threading, tombstone ordering, push error classification, backoff.
- `mobile`: chunked session storage (crash in mid-write keeps the old
  session), SQLite migrations, preferences repository, outbox ordering and
  rebasing on ack, pull application (queued local edits are not overwritten,
  stale tombstones ignored), and the push engine against a fake server
  (idempotent insert retry, already-applied update after a crash, conflict
  keeps both versions).
- `supabase`: two-account RLS, composite-FK isolation, storage folder
  isolation, anon lockout, server-controlled columns, and the sync contract
  (change stamping, horizon excludes in-flight transactions, paging, table
  whitelist, tombstones, no client-written tombstones).

The mobile tests run real SQL through `node:sqlite` behind the same `SqlDb`
interface the app implements with expo-sqlite (`mobile/src/storage/sql.ts`).
They do not cover expo-sqlite itself or the Supabase API adapter
(`supabase-sync-api.ts`); those need a device or the M6 harness.

TypeScript also enforces that `es` has exactly the same keys as `en` (the
`Resource` type), and that every `t('…')` key exists (`mobile/src/i18n/i18next.d.ts`).

## Rules

- Synthetic fixtures only. Never use real journal text in tests.
- Database tests run inside a transaction and roll back.
