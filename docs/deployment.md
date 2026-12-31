# Dearly v2 deployment (staging first)

## 1. Provision isolated staging

Select a region and Node-compatible Next.js host near an owner-approved Supabase region. Use a separate Supabase project for development/staging and production, separate credentials, least-privilege operators, verified backups and restore drills. No real letters or payments in staging.

Apply in order:

1. `supabase/migrations/202612160001_mvp.sql` (skip if already applied).
2. `supabase/migrations/202612220002_v2_foundation.sql`.
3. `supabase/migrations/202612230003_link_expiry.sql` (seconds-based publication, additive).

Run via the Supabase migration ledger/CLI; do not rerun an applied migration. Validate existing ownership rows before making the new XOR constraint fully validated. Review legacy product rows, which remain inactive in the new catalogue unless explicitly mapped to a price book. No production prices or market are seeded.

For the currently approved test policy, set `LETTER_LINK_EXPIRY=7d` on every staging app instance. Use shorter values such as `5s` or `15m` only for synthetic expiry testing; all instances of one environment must use the same value. The production policy must be explicitly approved before use. The v3 RPC validates the duration and calculates/snapshots the absolute expiry in PostgreSQL; the legacy policy row still supplies the maximum message length. Existing published links are not retroactively shortened or extended. Old v2 binaries do not understand sub-day policy; pause writes during rollback to an old binary or use a forward fix. No scheduled content purge. Manual deletion redacts content and revokes access; backup purge is separate.

## 2. Configuration

Copy `.env.example` to your secret manager/environment. Never commit keys. Stage:

| Variable                             | Purpose                                                                                    |
| ------------------------------------ | ------------------------------------------------------------------------------------------ |
| `APP_ENV=staging`                    | deployed test environment                                                                  |
| `APP_BASE_URL`                       | canonical HTTPS origin, no trailing slash                                                  |
| `LETTER_LINK_EXPIRY`                 | explicit approved value, e.g. `7d`; positive integer + s/m/h/d                             |
| `NEXT_PUBLIC_APP_URL`                | public canonical URL if used by metadata                                                   |
| `NEXT_PUBLIC_SUPABASE_URL`           | staging Supabase URL                                                                       |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY`      | public Auth client key                                                                     |
| `SUPABASE_SERVICE_ROLE_KEY`          | server-only key                                                                            |
| `GUEST_TOKEN_SECRET`                 | stable random secret of 32+ characters, unique per environment                             |
| `JOBS_SECRET`                        | different random secret of 32+ characters                                                  |
| `TRUSTED_CLIENT_IP_HEADER`           | ingress-injected non-spoofable client IP header                                            |
| `DEFAULT_MARKET`, `DEFAULT_CURRENCY` | both blank initially; explicit ISO-like country/currency selection when approved           |
| `PAYSTACK_MODE=disabled`             | mandatory until sandbox test approval                                                      |
| `ANALYTICS_ENABLED=false`            | do not activate until privacy review                                                       |
| `OPERATIONAL_LOGS_ENABLED`           | optional request status/latency/request ID logs, not user analytics; 5xx logged regardless |
| `ADMIN_ALLOWLIST`                    | explicitly authorized Supabase user UUIDs                                                  |
| `SUPPORT_CONTACT`                    | monitored approved contact                                                                 |

Host builds with `npm ci && npm run build`, runs `npm run start`. Multiple identical instances share no local persistent state; all must use the same environment secrets and DB.

Check `GET /api/health` (process liveness) and `GET /api/ready` (configuration and DB policy read). Staging must be private or use synthetic data until recipient access/privacy testing passes. Ensure authorized test recipients can access staging; hosting-level authentication might prevent accountless reading. Configure ingress to strip and overwrite the trusted client IP header with exactly one real IPv4 or IPv6 address; proxy chains and missing/invalid values fail closed. Do not trust arbitrary client-sent headers. Keep guest and jobs secrets distinct and stable. Supabase calls time out after 12 seconds; browser API calls have a 20-second timeout. Redact bearer-token paths and query strings, cookies, authorization, messages and provider data from all logs, APM and CDN caching. Only static assets should be cached; verify private HTML/API no-store at the edge.

Configure scheduler to POST `/api/jobs` with `Authorization: Bearer <JOBS_SECRET>` each minute, using retry/backoff and monitoring. The job performs bounded batches and is transactionally idempotent. Expiry is enforced during reads regardless of scheduler timing. Do not run destructive cleanup jobs.

## 3. Admin

Create real administrator accounts with Supabase Auth; enroll MFA and add approved UUIDs to `ADMIN_ALLOWLIST`. Assign database role(s) via trusted SQL operator:

```sql
-- Replace the UUID and choose only an appropriate role.
insert into public.admin_roles(user_id,role)
values ('<operator UUID>','moderator');
```

App verifies the signed identity and AAL2, env allowlist and DB roles. Current implemented actions: moderation (report decisions and disable), finance (reconciliation), super admin (both). Pricing/analyst/support role values are reserved, not full admin workflows. Do not enable admin for guests. Confirm hosted Auth/MFA and database role grants in staging.

## 4. Paystack and regional price books

No selected market, commercial price or approved duration is inferred. The adapter rejects live credentials and production application mode, even if configured. Keep `PAYSTACK_MODE=disabled`.

When owner separately authorizes a **sandbox** integration, verify Paystack merchant eligibility, settlement currency, minor-unit conventions, refunds, disputes and webhook signature mode with the actual account. Versioned pricing requires an active product (legacy product price fields remain only for migration compatibility), an active book for an explicit market/currency, and an enabled effective price version for that product. Use parameterized, reviewed SQL; do not use synthetic testing amounts as real prices. Set `DEFAULT_MARKET` and `DEFAULT_CURRENCY` explicitly and consistently. A purchase intent must specify the current price-version ID; the server stores the amount/currency/duration snapshot. Repricing cannot alter existing purchases.

Only after sandbox approval set `PAYSTACK_MODE=test`, test secret, HTTPS `PAYSTACK_CALLBACK_URL` at the same application origin, and configure webhook secret/mode/endpoint. Run real sandbox success/failure/abandonment, replay, mismatch, refund, reversal, dispute and reconciliation tests. The current adapter integrates the original signature modes; test actual provider behavior before activation. No live-charge test is permitted by this build.

## 5. Production gates

Follow [production runbook](runbooks/production.md). Do not set `APP_ENV=production` and `PRODUCTION_RELEASE_APPROVED=true` until approval of policy, legal terms, support, privacy/retention, infrastructure, migration/restore, real browser acceptance, monitoring, capacity and security checks. Production APIs otherwise fail closed. The flag is an operator release gate, not a substitute for documented approval. Live Paystack remains disabled regardless.

Rollback the app to the previous compatible release only after checking schema compatibility; database changes are forward-only. Take a verified backup first and use compensating migrations rather than deleting new tables or restoring over active data.

## Phase 2A accounts

See [Phase 2A account setup and acceptance](phase2a-accounts.md). Migrations 004–006 must be applied before deploying this build, even with optional account authentication disabled. Keep Paystack disabled and production release gated.

## Creator trials (migration 005)

Apply migrations 005–007 in order after 004 and set explicit `GUEST_FREE_TRIAL_LIMIT` and `REGISTERED_FREE_TRIAL_LIMIT` before deploying the replacement app. Drain old application instances so they cannot bypass the new policy. See [creator trials](creator-trials.md).
