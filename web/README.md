# web/

Next.js client for the journal, on the same Supabase backend as `mobile/`.
Design: [docs/superpowers/specs/2026-12-16-web-client-design.md](../docs/superpowers/specs/2026-12-16-web-client-design.md).

```powershell
Copy-Item .env.example .env.local   # then fill in the local stack's values
pnpm --filter web dev                # http://localhost:3000
```
