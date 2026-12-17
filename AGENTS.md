# Agent guide

Read `docs/ARCHITECTURE.md` first. `mobile/AGENTS.md` has Expo-specific rules
(use `expo install`, routes live in `mobile/src/app/`, check versioned docs).
`web/AGENTS.md` points at the Next.js docs bundled with the installed version.

## Non-negotiables

- **Never log journal content**, credentials or file contents. `no-console`
  is an error everywhere.
- **No secrets in `mobile/` or `web/`**, or in any `EXPO_PUBLIC_*` /
  `NEXT_PUBLIC_*` variable. That
  includes the service-role key, the DB password and AI provider keys.
- **Every new table** gets RLS, `TO authenticated` policies with an ownership
  predicate, explicit GRANTs (no auto-exposure), and pgTAP tests with two
  accounts in `supabase/tests/database/`.
- **Child/join tables** carry `user_id` and use composite FKs to `(id, user_id)`.
- **Schema changes** go only through `supabase migration new`. Never touch the
  hosted DB by hand. `db push --remote` needs explicit owner approval.
- **No hardcoded UI strings.** Add keys to `packages/i18n/src/locales/en.ts`
  and `es.ts`; the types enforce parity.
- **No hex colors in components.** Use token-backed classes or
  `useTheme().colors`.
- **No AI SDKs, keys or external processing** of journal content (spec §26).

## Must stay in sync

- `normalizeTagName()` (TS) ↔ `private.normalize_tag_name()` (SQL)
- `EMOTION_KEYS` (TS) ↔ `public.emotions` rows (migration)
- `localDateOf()` (TS) ↔ the `entry_date` trigger (SQL)

## Before calling work done

```powershell
pnpm typecheck; pnpm lint; pnpm test; pnpm db:test
```

These cover `web/` too. For changes to web sync, auth or the editor, also
run `pnpm e2e` (local stack running; it creates and deletes its own account).

Report failures honestly. Never skip or weaken a test to get green.
