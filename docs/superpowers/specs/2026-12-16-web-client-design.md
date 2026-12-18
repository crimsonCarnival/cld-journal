# Web client — design

- Date: 2026-12-16
- Status: approved by owner (2026-12-16)
- Supersedes, once approved: the "offline cache in IndexedDB (Dexie)" line of
  `docs/WEB_ROADMAP.md`

## Intent

A web version of the journal that the owner uses **on their own computers**,
as close to the mobile app as possible in look, behavior and data, on the
**same Supabase backend** (project, accounts, tables, RLS, RPCs, `attachments`
bucket). No backend schema change is needed or wanted.

"As close as possible" means: same screens and flows, same design tokens,
fonts and copy (en/es), same entry format (Tiptap JSON, ADR 0001), same
offline-first behavior (write locally, sync later, never last-write-wins on
entries), same conflict rules.

## Goals

- Next.js App Router app in `web/` (already reserved for it).
- Full offline copy of the signed-in account in the browser, synced with the
  **same outbox/cursor protocol and the same code** as mobile
  (SYNCHRONIZATION.md).
- Feature parity with mobile, delivered in phases (below).
- Layout: mobile screens on narrow windows; on wide windows a sidebar replaces
  the bottom tabs and the editor opens beside the entry list.

## Non-goals

- Use on shared or public computers. The design assumes the owner's own
  machines; there is no "don't keep a copy on this computer" mode.
- Server-side rendering of journal content. Journal data never passes through
  the Next.js server; the server only handles auth cookies/redirects and
  serves the app shell.
- Schema changes, new tables, Edge Functions, AI features.
- App lock, biometrics, Android status widget (native-only features).
- SEO, public pages, marketing site.

## Anti-goals (would be a failure even if it works)

- A second, divergent implementation of sync, outbox or conflict handling.
- Entries edited on web that mobile can't load losslessly (or vice versa).
- Journal content, tokens or file contents in logs, URLs, analytics or
  server-rendered HTML.
- Hardcoded UI strings or hex colors (AGENTS.md rules apply to `web/` too).

## Constraints

- pnpm workspaces + Turborepo; shared packages are source-only TS, consumed
  by Next via `transpilePackages`.
