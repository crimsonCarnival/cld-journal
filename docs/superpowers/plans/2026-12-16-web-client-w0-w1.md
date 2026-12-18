# Web client W0 + W1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Share mobile's storage + sync code through `packages/data` (W0), then ship a Next.js web client that signs in, keeps an offline SQLite copy in the browser, syncs with the same engine, and lets the owner list, write, favorite and trash entries (W1).

**Architecture:** The storage layer already talks to SQLite only through `SqlDb` (`mobile/src/storage/sql.ts`). W0 moves every platform-free storage/sync file into `@journal/data` unchanged except for injecting the Supabase client. W1 adds `web/` (Next.js App Router, client-rendered app behind `@supabase/ssr` auth) with one new `SqlDb` implementation over `@sqlite.org/sqlite-wasm` (`opfs-sahpool` VFS) in a dedicated worker.

**Tech Stack:** pnpm 10 + Turborepo, TypeScript ~6.0, Next.js (current stable), React 19.3, `@supabase/ssr` + `@supabase/supabase-js` ^2.120, `@sqlite.org/sqlite-wasm`, Tiptap 3 (`@tiptap/react`, `@tiptap/starter-kit` and the extensions listed in Task 12), Tailwind CSS v4, `lucide-react`, i18next + react-i18next, zustand 5, Vitest 4, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-16-web-client-design.md`

## Global Constraints

- Backend unchanged: no migrations, no new tables/RPCs/functions. Only `supabase/config.jsonc` `additional_redirect_urls` gains `http://localhost:3000/**`.
- Web env vars: only `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. No service-role key in `web/src` or any `NEXT_PUBLIC_*`.
- `no-console` is an ESLint error in `web/` and `packages/data`. Never log journal content, tokens, errors that may carry row data, or file contents.
- No hardcoded UI strings: every string goes to `packages/i18n/src/locales/en.ts` and `es.ts`.
- No hex colors in components: CSS variables `--color-*` generated from `@journal/design-tokens`, used through Tailwind classes with the same names as mobile (`bg-background`, `bg-surface`, `text-muted`, …).
- Fonts load from the URLs in `FONT_URLS` (`mobile/src/theme/fonts.ts`, moved per Task 3); never commit font files.
- Journal data never passes through the Next.js server: every screen under the signed-in area is a client component reading the local `SqlDb`.
- Local DB file per account: `journal-<userId>.db`. Explicit sign-out deletes it; session expiry only closes it.
- Sync triggers: DB open, `visibilitychange`→visible, `online`, 2 000 ms after a local write, Settings → Sync now. Single-flight.
- Package manager: pnpm (`pnpm-lock.yaml`). Add web deps with `pnpm --filter web add …`.
- Must pass before each phase ends: `pnpm typecheck; pnpm lint; pnpm test; pnpm db:test`.
- Branches: W0 on `refactor/shared-data-package` (own PR, merged first); W1 on `feature/web-client-w1` from updated `main`.

## Review Focus

- Two browser tabs on the same account: the second must not open the DB while the first holds it; "Use this tab" takes over and the first tab stops writing (Task 7 tests).
- An entry written on the phone containing task lists, highlight, colored text or an inline photo, opened and edited on web: JSON must survive unchanged apart from the edit (Task 11 round-trip test).
- Sign-out with unsynced changes: a confirm warns with the count; cancelling keeps DB and session (Task 12 test).
- Session ends without explicit sign-out (expiry, sign-out from another tab): DB closes, file stays, outbox intact (Task 8 test).
- Signing in as account B after account A in the same browser: B never sees A's rows, and A's file is untouched (Task 8 test).

---

## Phase W0 — `packages/data`

### Task 1: Move storage and sync into `@journal/data`

**Files:**
- Create: `packages/data/package.json`, `packages/data/tsconfig.json`, `packages/data/vitest.config.ts`, `packages/data/src/index.ts`
- Move (git mv, no content change except imports): `mobile/src/storage/{attachments,conflicts,emotions,entries,export,outbox,preferences,remote,schema,search-schema,search,sql,tags,test-db}.ts` and their `*.test.ts` → `packages/data/src/storage/`; `mobile/src/services/{sync-engine,attachment-sync,autosave,sync-status}.ts` and `{sync-engine,attachment-sync,autosave,two-devices}.test.ts` → `packages/data/src/sync/`
- Move + change: `mobile/src/services/supabase-sync-api.ts` → `packages/data/src/sync/supabase-sync-api.ts`
- Keep in mobile: `storage/expo-db.ts`, everything else in `services/`
- Modify: every mobile importer of moved files (find with `grep -rn "@/storage/\|services/sync-engine\|services/autosave\|services/sync-status\|services/attachment-sync\|supabase-sync-api" mobile/src`), `mobile/package.json` (add `"@journal/data": "workspace:*"`), `pnpm-workspace.yaml` (nothing: `packages/*` already covered)

**Interfaces:**
- Produces: `@journal/data` re-exports every export of the moved modules from `src/index.ts` (except `openTestDb`, exported from `@journal/data/test-db` via `exports` map so app bundles never pull `node:sqlite`).
- Produces: `createSupabaseSyncApi(client: SupabaseClient<Database>): SyncApi` replacing the `supabaseSyncApi` singleton (same body; `client` replaces the imported `supabase`).
- Mobile: `services/supabase-sync-api.ts` disappears; `data-provider.tsx` uses `createSupabaseSyncApi(supabase)` once at module level.

- [ ] **Step 1:** Create branch `refactor/shared-data-package`. Create `packages/data` with the same `package.json` shape as `packages/core` (name `@journal/data`, scripts typecheck/lint/test, deps `@journal/core`, `@journal/design-tokens`, `@journal/i18n`, `@supabase/supabase-js`, `zod`, `zustand`; devDeps `typescript`, `vitest`, `@types/node`). `exports`: `{ ".": "./src/index.ts", "./test-db": "./src/storage/test-db.ts" }`. Vitest `include: ['src/**/*.test.ts']`.
- [ ] **Step 2:** `git mv` the files listed above. Inside the package rewrite `@/storage/x` imports to relative paths. Change `supabase-sync-api.ts` to `createSupabaseSyncApi(client)`.
- [ ] **Step 3:** Update mobile imports to `@journal/data` (and `@journal/data/test-db` in any remaining mobile test). Run `pnpm install`.
- [ ] **Step 4:** Run `pnpm --filter @journal/data test`. Expected: the same test count as these files had in mobile before the move, all PASS. Run `pnpm --filter mobile test`: PASS with that many fewer tests.
- [ ] **Step 5:** Run `pnpm typecheck; pnpm lint` at root and `pnpm --filter mobile exec expo export --platform android --output-dir %TEMP%/cj-export`. Expected: all pass, bundle exports.
- [ ] **Step 6:** Commit `refactor(data): move storage and sync engine into @journal/data`.

