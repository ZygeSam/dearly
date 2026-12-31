# Dearly operations through migration 027

## Database and failure recovery

Use npm run db:check after every database change. See [the synchronization guide](database/sync.md). The December 25 check matched 27 versions, 68 public tables, 468 columns and 73 function signatures. Direct pooler access on port 5432 failed on this machine. The authenticated management API allowed a rollback rehearsal and a transactional apply of 027 with its history entry. The standard push still requires database connectivity. Never mark an unapplied migration as applied to clear a difference.

The server retries only eligible REST reads once for a transport error or HTTP 502, 503 or 504. A write with a missing response has an unknown outcome. Recheck its existing reference before initiating another purchase. Restart long-lived development workers after updating the cached Supabase client.

## Financial review

Open Business reports with allowlisted MFA credentials. Finance and super admins can use Financial period and Paystack settlements. Choose an inclusive UTC range and one currency. Sales refer to external orders. Revenue estimates include direct orders and credit consumption. Compare the period view with the lifetime report only after accounting for timing and depreciation. Costs are treated as paid. The 30-day projection uses average daily sales. Neither projection nor recorded bank references confirm bank balances.

1. Select orders by their creation dates. Use at most 1,000 local orders. Normalize up to 5,000 settlement rows to the header below. Use integer minor units, preserve transaction IDs as text and remove thousands separators. Include only the matching cohort. Keep statements private.
2. Import the file in the browser. Investigate missing references, duplicates, ID or currency discrepancies, gross amounts and net proceeds. A matched row checks arithmetic and order identity. Check actual transfers against the bank separately.
3. Use the existing payment verification action to recheck an order with the gateway. Importing a file never posts wallet credits. Confirm a single paid order and the expected wallet movement. Investigate refunds separately.
4. Review ambassador holds and redemption before approving payout requests. Record a unique bank reference only after external confirmation. Approval does not move money.

```csv
reference,transaction_id,currency,gross_minor,fees_minor,net_minor
```

Super admins manage XP rules, daily limits, challenges and commission settings in Rules & audit. Review changes in the audit log. Customers & activity ranks up to 50 pseudonymous customers by paid order frequency and then value. Analytics counts cover the date range across currencies. Exports include CSV, Excel XML and print to PDF.

## Delivery and analytics

Use a trusted scheduler for POST /api/jobs with a bearer JOBS_SECRET of at least 32 characters. This runs delivery and cleanup jobs as well as referral maturity. Never use the live endpoint for a smoke test. Alert on 503 and inspect mail.statusUnavailable. Check Resend read access via RESEND_STATUS_API_KEY if a send-only key receives 401. An accepted message, an inbox delivery and an image load are separate observations. Delivery polling keeps the original provider ID.

Members can opt into push and test from their device. Real registration requires a working browser push service, configured VAPID keys and a secure context. Offline and privacy tests do not establish provider delivery. Calendar reminders are imported by the member and contain no private letter link. Reimport after changing expiry. The dashboard rechecks the seven-day window each minute. This does not schedule server email or push reminders.

ANALYTICS_ENABLED controls anonymous event intake. Keep off in isolated tests. Verify approved production configuration separately. Check a known event against Customers & activity for its UTC day. Do not put names, addresses or letter content in analytics.

## Verification scope

Run npm test -- --maxWorkers=1 and npm run test:e2e -- tests/e2e/reveal-outage.spec.ts tests/e2e/wallet.spec.ts tests/e2e/local-load.spec.ts in isolation. The development load check uses 32 warm requests, four readers and loopback only. The production build intentionally rejects PGlite. Run npm run test:pwa after building for the service worker checks.

The recovery test restores a synthetic PGlite dump and compares financial records. It uses concurrent application calls over one embedded engine. Independent Postgres sessions, remote backup restoration into an isolated project, recovery time and data loss measurements remain release checks. Never overwrite production to rehearse recovery.

The schema manifest and database-specific staging DDL provide a starting point for PostgreSQL, MySQL, SQL Server and Oracle. Before cutover, port stored procedures, RLS, auth integration, constraints and triggers. Compare row counts, ledger totals, idempotency and role isolation on the destination. Keep the source available until rollback has been rehearsed.
