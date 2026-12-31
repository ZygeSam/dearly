# Moving Dearly between databases

Run `npm run schema:export` in Dearly after changing migrations. It replays the SQL files against a new in-memory PGlite database with local auth shims. It reads no hosted records. Review the generated diff alongside the migration.

## What you can use now

* `manifest.json` inventories application tables and columns, constraints, indexes, RLS settings and policies, trigger definitions and function signatures. The migration files remain the source for function bodies and grants. Supabase Auth users, storage objects, keys and live data are excluded.
* The four `*-stage.sql` files create empty landing tables for transfer rehearsals. Run only in a new, restricted staging schema. These files omit keys, checks, identity generators, defaults, application privileges, indexes, triggers and functions. Using them as an application database would lose data integrity and access controls.
* The PostgreSQL staging file is executed in the automated PGlite test. Validate the other three files with the actual target version before loading data. No migration of live customer data has taken place.
* For PostgreSQL to PostgreSQL, start with `scripts/database-transfer.mjs` and the transfer notes in `docs/phase2b-providers.md`. Its count check alone cannot verify values or ownership.

## Choosing a destination

| Destination | Work before switching |
| --- | --- |
| Independent PostgreSQL | Preserve PostgreSQL functions, UUIDs, JSONB, partial indexes and RLS. Map auth.users references and the anon, authenticated and service roles. Implement the database port using a pooled driver or a compatible RPC service. Replace the Supabase identity adapter separately. |
| MySQL | Store UUIDs canonically, normalise time to UTC, use utf8mb4 and case-sensitive comparisons for opaque references. Replace partial unique indexes with tested generated keys or equivalent transactional constraints. |
| SQL Server | Use uniqueidentifier and datetimeoffset. Validate JSON text. Review filtered indexes and nullable unique keys. Preserve case sensitivity for exact identifiers. |
| Oracle | Validate JSON CLOBs, timezone handling, key lengths and the distinction between empty strings and NULL. Preserve empty text with an explicit encoding when needed. Review function-based unique indexes. |

## Rehearsal and cutover

1. Inventory all identities including guests and claimed accounts. Preserve UUIDs, owner mappings, link hashes and existing expiries. Never export auth secrets to CSV. Plan a verified identity transition and a session renewal if a provider changes.
2. Back up and restore in isolation. Reconcile migration versions and schema definitions. Record a consistent source snapshot and the cutoff for late webhooks.
3. Load parent rows before dependent rows. Transport UUIDs as strings, timestamps as UTC with microseconds, JSON as UTF-8 and monetary amounts as integer minor units. Avoid JavaScript numbers for big integers outside the safe range. Reconcile exact values, foreign keys and status totals by currency and owner.
4. Port the operations behind `src/shared/application/database.ts`, including owner-scoped orders and profiles. Translate each routine listed in the manifest or move it into a transactional repository. Reproduce the access boundaries and affected-row checks enforced by PostgreSQL. Use separate adapter tests for simultaneous purchases, allowance spending, promo expiry, refunds and duplicate webhook deliveries.
5. Compare anonymous reads, member isolation, expiry, link revocation, mail delivery leases, account claims, order snapshots, points and audit events. Rehearse with synthetic fixtures before any customer data. Prevent duplicate external deliveries during parallel testing.
6. Pause writes and workers for the final delta. Reconcile again before switching. Keep the previous source read-only and maintain a verified rollback plan for writes accepted after cutover. Resume one set of workers only.

No runtime database driver is switched by the export command. Database migration history and catalogue data are separate. Keep test product prices out of live catalogues.
