# Dearly Phase 1 hardening sprint — 23 December 2026

**Release status:** implementation candidate, not public launch approval. Phase 2, real payments, market activation and automatic content purge remain off. Preserve previous recipient-only design and isolated draft creation flow.

## Operator configuration

Add `LETTER_LINK_EXPIRY=7d` to the existing `.env.local` or deployment secret/config store. Never replace the developer's existing environment file or share keys in chat.

| Setting                  | Deadline from a new free publication |
| ------------------------ | ------------------------------------ |
| `LETTER_LINK_EXPIRY=5s`  | 5 seconds (synthetic test only)      |
| `LETTER_LINK_EXPIRY=30s` | 30 seconds                           |
| `LETTER_LINK_EXPIRY=15m` | 15 minutes                           |
| `LETTER_LINK_EXPIRY=2h`  | 2 hours                              |
| `LETTER_LINK_EXPIRY=7d`  | 7 days                               |

Positive whole number, lowercase suffix `s`, `m`, `h`, or `d`; 1 second to 3650 days inclusive. Malformed settings fail readiness and data APIs closed. Unset or blank defaults to seven days only in development without a staging/production environment; deployed builds require an explicit approved duration. Restart/redeploy after changes. Consistent settings across every instance are required.

The setting applies only to newly published free letters. Existing links keep their stored deadline; replacements inherit the original deadline, and an expired/revoked link cannot be renewed. The premium purchase snapshot is not overridden. The DB checks access at read time, not via a browser timer or scheduler. The scheduled job marks expired letters in bounded batches; the creator can already see the expired state before it runs. The letter content is retained in the archive. A document already delivered or copied cannot be recalled.

## Design and migration

```mermaid
flowchart LR
 ENV[Operator env value] --> CFG[Server configuration adapter]
 CFG --> APP[Letters application service]
 APP --> PORT[Letter repository port]
 PORT --> RPC[Service-role atomic publish RPC v3]
 RPC --> DB[(PostgreSQL: published_at, expires_at, duration snapshot)]
 DB --> RES[Existing authoritative token resolution]
 DB --> JOB[Existing bounded archive job]
```

- Pure duration parsing/formatting in shared domain; no dependency on Next, Supabase or env in application/domain logic. The composition root injects configuration into the existing letters service.
- Additive SQL migration `202612230003_link_expiry.sql`: duration snapshot, service-role publication RPC and migration-aware policy RPC. The DB locks the owner-authorized draft, validates template entitlement, inserts only the token hash, and persists publication/expiry/history/outbox in one transaction. The HTTP publish endpoint never accepts duration from the browser.
- Message length still derives from versioned DB policy. Legacy v2 RPCs remain for old-schema compatibility and old link management. No change to existing expires_at. New free publications require a valid seconds value; verified paid duration terms remain unchanged. Existing rows need no backfill.
- Local PGlite applies all unapplied migrations automatically. Hosted Supabase: back up, apply existing migration ledger in order, then apply the new migration once; check `/api/ready` and run synthetic acceptance. No automatic remote database mutation from this sprint.
- Rollout: use identical config across stateless instances; avoid serving writes from mixed versions with differing duration semantics. Roll back by keeping additive schema and pausing writes to older pre-seconds binaries, or roll forward with a compatible fix.

## Runtime/security