### Task 2: Share the syncer and auth helpers

**Files:**
- Create: `packages/data/src/sync/syncer.ts`, `packages/data/src/sync/syncer.test.ts`
- Move: `mobile/src/services/{auth-forms,sign-in-submit}.ts` + `sign-in-submit.test.ts` → `packages/data/src/auth/`
- Create: `packages/data/src/auth/auth-errors.ts` (move `AuthErrorKey`, `authErrorKey` out of `mobile/src/services/auth.tsx`)
- Create: `packages/data/src/auth/email-cooldown.ts` (move `EmailKind`, `startEmailCooldown`, `secondsUntilResend` out of `mobile/src/services/resend-email.ts`; matching tests out of `resend-email.test.ts`)
- Modify: `mobile/src/services/data-provider.tsx`, `auth.tsx`, `resend-email.ts` and importers

**Interfaces:**
- Produces:
  ```ts
  export type SyncerOptions = {
    db: SqlDb;
    api: SyncApi;
    files?: FileApi;
    /** After a successful sync, before status becomes 'idle'. */
    afterSync?: () => Promise<void>;
    /** Asked only after a failed sync. */
    isOffline: () => Promise<boolean>;
  };
  export function createSyncer(options: SyncerOptions): () => Promise<void>;
  ```
  Body = mobile's current `createSyncer` (single-flight with one queued re-run, updates `useSyncStatus`, counts unsynced/conflicts/refused in `finally`, never logs).
