# Architecture

## Repository

```text
mobile/                 Expo SDK 58 app (Expo Router, routes in src/app/)
packages/core           Domain types, Zod validation, dates/timezones, tag rules,
                        mood/emotion keys, sync contract, DB types
packages/data           Storage repositories, sync engine + syncer, auth helpers,
                        shared by mobile and web over the SqlDb interface
packages/design-tokens  Colors (light/dark), spacing, radii, typography
packages/i18n           English/Spanish resources + i18next factory
supabase/               config.jsonc, migrations, pgTAP tests, seed.sql
web/                    Next.js client (App Router), see "Web layers" below
docs/                   This documentation; ADRs in docs/adr/
```

pnpm workspaces + Turborepo. Shared packages are **source-only TypeScript**:
`main` points at `src/index.ts`, Metro and Vitest compile them directly, and
there is no build step or `dist/` to keep in sync. The Next.js client
consumes them the same way (`transpilePackages`).

### Deviation from spec §3 (agreed)

The spec listed five shared packages. Three exist:

- `validation` lives inside `core`. Schemas and the domain types they
  validate change together, so splitting them now would only add package
  overhead.
- `database` (generated Supabase types) will live in `core` as
  `database.types.ts` (`pnpm db:types`).

Split them out when a real second consumer needs them separately.

## Mobile layers

```text
src/app/          Routes (screens). Presentation only: no queries.
src/components/   Shared UI.
src/theme/        ThemeProvider: tokens → CSS variables (NativeWind) + navigation theme.
src/i18n/         i18next instance bound to the preference store.
src/stores/       Zustand stores (UI/preferences state).
src/storage/      expo-sqlite SqlDb (schema, repositories and outbox are in @journal/data).
src/services/     Supabase client + session storage, auth, DataProvider.
```

Screens never query SQLite or Supabase tables directly: they call
repositories (from M3, through TanStack Query hooks). Repositories write to
SQLite and enqueue an outbox op in the same transaction. The sync engine
(`@journal/data`, `sync/sync-engine.ts`) is the only code that reads or writes Supabase
tables. Auth screens call `supabase.auth` directly.

`DataProvider` opens `journal-<userId>.db` when a session appears and closes
it when the session ends. Platform-agnostic sync rules (cursor ordering, pull
paging, push error classification, outbox coalescing, backoff) live in
`@journal/core`, and the code that applies them in `@journal/data`.

## Web layers

```text
src/app/          Next.js routes: auth screens, /auth/callback, and one catch-all
                  client page for the signed-in app ((app)/[[...path]]).
src/app-shell/    Route parsing and pushState links: screen changes need no server.
src/screens/      Signed-in screens (presentation; data through repositories).
src/components/   Shared UI (glass chrome, entry rows, editor, dialogs).
src/editor/       Tiptap extensions = the core allowlist, toolbar, bubble menu.
src/data/         DataProvider (tab lock, open DB, syncer + triggers + retry).
src/storage/      sqlite-wasm in a worker (OPFS SAH pool) behind SqlDb, tab lock.
src/security/     CSP builder and nonce; src/proxy.ts sets headers and guards routes.
```

Same rules as mobile: screens never touch Supabase tables; repositories
write SQLite and the outbox in one transaction; only the sync engine talks
to the server. See [ADR 0003](adr/0003-web-client.md).

## Theming

`@journal/design-tokens` holds the hex values. `ThemeProvider` turns the
active scheme's tokens into CSS variables (`--color-background`, …) with
NativeWind's `vars()` on the root view. `tailwind.config.js` maps
`bg-background`, `text-muted`, and so on to `var(--color-*)`. Switching
theme changes one style object instead of re-rendering per-component colors,
and the user's light/dark choice works independently of the OS. Props that
can't take a className (icon colors, navigation options) read raw values
from `useTheme()`.

## Decisions

- [ADR 0001 — Rich text editor](adr/0001-rich-text-editor.md)
- [ADR 0002 — Photos inside the entry text](adr/0002-inline-photos.md) (proposed)
- [ADR 0003 — Web client](adr/0003-web-client.md)
- Sync design: [SYNCHRONIZATION.md](SYNCHRONIZATION.md)
