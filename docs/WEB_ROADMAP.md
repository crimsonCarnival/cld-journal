# Web client roadmap

Design: [ADR 0003](adr/0003-web-client.md) and the
[web client spec](superpowers/specs/2026-12-16-web-client-design.md).

| Phase | Scope                                                                                                                                                          | Status                 |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| W0    | `packages/data`: storage and sync moved out of `mobile/` (move-only)                                                                                           | Done                   |
| W1    | Next.js app, tokens/fonts/i18n, CSP, auth + email callback, SQLite in OPFS + tab lock, sync, home, journal list, editor (create/edit/trash/favorite), settings | Done, local stack only |
| W2    | Calendar, search, tags, filters, trash screen, mood/emotions, mood history, sync issues                                                                        | Next                   |
| W3    | Attachments and photo viewer, export, delete account                                                                                                           |                        |
| W4    | Deployment (Vercel), hosted redirect URLs, service worker for offline reload, Playwright in CI                                                                 |                        |

## Reused without backend changes

- **Same Supabase project**: accounts, tables, RLS, sync RPCs and the private
  `attachments` bucket.
- **`@journal/core`, `@journal/data`, `@journal/i18n`,
  `@journal/design-tokens`**, consumed as source with `transpilePackages`.
- **The offline cache** is the same SQLite schema, outbox and cursor protocol
  as mobile (SYNCHRONIZATION.md), running in a browser worker
  (`@sqlite.org/sqlite-wasm`, OPFS).
- **Rich text**: Tiptap with the same allowlist and JSON (ADR 0001, 0002).
