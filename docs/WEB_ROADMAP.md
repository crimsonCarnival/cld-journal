# Web client roadmap

Design: [ADR 0003](adr/0003-web-client.md) and the
[web client spec](superpowers/specs/2026-12-16-web-client-design.md).

| Phase | Scope                                                                                                                                                          | Status                 |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| W0    | `packages/data`: storage and sync moved out of `mobile/` (move-only)                                                                                           | Done                   |
| W1    | Next.js app, tokens/fonts/i18n, CSP, auth + email callback, SQLite in OPFS + tab lock, sync, home, journal list, editor (create/edit/trash/favorite), settings | Done, local stack only |
| W2    | Calendar, search, tags, filters, trash screen, mood/emotions, mood history, sync issues                                                                        | Done                   |
| W3    | Attachments and photo viewer, export, delete account                                                                                                           | Done                   |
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

## Attachments on web (W3, first part)

- **Files** live in OPFS at `attachments/<userId>/<attachmentId><ext>`, next to
  the database's own pool folder (`web/src/storage/attachment-files.ts`).
  Explicit sign-out deletes the folder before the session ends; a stray file
  left by a crash is swept when the account opens.
- **Upload and deletion** use the shared queue (`uploadPending`,
  `deleteRemoved`) through a browser `FileApi` (`web/src/data/supabase-file-api.ts`).
- **Metadata**: JPEG, PNG and WebP go through `stripImageMetadata` before they
  are stored; a photo that cannot be cleaned is refused. HEIC is refused,
  because browsers cannot convert it.
- **Display**: photos are shown only from local copies through `blob:` URLs
  (`web/src/data/local-files.ts`). A file added on another device is downloaded
  on first view. The inline photo node view never sets any other `src`.
- **UI**: the toolbar's Add button opens "Photo in the text", "Add photo" and
  "Add a file". Files show as thumbnails under the title; photos open in a
  viewer with Download and Remove. Removing a file drops its inline photos.
- The "With files" filter and delete forever from the trash (which sweeps
  local copies no entry references) came with W2.

## Offline reload (W4)

- `web/public/sw.js`, registered in production builds only
  (`web/src/components/service-worker.tsx`). Page loads go to the network
  first and fall back to the cached copy of that URL, or to any cached app
  page (every signed-in path is the same page, routed on the client).
  `/_next/static` files are cached first. Guest screens and `/auth/*` are
  never cached; Supabase and other origins always go to the network.
- Explicit sign-out and account deletion drop the cached pages. Bump
  `VERSION` in `sw.js` to drop every cache.
- `/sw.js` is left out of the proxy matcher, which would otherwise redirect
  a signed-out visitor's registration to `/sign-in`.

## Export and account deletion (W3, second part)

- **Routes**: `/settings/export` and `/settings/delete-account`, under a
  "Privacy and data" section in Settings (mobile's, without the app lock).
- **Export** is one zip download, `journal-export-YYYY-MM-DD.zip`, holding
  mobile's layout: `journal.json`, `journal.md` and
  `files/<attachmentId><ext>`. The user picks a password (8+ characters,
  typed twice) and every entry is AES-256 encrypted with `@zip.js/zip.js`
  (`web/src/settings/export-zip.ts`), built in memory. Windows Explorer and
  macOS Finder cannot open AES zips; the screen points to 7-Zip, Keka or
  The Unarchiver. Files this browser never downloaded are left out and
  counted, as on mobile.
- **Delete account** shares the server steps with mobile
  (`deleteAccountOnServer` in `@journal/data`). Only once the account is
  deleted does `deleteAccountAndWipe` remove this browser's database and
  files, then end the session.

## Journal lock (after W3)

- **Route**: `/settings/lock`, the first row of "Privacy and data".
- Web's version of mobile's app lock: a passcode, optionally fingerprint or
  face (WebAuthn platform authenticator), on load and after 30 seconds away.
  Per browser; hides but does not encrypt. Details and limits in
  [SECURITY.md](SECURITY.md), "Journal lock on web".

## W2: organizing and reflecting

- **Routes**: `/calendar`, `/search`, and the settings sub-screens
  `/settings/tags`, `/settings/trash`, `/settings/mood-history` and
  `/settings/sync-issues`. `/entry/new?date=YYYY-MM-DD` starts an entry on a
  calendar day (noon there if the day is not today).
- **Editor details**: the header's mood button opens mood, emotions and tags,
  stored with the shared `setEntryEmotions` / `setEntryTags`.
- **Filters**: period, mood, favorites (search only), with files and tags; the
  journal list and search share `web/src/lib/filters.ts` (ported from mobile).
- **Search is local only**, like mobile: `searchEntries` over the offline
  cache, so it works offline and never sends a query to the server.
- **Sync problems**: conflicts and refused changes, with the same choices as
  mobile. Settings shows a row with the count when there is something to review.
