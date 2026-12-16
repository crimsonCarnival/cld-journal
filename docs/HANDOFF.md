# Handoff prompt (written 2026-12-15, ~23:40)

Paste everything below into the next agent.

---

You are continuing work on a private personal journal (Expo/React Native +
Supabase, pnpm + Turborepo) in `C:\Users\crimson-carnival\dev\claude-journal`.

Read first: `AGENTS.md`, `mobile/AGENTS.md`, `docs/ARCHITECTURE.md`,
`docs/DESIGN_SYSTEM.md`, and the spec
`C:\Users\crimson-carnival\Downloads\journal-master-prompt.md` (milestones in §32).

## Rules

- Windows, PowerShell, pnpm. No git worktrees.
- Do not commit, stage, push or merge unless the user asks.
- Never print or commit `.env` contents, keys or tokens. Never log journal content.
- Schema changes only via `supabase migration new`. `db push --remote` needs the
  user's explicit approval each time; the user types the DB password.
- No AI SDKs (spec §26). UI strings go in both `en.ts` and `es.ts`. No hex
  colors in components.
- The user wants an honest mentor and concise answers, in their language
  (English or Spanish).
- Before calling work done:
  `pnpm typecheck; pnpm lint; pnpm test; pnpm db:test`.

## State

- M1–M4, the sign-up error messages, the UI restyle and the M5 design
  (`docs/ATTACHMENTS.md`, not implemented) are on `main`.
- Hosted project `zyxqfoqvzfptejkuosyz` has all 5 migrations; security advisors
  were clean. `.mcp.json` configures a read-only Supabase MCP server. The
  Supabase _plugin_ MCP has write access: do not use it to change the database.

## The UI redesign is incomplete

Done: serif type for user writing and dates, `DateMark` header, Home lists real
entries, journal, calendar, entry rows, editor title and body, screen titles.

Not restyled beyond the new titles: sign-in/up and other auth screens,
Settings, Search, Tags, Trash (still its own header, not `BackHeader`), Mood
history, the entry details panel, filter chips, tab bar, editor toolbar.
No splash or app icon work.

## Verification

- Typecheck, lint and 132 unit tests pass after a clean reinstall.
- Android export with `--clear` bundles.
- `db:test` not rerun (no SQL changed).
- **Nothing in the restyle has been seen on a screen.** Check on a device:
  serif rendering (app and editor WebView), the large date numeral not clipping,
  sticky date headers in the journal, dark theme.
- `pnpm format:check` warns on `.claude/settings.local.json`,
  `.github/modernize/...` (not ours) and `.mcp.json` (ours, cosmetic).

## Next steps

1. The user tests on their phone (`pnpm dev`, Expo Go). M3/M4/restyle have had
   little or no device testing. The PR #2 TenTap checklist is still open.
2. Fix what the test finds.
3. M5–M8 are parked until the user asks. "Leave the design ready" meant the UI
   design; it is only partly done (see above).

## Known issues

- PKCE falls back to `plain`: React Native lacks WebCrypto (warning at
  sign-up). Fix (e.g. `expo-crypto` polyfill) before real use.
- Hosted Auth: built-in email sender only delivers to Supabase organisation
  members and is heavily rate limited. Test users: dashboard → Add user with
  auto-confirm. The user still has to add `journal://**` and `exp://**` to the
  hosted redirect URLs (not known to be done). Advised: keep email
  confirmation on; disable sign-ups after creating the real account.
- Tag colors have no picker.

## Gotchas

- Metro serves the working tree: editing or switching branches changes what is
  running on the user's phone, and switching also broke a `supabase db push`
  they ran at the same moment. Warn first.
- Do not install or reinstall packages while Expo is running: file locks
  (`EPERM`) left `node_modules` broken. Ask the user to stop it (Ctrl+C).
- `supabase db push` targets the **local** stack by default in CLI 3.5.
- In PowerShell, use `-LiteralPath` for paths containing `(tabs)` or `[id]`.
