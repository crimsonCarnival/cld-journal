# Testing

| Layer                             | Tool                         | Location                      | Status       |
| --------------------------------- | ---------------------------- | ----------------------------- | ------------ |
| Unit (shared logic)               | Vitest                       | `packages/*/src/**/*.test.ts` | Active       |
| Database / RLS / storage policies | pgTAP (`supabase test db`)   | `supabase/tests/database/`    | Active       |
| Mobile components                 | React Native Testing Library | `mobile/`                     | Milestone 2+ |
| Mobile E2E                        | Maestro                      | `mobile/.maestro/`            | Milestone 8  |

## Current coverage

- `core`: timezone/local-date derivation (DST, half-hour and +14 offsets),
  date validation, tag cleaning and normalization.
- `design-tokens`: WCAG contrast of every text/background pair in both themes.
- `i18n`: language resolution, every mood/emotion key labelled in both
  languages, pluralization.
- `supabase`: two-account RLS, composite-FK isolation, storage folder
  isolation, anon lockout, server-controlled columns.

TypeScript also enforces that `es` has exactly the same keys as `en` (the
`Resource` type), and that every `t('…')` key exists (`mobile/src/i18n/i18next.d.ts`).

## Rules

- Synthetic fixtures only. Never use real journal text in tests.
- Database tests run inside a transaction and roll back.
