# Architecture

## Repository

```text
mobile/                 Expo SDK 58 app (Expo Router, routes in src/app/)
packages/core           Domain types, Zod validation, dates/timezones, tag rules,
                        mood/emotion keys, (later) sync contract + DB types
packages/design-tokens  Colors (light/dark), spacing, radii, typography
packages/i18n           English/Spanish resources + i18next factory
supabase/               config.jsonc, migrations, pgTAP tests, seed.sql
web/                    Reserved for the future Next.js client (docs only)
docs/                   This documentation; ADRs in docs/adr/
```

pnpm workspaces + Turborepo. Shared packages are **source-only TypeScript**:
`main` points at `src/index.ts`, Metro and Vitest compile them directly, and
there is no build step or `dist/` to keep in sync. The future Next.js client
can consume them the same way (`transpilePackages`).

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
src/storage/      Per-account SQLite: schema, repositories, outbox, applying pulled rows.
src/services/     Supabase client + session storage, auth, DataProvider, sync engine.
```

Screens never query SQLite or Supabase tables directly: they call
repositories (from M3, through TanStack Query hooks). Repositories write to
SQLite and enqueue an outbox op in the same transaction. The sync engine
(`services/sync-engine.ts`) is the only code that reads or writes Supabase
tables. Auth screens call `supabase.auth` directly.

`DataProvider` opens `journal-<userId>.db` when a session appears and closes
it when the session ends. Platform-agnostic sync rules (cursor ordering, pull
paging, push error classification, outbox coalescing, backoff) live in
`@journal/core` so the future web client can reuse them.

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
- Sync design: [SYNCHRONIZATION.md](SYNCHRONIZATION.md)