- Mobile `DataProvider` calls `createSyncer({ db, api, files, afterSync: hydrate preferences, isOffline: () => Network…isInternetReachable === false })`.

- [ ] **Step 1: Write failing tests** in `syncer.test.ts` (node:sqlite `openTestDb` + `migrate`, fake `SyncApi` whose `horizon` awaits a controllable promise):
  - `runs one extra sync when called during a sync`: call twice while first is blocked, release → `horizon` called exactly 2 times; a third call after both resolve → 3.
  - `sets offline when the sync fails and isOffline is true`: `horizon` rejects, `isOffline` → true ⇒ `useSyncStatus.getState().status === 'offline'`; with false ⇒ `'error'`.
  - `sets idle and lastSyncedAt after success and calls afterSync once`.
  - `updates unsynced count even when the sync fails`: one enqueued op, `horizon` rejects ⇒ `unsynced === 1`.
- [ ] **Step 2:** Run `pnpm --filter @journal/data test syncer` → FAIL (module missing).
- [ ] **Step 3:** Implement `createSyncer`; move the auth helpers; mobile uses the shared versions.
- [ ] **Step 4:** Run `pnpm test; pnpm typecheck; pnpm lint` → PASS.
- [ ] **Step 5:** Commit `refactor(data): share the syncer and auth form rules`. Open the W0 PR (What/Why/Testing per CLAUDE.md); merge after review before starting W1.

---

## Phase W1 — `web/`

### Task 3: Next.js skeleton, tokens and i18n

**Files:**
- Create: `web/package.json`, `web/next.config.ts`, `web/tsconfig.json`, `web/eslint.config.mjs`, `web/vitest.config.ts`, `web/.env.example`, `web/src/app/layout.tsx`, `web/src/app/globals.css`, `web/src/theme/tokens-css.ts`, `web/src/theme/tokens-css.test.ts`, `web/src/i18n/i18n-provider.tsx`
- Move: `mobile/src/theme/fonts.ts` `FONT_URLS` → `packages/design-tokens/src/fonts.ts` (mobile re-imports it)
- Modify: `pnpm-workspace.yaml` (add `- web`), `eslint.config.mjs` root ignore `web/**`, `web/README.md`

**Interfaces:**
- Produces: `tokensCss(): string` → CSS text with `:root{…}` (light) and `[data-theme="dark"]{…}` blocks, one `--color-<kebab-name>: <value>;` per key of `ColorTokens`, plus `@font-face` rules for every `FONT_URLS` entry (`font-display: swap`).
- Produces: `I18nProvider({ language }: { language: Language })` wrapping `createI18n(language)` with react-i18next.
- `next.config.ts`: `transpilePackages: ['@journal/core','@journal/data','@journal/design-tokens','@journal/i18n']`, `poweredByHeader: false`.
- `web/eslint.config.mjs`: Next's flat config + `typescript-eslint` strict + `no-console: 'error'` + `@typescript-eslint/consistent-type-imports: 'error'`.

- [ ] **Step 1: Failing test** `tokens-css.test.ts`: output contains `--color-background: ${colors.light.background};` inside `:root`, `--color-background: ${colors.dark.background};` inside `[data-theme="dark"]`, and `font-family: Kirsty` with `FONT_URLS.Kirsty`; the count of `--color-` declarations equals `2 * Object.keys(colors.light).length`.
- [ ] **Step 2:** Run `pnpm --filter web test` → FAIL.
- [ ] **Step 3:** Scaffold the app by hand (no `create-next-app`, to keep repo conventions). Implement `tokensCss`; `layout.tsx` injects it in a `<style>` with the request nonce (Task 4). `globals.css` uses Tailwind v4 `@theme inline` mapping `--color-*` utilities to `var(--color-*)` so class names match mobile's `tailwind.config.js`.
- [ ] **Step 4:** `pnpm --filter web test; pnpm --filter web typecheck; pnpm --filter web lint; pnpm --filter web build` → PASS.
- [ ] **Step 5:** Commit `feat(web): scaffold Next.js app with shared tokens and i18n`.

### Task 4: Content Security Policy

