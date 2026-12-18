# Development

## Prerequisites

- Node ≥ 22.18. Tailwind's config loads the TypeScript tokens package
  directly, which relies on Node's built-in type stripping.
- pnpm 10 (`packageManager` is pinned in `package.json`).
- Docker Desktop, running, for local Supabase.
- Android: a physical phone with Expo Go, or an emulator. The SDK at
  `C:\Android` has no emulator images installed yet. iOS builds need EAS
  cloud builds, because Windows cannot build iOS locally.

## First run

```powershell
pnpm install
pnpm db:start
```

`pnpm db:start` prints the API URL and publishable key.

```powershell
Copy-Item .env.example mobile\.env.local
```

Edit `mobile\.env.local`: set `EXPO_PUBLIC_SUPABASE_URL` and
`EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. To use a phone, replace 127.0.0.1
with your PC's LAN IP. Then start the app:

```powershell
pnpm dev
```

### Web client

```powershell
Copy-Item web\.env.example web\.env.local
```

Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` from
`pnpm db:start`, then:

```powershell
pnpm web
```

It runs at http://localhost:3000 (already an allowed auth redirect in
`supabase/config.jsonc`). Confirmation and reset emails arrive in Mailpit
(`MAILPIT_URL` from `pnpm exec supabase status`). The journal lives in one tab
at a time per account; open a second account in another browser profile.

## Everyday commands

| Command                                      | What                                 |
| -------------------------------------------- | ------------------------------------ |
| `pnpm dev`                                   | Expo dev server                      |
| `pnpm web`                                   | Next.js dev server (web client)      |
| `pnpm e2e`                                   | Web two-device E2E (local stack)     |
| `pnpm typecheck` / `pnpm lint` / `pnpm test` | All workspaces via Turborepo         |
| `pnpm db:reset`                              | Rebuild the local DB from migrations |
| `pnpm db:test`                               | pgTAP RLS tests                      |
| `pnpm db:types`                              | Regenerate DB types                  |

New migration:

```powershell
pnpm exec supabase migration new <name>
```

Add mobile dependencies with `pnpm exec expo install <pkg>` (run inside
`mobile/`), so versions match SDK 58.

## Monorepo gotchas

- pnpm uses **isolated** installs, which Expo supports from SDK 54. A package
  can only import its own direct dependencies. NativeWind's Babel plugin
  injects imports of `react-native-css-interop`, so `mobile` lists it
  directly. If Metro says "Unable to resolve module X" for something that is
  installed, X is probably transitive: add it to `mobile/package.json` at
  the same version.
- `mobile` uses ESLint 9 because `eslint-plugin-react` (via
  `eslint-config-expo`) is not ESLint 10 compatible yet. The shared packages
  use ESLint 10.
- `mobile/nativewind-env.d.ts` references `expo/types` so `tsc` works on a
  clean checkout, before `expo start` generates `expo-env.d.ts`.
