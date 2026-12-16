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
- Do not commit, stage, push or merge unless the user asks. A yes covers that
  batch of work only, not the next one.
- Never print or commit `.env` contents, keys or tokens. Never log journal content.
- Schema changes only via `supabase migration new`. `db push --remote` needs the
  user's explicit approval each time; the user types the DB password.
- No AI SDKs (spec §26). UI strings go in both `en.ts` and `es.ts`. No hex
  colors in components.
- The user wants an honest mentor and concise answers, in their language
  (English or Spanish). Push back on bad ideas and say why.

## Quality bar

**Scope**

- Do what was asked. If the request is ambiguous ("design" meant visual design,
  not a design document), state your reading before building on it.
- Smallest change that fully solves it, following existing patterns. No new
  abstraction without real duplication or complexity behind it.
- Keep features, fixes and docs in separate conventional commits. Stage named
  paths, never `git add .`.

**Evidence**

- Run `pnpm typecheck; pnpm lint; pnpm test`, plus `pnpm db:test` (needs
  Docker) when SQL changes. UI or config changes also need an Android export:
  from `mobile/`, `pnpm exec expo export --platform android --output-dir <temp dir> --clear`.
- Read exit codes and whole failures. Filtering output once hid an ESLint crash
  (exit 2), which looked like "no errors".
- New logic in tested modules gets tests. Never skip or weaken one.
- "Passes checks" is not "works". For anything visible or device-dependent, say
  plainly that it has not been seen on a screen until someone has seen it.
- Read the current docs for the pinned version before using an Expo or
  Supabase API.

**Reporting**

- Lead with the answer. Say what is done, what is not, and what you did not
  verify. A partial job is called partial, listing what is left.
- Own mistakes directly and say what state they left behind.
- Separate what you observed from what you infer.

**Definition of done:** the request is met, the checks above pass, both
languages and both themes are covered, touch targets are at least 48, contrast
tests pass, affected docs are updated, and the user knows what still needs a
human to check.

## State

- M1–M4, the sign-up error messages, the UI restyle and the M5 design
  (`docs/ATTACHMENTS.md`, not implemented) are on `main`.
- Hosted project `zyxqfoqvzfptejkuosyz` has all 5 migrations; security advisors
  were clean. `.mcp.json` configures a read-only Supabase MCP server. The
  Supabase _plugin_ MCP has write access: do not use it to change the database.

## UI redesign

All screens are restyled. Both passes are on `main`.

Out of scope so far: app icon and splash screen.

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

M5–M8 were implemented on 2026-12-16 (uncommitted on `main`, mixed with the
Quiet glass restyle and another agent's changes; split commits by concern).
None of it has run on a device yet.

1. **Install the blocked packages.** Every new package fails with
   `ERR_PNPM_EPERM` renaming its unpacked folder (VS Code and Codex were
   running; a file watcher or the Codex sandbox is the likely cause). With
   them closed, one at a time, versions from
   `expo/bundledNativeModules.json`:
   `pnpm add <pkg>@<version> --network-concurrency 1 --child-concurrency 1`
   for `expo-local-authentication` (then replace the body of
   `services/device-auth.ts` with the package and add its config plugin with
   a Face ID string), `expo-image-picker`, `expo-image-manipulator` (HEIC
   location stripping) and `expo-sharing` (optional).
2. **Device test** in Expo Go: attachments (add photo and PDF, airplane mode,
   kill mid-upload, open on a second device), sync problems screen (edit one
   entry on two devices offline), app lock (cold start, 30 s background, app
   switcher), export to a folder, account deletion with a throwaway account.
3. **Hosted database:** two migrations are applied locally only:
   `20261216131909_search_attachment_names` and
   `20261216140629_delete_account`. `db push` needs the owner's approval.
4. **Builds (owner decisions):** bundle identifier / package name, EAS
   account (`eas init`), `eas.json` profiles, `expo-dev-client`, then
   SQLCipher (docs/SECURITY.md).

## Known issues

- HEIC photos keep location metadata; JPEG/PNG/WebP are stripped
  (docs/ATTACHMENTS.md).
- Hosted Auth: built-in email sender only delivers to Supabase organisation
  members and is heavily rate limited. Test users: dashboard → Add user with
  auto-confirm. The user still has to add `journal://**` and `exp://**` to the
  hosted redirect URLs (not known to be done). Advised: keep email
  confirmation on; disable sign-ups after creating the real account.
- Tag colors have no picker.
- Lint: 6 `import/no-duplicates` warnings in screens from the other agent.

## Gotchas

- Merging the M3 PR skipped the phone test it asked for. If a PR says a check is
  pending, say so again before merging it.
- Metro serves the working tree: editing or switching branches changes what is
  running on the user's phone, and switching also broke a `supabase db push`
  they ran at the same moment. Warn first.
- Do not install or reinstall packages while Expo is running: file locks
  (`EPERM`) left `node_modules` broken. Ask the user to stop it (Ctrl+C).
- `supabase db push` targets the **local** stack by default in CLI 3.5.
- In PowerShell, use `-LiteralPath` for paths containing `(tabs)` or `[id]`.
