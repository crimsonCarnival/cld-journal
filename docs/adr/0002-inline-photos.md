# ADR 0002 — Photos inside the entry text

- Status: **Accepted, implemented 2026-12-16, not yet tested on a device.** The device
  checks in sections 3 and Consequences are still open.
- Date: 2026-12-16
- Amends: [ADR 0001](0001-rich-text-editor.md), section "Security" (allowlist minus images)
- Design: "Option D" on the editor redesign canvas; photo and PDF viewers on the same canvas

## Context

Attachments (M5) live in a strip outside the text. People want to place a
photo where it belongs in what they wrote, as in a word processor. ADR 0001
removed `image` from the content allowlist because a pasted image can point at
a remote URL that the editor WebView would fetch (tracking, IP leak), and
deferred images to "local files or our private bucket".

PDFs and other files stay in the strip. An inline file card needs a node that
TenTap's prebuilt bundle does not have, so it would mean building and
maintaining our own editor bundle. Not decided here.

## Decision

### 1. Stored form: a reference, never a URL

The standard Tiptap `image` node, which TenTap's bundle already includes, so no
custom bundle is needed:

```json
{ "type": "image", "attrs": { "src": "attachment:<uuid>", "alt": "IMG_2041.jpg" } }
```

- `normalizeDoc`/`sanitizeDoc` in `@journal/core` allow `image` only when
  `src` matches `^attachment:[0-9a-f-]{36}$`. Any other `src` (`https:`,
  `data:`, `file:`) is dropped, as today. `alt` is trimmed to 200 characters;
  `title`, `width`, `height` are dropped.
- Block-level only (Tiptap's default `inline: false`): a photo is its own
  paragraph-sized block, never mid-line. Simpler to edit on a small screen.
- The attachment row (`public.attachments`) stays the source of truth for the
  file. The node only points at it.

### 2. Rendering: the WebView never gets file access

On load, each `attachment:<id>` becomes a `data:` URI of a **display copy**
(longest edge 1280 px, JPEG, made on import with `expo-image-manipulator` and
cached locally as `<id>.display.jpg`), and the id moves to `title` so it
travels with the node through undo, cut and paste. On save, `src` is rebuilt
from `title` before sanitizing, and the `data:` URI is discarded.

A node whose `title` is missing or malformed after an edit is dropped and
counted in `droppedContent`, like any other invalid node.

Rejected: `allowFileAccess` / `allowingReadAccessToURL`. Android cannot scope
file access to one folder, and it would weaken the "no remote or local loads
in the editor" rule for every entry.

### 3. Remote loads are blocked, not just dropped on save

Allowing `image` re-opens ADR 0001's open item: a pasted remote image is
fetched before the save drops it. The editor page gets a
Content-Security-Policy of `img-src data:` only, added by the script injected
when the editor becomes ready (`mobile/src/lib/selection-menu.ts`). Only
`img-src`: a full `default-src 'none'` policy would also have to allow
TenTap's own scripts and the remote fonts, and get that right without a
device to test on. The stored first content holds no remote images (it is
sanitized), so injecting after load is enough. Device check still open: a
pasted `https:` image must make **no** network request (checked with a proxy).

### 4. Ownership and deletion

| Action                                 | Result                                                                                                                                       |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Remove the photo from the text         | The node goes; the file stays in the strip. Undo is always safe                                                                              |
| Remove the file from the strip         | Delete the row (existing path), then remove every node pointing at it and save. Two steps, not one transaction: the editor holds the content |
| Node arrives before its attachment row | Placeholder "Photo not on this device yet"; download on demand, as the strip does today                                                      |
| Node points at a missing row           | Placeholder; the node is **kept**. Locally a deleted row and a row that has not synced yet look the same, so dropping it could lose a photo  |
| Entry moved to trash / restored        | Unchanged: rows and nodes move together                                                                                                      |

### 5. Old clients must not destroy photos

`content_schema_version` is written today but never checked when reading. An
app without this ADR would drop the `image` nodes on load and again on its
next save, deleting the photos from the entry on every device after sync.

- `CONTENT_SCHEMA_VERSION` becomes **2** for any entry that contains an
  `image` node (entries without one stay at 1, so old clients still edit them).
- **Ships first, in a release before inline photos:** a client opens an entry
  whose version is above its own read-only, with a "Update the app to edit this
  entry" notice, and never writes it.

### 6. Derived data

- `content_text` (search, previews): images add nothing. Filenames are already
  searchable through the attachment filename search.
- Export (`@journal/core` `export.ts`): an inline photo becomes
  `[Photo: <alt>]` in text formats, and the file is listed with the
  attachments as today.
- Web client: same node; `src` resolves to a short-lived signed URL from the
  private bucket, under the same CSP.

## Consequences

- No custom TenTap bundle. The cost is in `@journal/core` (sanitizer and
  tests), the editor's load/save mapping, the version gate, and the deletion
  transaction.
- Every autosave sends the document through the bridge with its `data:` URIs
  (≈150–300 KB per display copy). **Spike gate:** with 10 photos in an entry,
  `getJSON()` plus save must stay under 150 ms on a mid-range Android phone. If
  it does not, revisit section 2 before building.
- Display copies take local space (≈200 KB per photo); they are a cache and can
  be rebuilt from the original.
- New pgTAP tests are not needed: nothing changes on the server schema. New
  core tests: allowlist accepts `attachment:` refs only; round-trip
  load → save keeps the reference; dropped-node counting.

## Open questions for the owner

1. Removing a photo from the text keeps the file (decided above for undo
   safety). If people expect it to delete the file, add a grace period instead.
2. Should a photo carry a caption (a paragraph under it) or is `alt` enough?
3. Phase 2 (inline PDF cards, own editor bundle): only if phase 1 is used.