- Fail closed on incomplete Supabase config, missing/invalid expiry, unapproved production, insecure deployed origins, weak/equal secrets and invalid/missing trusted IPs. Trust single IP headers only after verified ingress strips client input and overwrites the value. The DB and deployment still need real ingress/RLS testing.
- Enforced CSP restricts resources/external origins, clickjacking headers, HTTPS HSTS in the optimized production build, same-origin write guard, strict JSON media type, payload bounds, signed-cookie format validation, no-store privacy. Next hydration currently needs inline scripts/styles; this is **not a strict nonce CSP** and not a substitute for XSS testing.
- Supabase calls bounded to 12s, browser API calls bounded to 20s; no automatic mutation retries. The retry path preserves local draft on a pre-dispatch network failure; lost responses after server-side creation can still leave an extra draft (Phase 2/idempotent create assessment).
- Redacted API request IDs, status, latency and error code; no name, message, email, raw URL/token, cookie, authorization or exception text in app request logs. 5xx always logged; `OPERATIONAL_LOGS_ENABLED=true` enables all request records. Route-level APM, retention, alerting, log redaction at ingress and cost management remain operator setup.
- Paystack disabled by default. Disabled-mode webhook requests are rejected early; production cannot enable test/live checkout. No admin or pricing feature activation.
- Same modular monolith and PostgreSQL transaction boundary. No additional services or dependencies. Use horizontal Node instances and managed PostgreSQL/API pooling once measured; no production claim based on embedded local DB.

## Test safety and execution

Automated servers use loopback, refuse existing servers, replace inherited Supabase/payment credentials, admin/market/analytics/release settings and secrets before Next reads dotenv, and use separate synthetic temporary databases. Test ports: core browser 3100, PWA 3101, HTTP 3102, expiry browser 3103. Run sequentially; Next development/build output must not be modified by concurrent test servers.

```sh
npm run check
npm run test:http
npm run test:http:expiry
npx playwright install chromium
npm run test:e2e
npm run test:e2e:expiry
npm run build
npm run test:release
npm run test:pwa
npm audit --omit=dev --audit-level=high
```

CI includes Windows build + both HTTP tests and Linux build, core browser, seconds-expiry browser, PWA, production fail-closed and audit checks. Approved external staging only for `tests/load/read-smoke.js`; test synthetic links and forecast peak plus 2x steady load, 5x burst, soak, quotas, DB connection/CPU/lock timing, errors and cost. A single load-generator IP will hit per-IP rate limits; use authorized representative test clients through trusted ingress, not forged headers or disabled security. Local bursts are regression evidence, not a capacity benchmark.

## Evidence (local execution)

- Architecture check, TypeScript, ESLint, 58 unit/database integration tests (7 files), optimized production compile: pass.
- Core isolated HTTP lifecycle: pass. Covers throttling with Retry-After, prior recipient-only shell, drafts, publishing, tampered cookie, origin & content type, client TTL field rejection, ownership, escaped content, report/reaction, rotation, revoke/delete, jobs, checkout guard and concurrent publication (one winner).
- Bounded local synthetic read burst: 48/48 successful, 12 concurrent, p95 118 ms in this development environment (not a production SLA).
- Five-second HTTP expiry: pass. Valid before deadline, API rejects after, HTML unavailable, expired status and original content in creator archive, job archives once.
- Real optimized Next start without release credentials: pass, fail-closed API/readiness, HSTS, CSP, liveness.
- npm production dependency audit reported zero vulnerabilities in this run. This is not an independent penetration test.
- Browser test definitions include mobile lifecycle, separate recipient and creator, 15-second expiry, network recovery, accessibility, PWA; Chromium download blocked (HTTP 403). Real browser execution and CI still require a working installed browser. No hosted Supabase, real TLS/ingress/MFA, scheduler or capacity test; no production deployment or GitHub push.

## Release gates still open

1. Real desktop/mobile browser core, accessibility, no-JS, short-expiry and PWA checks; actual user testing (10–15).
2. Isolated hosted Supabase migrations/RLS/roles/MFA/backup-restore; private HTTPS staging, trusted ingress, no-store/cache verifies, jobs monitoring.
3. Load/stress/soak vs owner-approved traffic forecast and cost limit; error/latency metrics and alert drills; independent security review and legal/retention/support approval.
4. Explicit production release approval before changing the flag. Phase 2 starts only after Phase 1 acceptance. Paystack stays disabled until separately authorized sandbox verification.
