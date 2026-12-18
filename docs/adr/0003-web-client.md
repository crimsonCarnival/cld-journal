# ADR 0003 — Web client

- Status: **Accepted, W0 and W1 implemented 2026-12-16.** Not deployed (W4).
- Date: 2026-12-16
- Design: [docs/superpowers/specs/2026-12-16-web-client-design.md](../superpowers/specs/2026-12-16-web-client-design.md)
- Supersedes: the "offline cache in IndexedDB (Dexie)" line of the old web roadmap

## Context

The owner wants a web version that looks and behaves like the phone app and
uses the same Supabase backend unchanged. It will only run on the owner's own
computers, so keeping a full offline copy of the journal in the browser is
acceptable.

Mobile already has the hard parts: a per-account SQLite cache, an outbox,
cursor-based pull, conflict records instead of last-write-wins, and a rich
text allowlist. Most of that code only needs a `SqlDb` (exec/run/all/first/
transaction/close).

## Decision

1. **Next.js App Router in `web/`**, Tailwind v4 with the same class names as
   mobile, colors from `@journal/design-tokens` as CSS variables.
2. **Shared `@journal/data` package.** Storage repositories, the sync engine,
   the syncer and auth helpers moved out of `mobile/` (W0, move-only). Both
   clients run the same code against their own `SqlDb`.
3. **SQLite in the browser.** `@sqlite.org/sqlite-wasm` with the
   `opfs-sahpool` VFS, in a dedicated worker. The page talks to it through a
   small message protocol; errors cross it as SQLite result codes only, never
   messages (which can quote journal text). This VFS needs no COOP/COEP
   headers.
4. **One tab per account.** The pool holds exclusive file handles, so a Web
   Lock per account decides which tab owns the database; another tab offers
   "Use this tab", which takes the lock over (`steal`).
5. **Editor: Tiptap with exactly the core allowlist.** Tiptap drops types it
   has no extension for, so the web schema registers every allowlisted node
   and mark and nothing else (tested both ways, plus a round trip of every
   type). Photos (ADR 0002) show as a placeholder that keeps the reference.
6. **Offline navigation.** Every signed-in path renders one client page that
   picks the screen from the URL; links use `history.pushState`. Router
   navigation would fetch from the server and fail offline.
7. **Auth** with `@supabase/ssr` cookies, PKCE email links through
   `/auth/callback`, and a per-request CSP nonce set in `src/proxy.ts`.

## Alternatives

- **Expo web from `mobile/`.** Most code reuse, but React Native Web's
  output does not feel like a web app, and the TenTap editor (a WebView
  bundle) does not run there.
- **IndexedDB with Dexie.** Would mean writing a second storage and sync
  implementation against a different data model, and keeping both correct.
- **Plain OPFS VFS.** Needs cross-origin isolation headers (COOP/COEP), which
  complicate loading fonts and Supabase from other origins.
- **BroadcastChannel to coordinate tabs.** A lock is simpler and survives a
  crashed tab (the browser releases it).

## Consequences

- The browser's copy is **not encrypted** (as on mobile without SQLCipher).
  Acceptable only because the web client runs on the owner's own computers;
  see SECURITY.md.
- Reloading while offline needs a service worker (planned for W4). In W1 the
  app works offline once loaded.
- Browsers without OPFS get an explanation instead of an in-memory database
  that would silently lose writes.
- Calendar, search, tags, filters, trash, mood and attachments come in W2–W3.
  Until then those entries' data is kept, just not editable on web.
