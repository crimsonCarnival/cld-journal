# Attachments (milestone 5)

Status: **implemented, not yet tested on a device** (2026-12-16). Spec §17.
Steps 1–5 of the build order are done; step 6 (device test) is open, and the
server migration `20261216131909_search_attachment_names` is applied locally
only (`db push` needs the owner's approval).

## Already in place

- `public.attachments` (metadata, RLS, composite FK to the entry) and the
  private `attachments` bucket (25 MiB limit, MIME allowlist, owner-folder
  policies). Both are deployed.
- The local `attachments` table, pull/apply and tombstone handling.
- Object names are `<user_id>/<attachment_id>/<filename>`.

## Scope

Photo library, camera and documents; list with previews under the entry;
open, remove, retry; works offline; "has attachments" filter and filename
search (deferred from M4).

Not in scope: images inside the rich text (ADR 0001 keeps remote content out
of the editor), video, audio.

## Decisions

| Topic       | Decision                                             | Reason                                                                                                                                                     |
| ----------- | ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Upload path | A queue separate from the sync outbox                | The outbox is strict FIFO; a large upload failing on a bad network would block all text from syncing                                                       |
| Ordering    | Upload bytes first, then enqueue the metadata insert | The server never has a row pointing at a missing object                                                                                                    |
| Photos      | Keep originals, no recompression                     | **Assumption.** Compression can be added later; discarded originals cannot be recovered. Spec §17 asks for optimization: revisit                           |
| Metadata    | JPEG, PNG and WebP lose EXIF, XMP and IPTC on import | Location must not leave the device. Done byte-level in `@journal/core` (`stripImageMetadata`): lossless, no native module. JPEG keeps only its orientation |
| Progress    | Per-file state (queued, uploading, failed), no bytes | `supabase-js` uploads report no progress. A byte-level bar needs a signed upload URL plus an `expo-file-system` upload task                                |
| Removal     | Hard delete the row, queue deletion of the object    | Server cascades remove rows, never storage objects                                                                                                         |

## Dependencies

Only `expo-file-system` (in Expo Go). Its SDK 58 `File` API also covers the
system file picker (`File.pickFileAsync`) and opening a file (`preview`), so
`expo-document-picker` and `expo-sharing` are not needed.

`expo-local-authentication` is installed (app lock).

`expo-image-picker` (photo library grid, camera) and `expo-image-manipulator`
are **not installed**: pnpm fails with `EPERM` renaming their unpacked
folders on this machine (2026-12-16), every time, on those packages. Photos are picked through the system file picker meanwhile. Install
them with Metro stopped, one at a time:
`pnpm add <pkg>@<version from expo/bundledNativeModules.json> --network-concurrency 1 --child-concurrency 1`.

## Local schema (migration 3)

```sql
-- Device-only state; never synced.
CREATE TABLE attachment_files (
  attachment_id TEXT PRIMARY KEY,
  local_name TEXT,                 -- NULL until downloaded
  upload_state TEXT NOT NULL,      -- 'pending' | 'uploaded'
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at INTEGER NOT NULL DEFAULT 0,
  last_error TEXT                  -- 'retry' | 'rejected', never server text
);
CREATE TABLE storage_deletions (
  storage_path TEXT PRIMARY KEY,
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at INTEGER NOT NULL DEFAULT 0
);
```

Migration 2 (search) must stay as shipped. Migration 3 drops and recreates the
FTS triggers so filenames are indexed, then reindexes; add triggers on
`attachments` too.

## Flow

**Add.** Validate type and size on the device (mirror the bucket rules in
`@journal/core`). Copy the file to `<documents>/attachments/<userId>/`, never
keep a picker's temporary URI. In one transaction insert the `attachments` row
and an `attachment_files` row (`pending`). A blank entry is created first, as
tags already do.

**Upload** (the first sync step, before push, so the row inserts it queues
go out in the same sync; the entry's own insert is already ahead of them in
the FIFO outbox). For each due pending file:
upload with `upsert: true` (safe to repeat after a crash), then in one
transaction mark it `uploaded` and enqueue the row insert. Failures use
`classifyStorageError` (401, 408, 429, 5xx and no response retry; other 4xx
park the file as `failed` until the user taps it) and `retryDelayMs`; a
failed file never stops the others. Storage deletions run after push.

**Download.** On demand, for files added on another device: authenticated
download into the same folder. Show a placeholder until then.

**Remove.** Pending file: delete the row and the local file, nothing to tell
the server. Uploaded: enqueue the row delete, add to `storage_deletions`,
delete the local file.

**Delete forever** (trash) queues the same cleanup for every attachment of the
entry. Trashing alone keeps them. Local copies of removed rows are deleted by
a sweep when the account's data opens.

## Must not be missed

- `unsyncedCount` includes pending uploads and deletions, or sign-out will
  silently discard them.
- `signOutAndWipe` also deletes the account's attachment folder.
- Storage path filenames are sanitized to `[A-Za-z0-9._-]`; the raw name stays
  in `original_filename`.
- Never log filenames, paths or file contents.

## Server changes

One migration replacing `search_entries()` so it also matches
`original_filename`, with pgTAP cases for two accounts. No table changes.

## Known gaps

- HEIC/HEIF photos are refused on import: their metadata (location included)
  can only be removed by re-encoding, and `expo-image-manipulator` does not
  install yet. iPhones save HEIC by default (Settings > Camera > Formats >
  Most Compatible saves JPEG). Convert to JPEG with the manipulator once it
  installs, then accept HEIC again.
- GIF is accepted unchanged. GIF has no EXIF, but an XMP application block
  could carry location; rare in practice, not stripped.
- No camera capture and no photo-grid picker until `expo-image-picker`
  installs (see Dependencies).
- No upload progress, only per-file state.

- Deleting an account must also delete its storage objects (M7).
- Objects orphaned by a device that never syncs again stay in the bucket. A
  server-side sweep can be added if it matters.

## Build order

1. Core validation and filename rules, with tests.
2. Local schema and attachment repository, with tests.
3. Upload/deletion queue against a fake API, with tests (crash, retry,
   rejection, offline).
4. Pickers and entry UI, open/share, download.
5. Filter, filename search, server migration.
6. Device test: airplane mode, kill the app mid-upload, second device.

# Later milestones (not designed yet)

- **M6 reliability:** conflict resolution UI, UI for rejected ops, two-device
  test harness, revision snapshots. See `SYNCHRONIZATION.md`, "Known limits".
- **M7 privacy:** app lock and biometrics, local data protection, exports,
  account deletion (including storage).
- **M8 QA:** accessibility, performance, security review, EAS production
  config. Also PKCE currently falls back to `plain` because React Native lacks
  WebCrypto; fix this before real use, not at M8.
