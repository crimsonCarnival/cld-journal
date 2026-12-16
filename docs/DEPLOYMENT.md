# Deployment

Status: not deployed. Nothing here has been run against a hosted project yet.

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
   `journal://**`.
4. After creating your own account: Auth → disable new user signups (private
   registration).
5. Confirm Postgres major version 17 to match `supabase/config.jsonc`.

## Mobile (EAS)

`mobile/eas.json` defines development and preview internal builds and a
production store build. Each uses its corresponding EAS environment. The
development profile builds a standalone internal app. To use Metro with
custom native modules, install `expo-dev-client` and enable
`developmentClient` on that profile. Before cloud builds, confirm the app
identifiers, link the owner's EAS project, and set the public Supabase URL
and publishable key for each environment.
