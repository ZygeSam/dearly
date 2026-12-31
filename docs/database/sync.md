# Database synchronization

The linked Supabase project is dearly-dev. Local schema storage is PGlite at .dearly-data/db. The configured development app uses hosted Supabase, so normal application requests use one database.

Use Node 24 with npm and an authenticated Supabase CLI session. Stop any process using the persistent PGlite directory before running these commands.

- Run npm run db:check to compare histories and public table names, RLS flags, column names, types, nullability, function signatures and security-definer flags against docs/database/manifest.json.
- Run npm run db:sync after reviewing every pending migration. This backs up local storage under .dearly-data, migrates it, rebuilds the export from a clean replay, checks local parity, previews pending migrations and applies them to the pinned production project. It then checks the hosted history and inventory. The push is non-interactive.
- If an operation fails, inspect the reported difference before retrying. The databases commit separately. Use forward migrations for corrections.

The comparison does not certify function bodies, individual policies, grants, indexes, constraints or application data. Never commit local backups. No live row replication is configured.
