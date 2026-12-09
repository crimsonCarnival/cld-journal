# Web client roadmap

Not started. `web/` is reserved for a Next.js App Router client.

## Reuse without backend changes

- **Same Supabase project**: accounts, tables, RLS and the private
  `attachments` bucket. Nothing in the schema is mobile-specific.
- **`@journal/core`**: types, Zod schemas, date/timezone and tag rules, and
  later the sync contract. Consume it with `transpilePackages`.
- **`@journal/i18n`**: the same resources and `createI18n()` (bind with
  react-i18next).
- **`@journal/design-tokens`**: generate CSS variables `--color-*` from the
  same values, so Tailwind classes match mobile (`bg-surface`, `text-muted`).
- **Rich text**: Tiptap with the same extension set and JSON schema version
  (ADR 0001). No format adapter.

## Web-specific

Supabase auth via `@supabase/ssr` cookies, an offline cache in IndexedDB
(Dexie) that follows the same outbox and cursor protocol as mobile
(SYNCHRONIZATION.md), a desktop layout (sidebar, entry list, wide editor),
Playwright E2E tests, and deployment on Vercel.
