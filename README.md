# Journal

A private, calm personal diary. Expo (React Native) app first; a Next.js web
client later, sharing the same Supabase backend and TypeScript packages.

**Status:** milestone 1 (foundation). The app shell, navigation, theming,
English/Spanish UI and the secured database schema exist. Entries are not
saved yet (milestones 2–3).

## Quick start

Needs Node ≥ 22.18, pnpm 10 and Docker Desktop.

```powershell
pnpm install
```

```powershell
pnpm db:start
```

```powershell
Copy-Item .env.example mobile\.env.local
```

Fill in the values printed by `pnpm db:start`, then:

```powershell
pnpm dev
```

## Checks

```powershell
pnpm typecheck
```

```powershell
pnpm lint
```

```powershell
pnpm test
```

```powershell
pnpm db:test
```

## Layout

| Path                     | What                                                                           |
| ------------------------ | ------------------------------------------------------------------------------ |
| `mobile/`                | Expo SDK 58 app                                                                |
| `packages/core`          | Domain types, validation, date/tag rules, DB types                             |
| `packages/design-tokens` | Colors, spacing, typography                                                    |
| `packages/i18n`          | English/Spanish strings                                                        |
| `supabase/`              | Local config, migrations, RLS tests                                            |
| `web/`                   | Reserved for the future Next.js client                                         |
| `docs/`                  | Architecture, database, security, sync, design, dev, testing, deployment, ADRs |

## Privacy in one line

Standard cloud security with strict per-account isolation in the database. This
is **not** end-to-end encrypted: see [docs/SECURITY.md](docs/SECURITY.md).
