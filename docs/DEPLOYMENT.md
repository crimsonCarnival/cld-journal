# Deployment

Status (2026-12-17): the hosted project has the first five migrations
(through `20261216035309`); `search_attachment_names` and `delete_account`
still need `db push`, so account deletion fails on the hosted project until
then. The web app is deployed on Vercel from `main`.

## Supabase (hosted)

CLI v3 targets the **local** stack by default. Hosted commands need
`--remote` and ask for confirmation.

1. Create a scoped personal access token. Avoid the browser `supabase login`
   for CI: it creates a full-access token.
2. Link the project and push migrations:

   ```powershell
   pnpm exec supabase link --project-ref <ref>
   ```

   ```powershell
   pnpm exec supabase db push --remote
   ```

   Review the plan before confirming. This changes the hosted database.

3. In the dashboard, set Auth → URL configuration → redirect URLs to
   `journal://**` and `https://cld-journal-web.vercel.app/**` (the web app's
   email links land on `/auth/callback`).
4. After creating your own account: Auth → disable new user signups (private
   registration).
5. Confirm Postgres major version 17 to match `supabase/config.jsonc`.

## Web (Vercel)

- **Project** `cld-journal-web`, connected to this GitHub repository with
  root directory `web` (`web/vercel.json` says Next.js). Every push to
  `main` deploys production at https://cld-journal-web.vercel.app; pull
  requests get preview deployments.
- **Environment variables**: only `NEXT_PUBLIC_SUPABASE_URL` and
  `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, the hosted project's public values
  (the same ones mobile ships). Never add the service-role key, the
  database password or any other secret to the Vercel project.
- **Before a web change that needs a migration reaches `main`**, push the
  migration to the hosted project (above). The web app has no server-side
  database access, so a missing migration shows up as failing RPCs in the
  browser.
- **Email links** (confirmation, password reset) only work on hosts in the
  Auth redirect list. Preview deployments use generated hostnames that are
  not in it, so sign up and password reset only work on production.

## Mobile (EAS)

`mobile/eas.json` defines development and preview internal builds and a
production store build. Each uses its corresponding EAS environment. The
development profile builds a standalone internal app. To use Metro with
custom native modules, install `expo-dev-client` and enable
`developmentClient` on that profile. Before cloud builds, confirm the app
identifiers, link the owner's EAS project, and set the public Supabase URL
and publishable key for each environment.