- `no-console` is an error; no secrets in client code. Web gets only
  `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
  (same values mobile uses).
- Repo is public. Font licences for Hapna/Kirsty are unconfirmed
  (fonts currently loaded from Cloudinary links in
  `mobile/src/theme/fonts.ts`); web uses the same links and must not commit
  font files until the licence is confirmed.
- `pnpm typecheck; pnpm lint; pnpm test; pnpm db:test` must stay green.

## Approaches considered

| Approach | Trade-off | Outcome |
| --- | --- | --- |
| A. Expo web from the same `mobile/` app | Max reuse and similarity; phone-shaped layout; expo-sqlite web is alpha and needs COOP/COEP headers | Not chosen by owner |
| **B. Next.js app in `web/`** | Real web app (routing, desktop layout, web tooling); UI written a second time | **Chosen by owner** |

Within B, two options for the offline cache:

| Option | Trade-off | Outcome |
| --- | --- | --- |
| B1. Dexie/IndexedDB (roadmap) | Idiomatic web store, but repositories, outbox, pull application and conflict capture are SQL and would be rewritten | Rejected: violates the "one sync implementation" anti-goal |
| **B2. SQLite in the browser** (`@sqlite.org/sqlite-wasm`, OPFS) behind the existing `SqlDb` interface | Reuses all storage + sync code and its tests; needs a move-only refactor of mobile code into a package and a worker | **Chosen** (proposed by Claude, owner chose "own computers only", which makes an offline copy appropriate) |

Recorded as a new ADR (`docs/adr/0003-web-client.md`) when implementation
starts.

## Design

### Repository

```text
packages/data/     NEW. Platform-free storage + sync, moved from mobile:
                   storage/* (except expo-db.ts, test-db.ts stays as test util),
                   sync-engine, supabase-sync-api, attachment-sync, autosave,
                   sync-status store. Depends on @journal/core, zod, zustand,
                   @supabase/supabase-js (types + client passed in).
mobile/            Keeps expo-db.ts, UI, platform services; imports @journal/data.
web/               NEW Next.js App Router app.
```

`packages/data` is a **move-only** refactor in its own PR, before any web
code: files move, imports change, `supabase-sync-api` and the file API take the
Supabase client as a parameter instead of importing the mobile singleton. No
behavior change; existing Vitest suites move with the code and must pass
unchanged. `pnpm-workspace.yaml` gains `web`.

### Storage on web

- `web/src/storage/wasm-db.ts` implements `SqlDb` over sqlite-wasm running in
  a **dedicated worker**, using the `opfs-sahpool` VFS (no COOP/COEP needed).
  Async message bridge; `transaction()` serializes calls in the worker.
- One file per account: `journal-<userId>.db`, same as mobile. Same
  `migrate()` from `packages/data`.
- **Multiple tabs:** opfs-sahpool allows one connection. Use a Web Lock
  (`navigator.locks`) so only one tab opens the database; other tabs show
  a localized "Journal is open in another tab — use this tab instead" screen
  with a button that takes over (the lock holder releases on request via
  BroadcastChannel). Claude's call: simplest correct option.
- Browser without OPFS: show an unsupported-browser screen. No in-memory
  fallback (it would silently lose unsynced writes).
- Request `navigator.storage.persist()` after sign-in so the browser doesn't
  evict the cache.

### Sync triggers (web equivalent of DataProvider)

Same rules as mobile: on database open, two seconds after a local write,
`visibilitychange` → visible (replaces AppState foreground), `online` event
(replaces expo-network), and Settings → Sync now. Single-flight via the shared
engine. Unsynced-changes warning on sign-out and `beforeunload` when the
outbox is non-empty.

### Auth

- `@supabase/ssr` (roadmap decision): browser client for the app,
  server client in a route handler for `/auth/callback` (PKCE code exchange,
  email confirmation, password recovery).
- Middleware only refreshes the session cookie and redirects signed-out users
  to `/sign-in`; it never reads journal data.
- Screens: sign in, sign up, check email, forgot password, reset password,
  callback; same validation (`auth-forms` rules, 60 s resend cooldown) and
  error keys as mobile.
- **Backend config (not schema):** add the web origins to
  `additional_redirect_urls` in `supabase/config.jsonc`
  (`http://localhost:3000/**`) and, for the hosted project, in the dashboard
  once a production URL exists. Hosted change needs owner approval.

### Editor

- `@tiptap/react` with the **same extension set and the same allowlist**
  (`sanitizeDoc` / content rules in `@journal/core`), sanitized on load and on
  save exactly like mobile. Same `content_schema_version` handling; `content_text`
  derived client-side the same way.
- **Lossless round trip is a hard rule.** Tiptap silently drops nodes and
  marks its schema doesn't know. So the web editor must register an extension
  for **every node and mark type in the core allowlist**, even ones with no
  toolbar button (task lists, colors, …). Derive the list from the
  allowlist, not from mobile's toolbar. Test: every allowlisted type in a
  fixture doc → load → `getJSON()` → identical JSON.
- **Image nodes (content schema v2) from W1.** Mobile already writes inline
  photos (`attachment:<uuid>` src). Before W3 adds attachment files, the web
  editor still registers the image node with a placeholder node view (shows
  "photo — open on phone" or similar, localized) so editing an entry never
  removes its photos. Claude's call.
- Toolbar equivalent to mobile's Format/Add bar; selection menu (B/I/U,
  cut/copy/paste) becomes a Tiptap bubble menu. Keyboard shortcuts come free.
- Links open in a new tab with `rel="noopener noreferrer"`; only
  `http:`/`https:`/`mailto:`.
- Autosave uses the shared `autosave.ts`.

### Attachments (phase W3)

Files cached in OPFS under the account folder (same names/rules as
`attachment-files.ts`), uploaded/downloaded through the shared attachment
sync with a web `FileApi`; photos displayed via object URLs; EXIF stripped by
the shared `image-metadata.ts` before upload. Inline photos follow ADR 0002
only if that ADR is approved by then.

### Theming and i18n

- Generate `--color-*` CSS variables (light/dark) from
  `@journal/design-tokens` at build time; Tailwind maps the same class names
  as mobile (`bg-surface`, `text-muted`, …). Theme preference is the synced
  `user_preferences` value, like mobile, with the OS as default.
- `@journal/i18n` with react-i18next; language from the synced preference.
- Icons: `lucide-react` (same icon set as `lucide-react-native`).

### Security

- Strict CSP with per-request nonce (middleware): `script-src 'self'
  'nonce-…' 'wasm-unsafe-eval'`, `connect-src` limited to the Supabase URL,
  `img-src 'self' blob: data:` plus Supabase storage, `font-src` limited to
  the font host in `mobile/src/theme/fonts.ts`, `frame-ancestors 'none'`.
  XSS here exposes both the session and the whole local journal, so CSP is
  part of W1, not hardening later.
- Session cookie handled by `@supabase/ssr`; refresh tokens rotate (existing
  project setting).
- Explicit sign-out deletes the account's OPFS database and files (after the
  unsynced-changes warning). Session expiry keeps them, as on mobile.
- The local copy is **not encrypted**; anyone with access to the OS user
  account can read it. Accepted under the "own computers only" premise;
  documented in SECURITY.md.

### Testing

- Shared storage/sync tests keep running in `packages/data` (node:sqlite).
- `web/`: Vitest for the wasm `SqlDb` adapter bridge, the tab lock and web
  services; Playwright E2E (roadmap decision) for sign-in → write entry →
  reload offline → sync, against the local Supabase stack.
- No new pgTAP tests (no schema change).

## Phases

| Phase | Scope | Done when |
| --- | --- | --- |
| W0 | `packages/data` move-only refactor | Mobile typecheck/lint/tests/Android bundle pass, no behavior change |
| W1 | Next app skeleton, tokens/fonts/i18n, CSP, auth screens + callback, wasm SQLite + tab lock, sync triggers, journal list, entry editor (create/edit/trash/favorite), settings (theme, language, sync now, sign out) | An entry written on web appears on the phone and vice versa; works offline after first load of the data |
| W2 | Calendar, search (local + server), tags, filters, trash screen, mood/emotions, mood history, sync issues screen | Parity with mobile M4/M6 screens |
| W3 | Attachments + photo viewer, export (download zip), delete account | Parity with M5/M7 (minus app lock) |
| W4 | Deployment (Vercel per roadmap), hosted redirect URLs, Playwright in CI | Owner can use it at a real URL |

"Start with the web version" = W0 then W1; the implementation plan covers
those two.

## Left to the builder

- Exact Next.js / Tiptap / sqlite-wasm versions (current stable at build time;
  check versioned docs).
- Worker message protocol details for the `SqlDb` bridge.
- Component structure inside `web/` (follow mobile's layering: routes are
  presentation only; data via repositories).
- Whether offline first load (app shell caching via a service worker) is in
  W1 or W4. Claude's call: W4. W1 works offline once the page is loaded;
  reloading offline needs the service worker.