**Files:**
- Create: `web/src/security/csp.ts`, `web/src/security/csp.test.ts`, `web/src/middleware.ts` (or `proxy.ts` if the installed Next version uses that file convention; check the installed version's docs)

**Interfaces:**
- Produces: `buildCsp(nonce: string, supabaseUrl: string): string`.
- Middleware sets `Content-Security-Policy`, `x-nonce` request header, `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`.

- [ ] **Step 1: Failing tests**: with nonce `abc` and url `https://x.supabase.co`, policy contains exactly these directives:
  `default-src 'self'`; `script-src 'self' 'nonce-abc' 'strict-dynamic' 'wasm-unsafe-eval'`; `style-src 'self' 'nonce-abc'`; `connect-src 'self' https://x.supabase.co wss://x.supabase.co`; `img-src 'self' blob: data: https://x.supabase.co`; `font-src 'self' https://res.cloudinary.com https://fonts.gstatic.com`; `worker-src 'self' blob:`; `frame-ancestors 'none'`; `base-uri 'none'`; `form-action 'self'`; `object-src 'none'`. A test that no directive contains `'unsafe-eval'` or `'unsafe-inline'`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. In dev, append `'unsafe-eval'` to `script-src` only when `process.env.NODE_ENV === 'development'` (Next dev overlay needs it); test asserts prod output.
- [ ] **Step 4:** `pnpm --filter web test` PASS; `pnpm --filter web build && pnpm --filter web start`, load `/`, browser console shows no CSP violations.
- [ ] **Step 5:** Commit `feat(web): add strict nonce-based CSP`.

### Task 5: Auth with `@supabase/ssr`

**Files:**
- Create: `web/src/supabase/browser-client.ts`, `web/src/supabase/server-client.ts`, `web/src/auth/route-guard.ts`, `web/src/auth/route-guard.test.ts`, `web/src/auth/auth-provider.tsx`, `web/src/app/auth/callback/route.ts`, `web/src/app/(guest)/{sign-in,sign-up,check-email,forgot-password}/page.tsx`, `web/src/app/reset-password/page.tsx`, `web/src/components/form.tsx`, `web/src/components/auth-layout.tsx`
- Modify: `web/src/middleware.ts` (session refresh + guard), `supabase/config.jsonc` (`additional_redirect_urls` += `"http://localhost:3000/**"`), locales if new keys are needed

**Interfaces:**
- Produces: `getSupabase(): SupabaseClient<Database>` (singleton browser client), `createServerSupabase(): Promise<SupabaseClient<Database>>`.
- Produces: `routeFor(pathname: string, signedIn: boolean): string | null` (redirect target, or null to continue). Guest paths: `/sign-in`, `/sign-up`, `/check-email`, `/forgot-password`, `/auth/callback`, `/reset-password`.
- Produces: `AuthProvider` + `useAuth(): { session: Session | null; loading: boolean }` (mirrors mobile `services/auth.tsx`), subscribes to `onAuthStateChange`.
- Callback route: `code` → `exchangeCodeForSession`; `type=recovery` or `next=/reset-password` → redirect `/reset-password`; error → `/sign-in?error=<AuthErrorKey>`. Redirect targets are only same-origin paths from a fixed list (no open redirect).
- Forms use the shared `signInSchema`/`signUpSchema`/`emailSchema`/`newPasswordSchema`, `submitSignIn`, `authErrorKey`, `startEmailCooldown`/`secondsUntilResend` from `@journal/data`, react-hook-form + zod resolver, same i18n keys as mobile.

- [ ] **Step 1: Failing tests** `route-guard.test.ts`: `routeFor('/journal', false) === '/sign-in'`; `routeFor('/sign-in', true) === '/'`; `routeFor('/auth/callback', true) === null`; `routeFor('/reset-password', true) === null`; `routeFor('/', false) === '/sign-in'`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement clients, guard, middleware refresh (per `@supabase/ssr` docs for the installed version), callback, screens (port layout/copy from `mobile/src/app/(guest)/*` and `components/auth-layout.tsx`).
- [ ] **Step 4:** Tests PASS. Manual against local stack (`pnpm db:start`, `pnpm --filter web dev`): sign up → confirmation link from local Inbucket → lands signed in; forgot password → link → `/reset-password` → new password works.
- [ ] **Step 5:** Commit `feat(web): add Supabase auth screens and PKCE callback`.

### Task 6: SQLite in the browser (`SqlDb` over sqlite-wasm)

**Files:**
- Create: `web/src/storage/db-protocol.ts`, `web/src/storage/db-host.ts`, `web/src/storage/db.worker.ts`, `web/src/storage/wasm-db.ts`, `web/src/storage/wasm-db.test.ts`, `web/src/storage/opfs-support.ts`

**Interfaces:**
- Produces (`db-protocol.ts`):
  ```ts
  export type DbRequest =
    | { id: number; op: 'open'; filename: string }
    | { id: number; op: 'exec'; sql: string }
    | { id: number; op: 'run' | 'all' | 'first'; sql: string; params: SqlValue[] }
    | { id: number; op: 'close' }
    | { id: number; op: 'delete'; filename: string };
  export type DbResponse = { id: number; ok: true; value: unknown } | { id: number; ok: false; code: string };
  ```
  Errors cross the boundary as a code only (SQLite result code name or `'unknown'`), never the message (it can contain SQL values).
- Produces: `createDbHost(sqlite3: Sqlite3Static, vfs: 'opfs-sahpool' | 'memory'): (req: DbRequest) => Promise<DbResponse>` (`db.worker.ts` = installs `opfs-sahpool`, wires `onmessage` to it).
- Produces: `createWasmDb(send: (req: Omit<DbRequest,'id'>) => Promise<unknown>): SqlDb`, and `openUserDb(userId: string): Promise<SqlDb>` / `deleteUserDb(userId: string): Promise<void>` (same names and same post-open steps as `mobile/src/storage/expo-db.ts`: `migrate`, `syncEmotionTerms`; filename `journal-${userId}.db`).
- `transaction(fn)`: client-side async mutex. Outer calls wait while a transaction is open; inside, `fn` gets a handle that bypasses the mutex; `BEGIN IMMEDIATE` / `COMMIT`, `ROLLBACK` on throw then rethrow. Nested `transaction` on the inner handle runs inline (as `expo-db.ts`).
- Produces: `hasOpfs(): boolean` (`navigator.storage?.getDirectory` exists and `FileSystemSyncAccessHandle` is defined).

- [ ] **Step 1: Failing tests** `wasm-db.test.ts` (Node, `@sqlite.org/sqlite-wasm` in-memory via `createDbHost(sqlite3, 'memory')`, `send` calls the host directly):
  - `runs the shared migrations and entry repository`: `migrate(db)`, `createEntry` then `listEntries` returns it (imports from `@journal/data`).
  - `rolls back a failed transaction`: insert inside `transaction` then throw ⇒ rethrows, row absent.
  - `queues outer writes until the transaction commits`: start a transaction that awaits a gate, issue an outer `run` insert, assert it has not executed, open gate ⇒ both rows present and outer row inserted after the transaction's (compare rowid).
  - `returns errors as codes without the SQL message`: bad SQL ⇒ rejection whose message does not contain the SQL text.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. Worker is created with `new Worker(new URL('./db.worker.ts', import.meta.url), { type: 'module' })`; sqlite-wasm's `.wasm` served from `'self'` (configure per its bundler notes).
- [ ] **Step 4:** Tests PASS. In the browser (dev server), open the DB, reload, data persists.
- [ ] **Step 5:** Commit `feat(web): add SqlDb over sqlite-wasm in OPFS`.

### Task 7: One tab at a time

**Files:**
- Create: `web/src/storage/tab-lock.ts`, `web/src/storage/tab-lock.test.ts`, `web/src/components/other-tab-screen.tsx`

**Interfaces:**
- Produces:
  ```ts
  export type LockManagerLike = Pick<LockManager, 'request'>;
  export type TabLock = { release: () => void; lost: Promise<void> };
  export function acquireTabLock(locks: LockManagerLike, userId: string, steal: boolean): Promise<TabLock | null>;
  ```
  Lock name `journal-db-<userId>`. `steal=false` uses `ifAvailable: true` and returns null when held elsewhere. `steal=true` takes it (`steal: true`). `lost` resolves when this tab's lock is stolen (the request promise rejects with `AbortError`).
- Spec deviation (Claude's call): takeover uses Web Locks `steal` instead of a BroadcastChannel request. The losing tab, on `lost`, closes its DB and shows `OtherTabScreen`. The winning tab retries `openUserDb` up to 10 times, 300 ms apart, because the loser's OPFS handles close asynchronously.

- [ ] **Step 1: Failing tests** with an in-memory fake `LockManagerLike` (implements `ifAvailable` and `steal` semantics):
  - first tab gets a lock; second with `steal=false` gets `null`.
  - second with `steal=true` gets a lock and the first tab's `lost` resolves.
  - `release()` lets a later `steal=false` request succeed.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement + `OtherTabScreen` (localized text, "Use this tab" button).
- [ ] **Step 4:** Tests PASS. Manual: two tabs, second shows the screen; click "Use this tab", first tab switches to the screen, second loads data.
- [ ] **Step 5:** Commit `feat(web): keep the local database in one tab at a time`.

### Task 8: Web DataProvider

**Files:**
- Create: `web/src/data/data-provider.tsx`, `web/src/data/data-provider.test.tsx`, `web/src/data/sync-triggers.ts`, `web/src/data/supabase-apis.ts`, `web/src/stores/preferences.ts` (copy of mobile's store shape), `web/src/components/unsupported-browser.tsx`

**Interfaces:**
- Consumes: `openUserDb`/`deleteUserDb` (Task 6), `acquireTabLock` (Task 7), `createSyncer`, `createSupabaseSyncApi` (W0), `useAuth` (Task 5).
- Produces: `DataProvider`, `useData(): Data | null` with mobile's exact `Data` type (`userId`, `db`, `syncNow`, `syncSoon`), `signOutAndWipe(data: Data): Promise<void>` (`signOut({ scope: 'local' })`, close, `deleteUserDb`).
- Produces: `bindSyncTriggers(target: { doc: Pick<Document,'addEventListener'|'removeEventListener'|'visibilityState'>; win: Pick<Window,'addEventListener'|'removeEventListener'> }, syncNow: () => void): () => void`: `visibilitychange` when `visibilityState === 'visible'`, and `online`.
- `runSync` gets no `FileApi` in W1 (attachments are W3); `isOffline: () => Promise.resolve(!navigator.onLine)`.
- After open: `navigator.storage.persist()` (ignore the result), hydrate preferences, `beforeunload` handler calls `preventDefault()` only while `useSyncStatus.getState().unsynced > 0`.
- No OPFS ⇒ render `UnsupportedBrowser`, never an in-memory DB.

- [ ] **Step 1: Failing tests** (jsdom; `openUserDb` mocked to return `openTestDb()` + `migrate` keyed by userId, `useAuth` mocked):
  - `bindSyncTriggers calls syncNow on visible and online, not on hidden`.
  - `session ending closes the db but does not delete it`: session → null ⇒ `close` called, `deleteUserDb` not called, outbox row still in the underlying test db.
  - `switching accounts never exposes the previous account`: session A then B ⇒ `useData()` is null until B's db opens, then `userId === B`; A's db closed, not deleted.
  - `signOutAndWipe deletes the account db`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement.
- [ ] **Step 4:** Tests PASS.
- [ ] **Step 5:** Commit `feat(web): open the account database and run sync`.

### Task 9: App shell and theme

**Files:**
- Create: `web/src/app/(app)/layout.tsx`, `web/src/components/app-nav.tsx`, `web/src/theme/theme-provider.tsx`, `web/src/components/screen.tsx`, `web/src/components/glass.tsx`

**Interfaces:**
- Produces: `ThemeProvider` sets `data-theme` on `<html>` from the preference store (`'system'` follows `prefers-color-scheme` live); `useTheme(): { scheme: ColorScheme; colors: ColorTokens }` (same as mobile).
- Layout: `(app)` group wraps `AuthProvider` → `DataProvider` → `ThemeProvider`. Width ≥ 1024 px: left sidebar with Home, Journal, Settings (Calendar/Search appear in W2) and the list/editor split from Task 11; below: bottom tab bar with the same items, editor full-screen. Nav items reuse mobile's tab labels and lucide icons (`mobile/src/app/(tabs)/_layout.tsx`).
- Visual language follows mobile's "quiet glass" components (`components/glass.tsx`, `screen.tsx`); use `backdrop-filter` for glass.

- [ ] **Step 1:** Implement (presentation only; no new logic to unit test).
- [ ] **Step 2:** Manual: both widths, light/dark, `es` language; no hardcoded strings (`pnpm --filter web lint`), no hex in components (`grep -rnE "#[0-9a-fA-F]{3,8}\b" web/src --include=*.tsx` returns nothing).
- [ ] **Step 3:** Commit `feat(web): add responsive app shell and theme`.

### Task 10: Home and journal list

**Files:**
- Create: `web/src/app/(app)/page.tsx`, `web/src/app/(app)/journal/page.tsx`, `web/src/components/entry-row.tsx`, `web/src/components/date-mark.tsx`, `web/src/lib/format.ts`

**Interfaces:**
- Consumes: `listEntries`, `tagsForEntries`, `localDateOf`, `previewBlocksOf`.
- Produces: `deviceTimeZone(): string` (`Intl.DateTimeFormat().resolvedOptions().timeZone`), same name as mobile `lib/format.ts`.
- Lists reload after each sync (subscribe to `useSyncStatus` `lastSyncedAt`) and on focus of the window. Same sections, favorites toggle and sort as `mobile/src/app/(tabs)/journal.tsx`; filters UI is W2.

- [ ] **Step 1:** Implement by porting `index.tsx`, `journal.tsx`, `entry-row.tsx`, `date-mark.tsx` to DOM elements + Tailwind.
- [ ] **Step 2:** Manual: entries created on the phone appear after sync, grouped by day in the browser's time zone.
- [ ] **Step 3:** Commit `feat(web): add home and journal list`.

### Task 11: Entry editor

**Files:**
- Create: `web/src/editor/extensions.ts`, `web/src/editor/extensions.test.ts`, `web/src/editor/photo-placeholder.tsx`, `web/src/editor/editor-toolbar.tsx`, `web/src/editor/bubble-menu.tsx`, `web/src/components/entry-editor.tsx`, `web/src/app/(app)/entry/[id]/page.tsx`, `web/src/app/(app)/entry/new/page.tsx`
- Test fixture: `web/src/editor/fixtures/all-allowlisted.json`

**Interfaces:**
- Produces: `journalExtensions(options: { placeholder: string; photoLabel: string }): Extensions` registering exactly the allowlist in `packages/core/src/content.ts`: nodes `paragraph, heading, bulletList, orderedList, listItem, blockquote, horizontalRule, taskList, taskItem, image, text, hardBreak`; marks `bold, italic, underline, strike, link, code, highlight, textStyle` (with `Color` for `textStyle.color`, `Highlight` `multicolor: true`). Disable StarterKit parts outside the allowlist (`codeBlock`, `dropcursor` is fine, `gapcursor` fine). Link: `openOnClick: false`, `autolink: true`, `protocols` limited to http/https/mailto, `HTMLAttributes: { target: '_blank', rel: 'noopener noreferrer' }`, `isAllowedUri` = `isSafeHref` from core. Image: node view `PhotoPlaceholder` (localized label, keeps `src`/`alt` attrs untouched), `allowBase64: false`.
- Load: `toEditorDoc(sanitizeDoc(json).doc, (id) => attachmentSrc(id))`; save: `sanitizeDoc(fromEditorDoc(editor.getJSON()))`, `contentSchemaVersionOf`, `plainTextOf` for `content_text` — the same calls `mobile/src/components/entry-editor.tsx` makes (read it for the exact sequence).
- Autosave: `createAutosave({ save: (patch) => updateEntry(db, id, patch).then(syncSoon), onStatus })`; new entry: `crypto.randomUUID()`, `createEntry` on first non-empty change.
- Header actions: favorite (star), move to trash (confirm, then `moveToTrash`, back to list), save status text.
- Toolbar = mobile Format bar (B/I/U/S, H1–H3, lists, task list, quote, link). Bubble menu = B/I/U on selection. Wide layout: editor opens in the right pane of `/journal`; narrow: own route.

- [ ] **Step 1: Failing tests** `extensions.test.ts` (jsdom, `new Editor({ extensions: journalExtensions(...), content })`):
  - `round-trips every allowlisted node and mark`: fixture with every allowlisted type (taskItem checked, heading level 3, orderedList start 4, link, highlight with color, textStyle color, image `attachment:<uuid>` with alt) ⇒ `sanitizeDoc(fromEditorDoc(editor.getJSON())).doc` deep-equals `sanitizeDoc(fixture).doc`.
  - `drops a javascript: link`: content with `href: 'javascript:alert(1)'` ⇒ saved JSON has no link mark.
  - `keeps image attrs when text around it is edited`: insert text at start ⇒ image node `src` unchanged.
  - `schema has no node outside the allowlist`: `Object.keys(editor.schema.nodes)` ⊆ allowlist ∪ `{'doc'}`; marks ⊆ allowlist.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement extensions, then the editor screen.
- [ ] **Step 4:** Tests PASS. Manual cross-device: write on web → appears on phone with identical formatting; edit a phone entry that has a photo on web → photo still there on the phone.
- [ ] **Step 5:** Commit `feat(web): add rich text entry editor`.

### Task 12: Settings

**Files:**
- Create: `web/src/app/(app)/settings/page.tsx`, `web/src/settings/sign-out.ts`, `web/src/settings/sign-out.test.ts`

**Interfaces:**
- Produces: `confirmSignOut(deps: { unsynced: () => Promise<number>; confirm: (message: string) => boolean; t: TFunction; signOut: () => Promise<void> }): Promise<boolean>`: if `unsynced() > 0` asks `confirm` with mobile's unsynced-warning key and count; returns false without calling `signOut` when declined.
- Screen: theme (system/light/dark), language (system/en/es), editor font size, sync status + last synced + Sync now, account email, sign out. Reuse mobile's i18n keys from `settings.tsx`; app lock row omitted.

- [ ] **Step 1: Failing tests**: unsynced 3 + confirm false ⇒ returns false, `signOut` not called, message contains `3`; unsynced 0 ⇒ no confirm, `signOut` called.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement.
- [ ] **Step 4:** PASS. Commit `feat(web): add settings with safe sign-out`.

### Task 13: End-to-end test, docs, ADR

**Files:**
- Create: `web/playwright.config.ts`, `web/e2e/global-setup.ts`, `web/e2e/sync.spec.ts`, `docs/adr/0003-web-client.md`
- Modify: `docs/WEB_ROADMAP.md`, `docs/ARCHITECTURE.md`, `docs/SECURITY.md`, `docs/DEVELOPMENT.md`, `AGENTS.md` (web is part of "before calling work done"), root `package.json` (`"web": "pnpm --filter web dev"`, `"e2e": "pnpm --filter web e2e"`)

**Interfaces:**
- `global-setup.ts` creates a confirmed test user on the **local** stack via the admin API using `SUPABASE_SERVICE_ROLE_KEY` read from the environment (from `supabase status -o env`), refusing to run unless the Supabase URL host is `127.0.0.1` or `localhost`. Credentials are generated per run and never printed.

- [ ] **Step 1: Write** `sync.spec.ts`: context A signs in, creates an entry with title and bold text; `context.setOffline(true)`, edits the body, status shows unsynced; `setOffline(false)` ⇒ status idle. Context B (fresh storage = second device) signs in ⇒ the entry is listed with the edited body and bold mark.
- [ ] **Step 2:** Run `pnpm db:start; pnpm --filter web e2e` → PASS.
- [ ] **Step 3:** Write ADR 0003 (decision: Next.js + sqlite-wasm/OPFS + shared `@journal/data`; Dexie rejected; one-tab rule; own-computers premise), update the roadmap (Dexie line replaced), architecture repo map, SECURITY (web session cookie, unencrypted OPFS copy, CSP), DEVELOPMENT (how to run web).
- [ ] **Step 4:** Run `pnpm typecheck; pnpm lint; pnpm test; pnpm db:test` → all PASS.
- [ ] **Step 5:** Commit `test(web): add two-device sync E2E` and `docs: record the web client architecture`; open the W1 PR.
