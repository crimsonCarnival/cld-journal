# ADR 0001 — Rich text editor strategy

- Status: **Proposed** (decision gate at the start of milestone 3)
- Date: 2026-12-09

## Context

Entries need headings, bold/italic/underline/strike, lists, blockquotes, links,
undo/redo, long documents, stable cursor and selection, and a toolbar usable
with the keyboard open (spec §10). The stored format must round-trip without
loss between the Expo app now and a Next.js + Tiptap web client later.

The format decision and the mobile rendering decision are separate:

- **Format:** Tiptap/ProseMirror JSON, versioned by
  `journal_entries.content_schema_version`. Decided. It is the native format of
  the web editor, so web needs no adapter, and it is structured (no HTML
  parsing, no script injection surface).
- **Mobile editor:** open, see the options below.

## Options

| Option                                                     | How                                                                    | Format fit                                           | Main risk                                                                             |
| ---------------------------------------------------------- | ---------------------------------------------------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------- |
| A. TenTap (`@10play/tentap-editor` 1.1.0)                  | Tiptap in a `react-native-webview`, RN bridge + keyboard-aware toolbar | Native Tiptap JSON                                   | WebView keyboard/cursor quirks on Android; custom extensions need a custom web bundle |
| B. Expo DOM components (`'use dom'`)                       | Run Tiptap React directly in a DOM component (WebView under the hood)  | Native Tiptap JSON; editor config shareable with web | Toolbar ↔ keyboard integration is ours to build; async prop bridge                    |
| C. Native rich text (e.g. Software Mansion enriched input) | Native text views                                                      | HTML/markdown, needs a lossy adapter                 | Round-trip loss; fails the "no loss" requirement                                      |
| D. Plain `TextInput` + Markdown                            | —                                                                      | Markdown                                             | Fails §10 (no WYSIWYG formatting)                                                     |

C and D are rejected because they cannot round-trip Tiptap JSON without loss.

## Recommendation

Start milestone 3 with a timeboxed spike (≈1 day) of **A (TenTap)** on a
physical Android phone, with **B** as the fallback. TenTap is built for exactly
the hard part (toolbar above the keyboard, bridge to editor commands). B wins
if TenTap's customization limits block us, because its Tiptap config can be
shared verbatim with the web client.

Pass/fail checklist for the spike (all on a real device):

1. Type 5,000+ words; no input lag, cursor never jumps.
2. Toolbar stays above the keyboard; formatting toggles reflect selection.
3. Long-press selection, copy/paste, autocorrect and IME (Spanish accents,
   dictation) work.
4. `getJSON()` → store → reload produces identical JSON (round-trip test).
5. TalkBack reads content; font scaling applies.
6. Works offline (editor bundle shipped in the app, no CDN).
7. Debounced autosave does not steal focus or reset the cursor.

## Security

Content is rendered in a WebView in options A and B. Mitigations, required
whichever option wins:

- Allowlist of node and mark types (shared in `@journal/core`); anything else
  is dropped on load and again on save, so only allowlisted content is ever
  stored. (Originally "rejected on save". Changed during the M3 spike: TenTap
  ships a prebuilt Tiptap bundle whose input rules can create nodes our
  toolbar does not offer, and rejecting would make autosave fail on content
  the user cannot see. The allowlist therefore matches that bundle, minus
  images.) Attribute values are validated too: heading levels, list starts,
  checkbox state, and colors limited to hex/`rgb()`.
- Link `href` limited to `http:`, `https:`, `mailto:`; opened externally,
  never inside the editor WebView.
- No remote content in the editor: images only from local files or our private
  bucket via signed URLs; `originWhitelist` restricted; JavaScript bridge
  limited to editor commands. Open item for the device spike: TenTap's bundle
  includes the image extension, so a pasted remote image is rendered (and
  fetched) inside the WebView before the save drops it. Verify on device and,
  if confirmed, ship a custom bundle without it or block remote loads.

## Consequences

- `content_text` (plain text for search and previews) is derived client-side
  from the JSON on save; the server does not parse ProseMirror.
- Option A or B both mean editor features beyond Tiptap's standard extensions
  cost extra work; we stay on standard extensions.
