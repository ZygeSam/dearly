# Capacity, observability and production operations

## Deployment model

Run a stateless Node/Next application behind TLS ingress and CDN (static assets only), one regional Supabase PostgreSQL project, and one scheduler hitting the protected jobs endpoint. Scale instances horizontally first. Use Supabase-managed pooling/API limits; keep total connection and query concurrency within measured plan limits. Maintain one codebase and transactions for the monolith. No private data or payment processing in edge cache.

Indexes: token hash lookup (baseline unique index), guest cursor, partial active expiry, rate bucket expiry, pending outbox, status and reaction lookups. Dashboard cursors use created_at/id; bounded jobs use SKIP LOCKED; private resolve checks current expiry and status immediately. Main write contention risks: DB rate limit keys behind shared NAT, first hot campaign link, per-letter reaction locks and purchase rows. At ingress use abuse limiting and distribute authentic client IP; do not remove DB ownership or payment checks. If data supports it, move rate counters to verified distributed limiter, worker jobs to isolated runtime of same application, or introduce projections/read replicas selectively. Track p95/99 before any such change.

## Capacity validation (proposed acceptance targets, not measurements)

The local smoke includes a bounded 48-read burst (12 concurrent) and concurrent publication conflict check. This is a regression signal, **not** production throughput or SLA evidence. All hosted instances must share the same stable secrets and `LETTER_LINK_EXPIRY` setting. A configured duration is normalized once per operation and captured at publication; the read path uses stored expiry only. Never use the local embedded database in deployed instances.

Start with 95% read / 5% write mix in isolated staging using synthetic letters and no actual checkout; diversify links and sessions. Run at forecast peak, 2x peak, burst 5x, and hour-long soak. Define peak from expected recipients and campaign size with owner before load. Suggested initial thresholds: API p95 < 500 ms, p99 < 1.5 s, <1% unexpected errors, no data exposure/duplicate payment/reaction or inconsistent archive. Browser mobile p75 LCP <2.5 s, INP <200 ms, CLS <0.1 are goals. Measure throughput, DB CPU/connections/locks/query duration, outbox age, memory/CPU, error classes, request and delivery cost. Test edge rate limits independently; intentionally throttled requests are not 5xx. Use [load test harness](../../tests/load/read-smoke.js) only against your authorized isolated staging. It is a preliminary bounded read check, not a full capacity test. Scale sustained bottleneck before rerun.

## Alerts and incident response

- Process liveness `/api/health`, ready `/api/ready`, HTTP 5xx and p95 by route pattern (not raw URL), DB health and connection saturation. App API responses carry an opaque request ID. Application logs status/duration/error code only for 5xx and optionally other requests (`OPERATIONAL_LOGS_ENABLED=true`); do not enable volume-heavy logging without a budget/sampling policy. Route-level metrics and alerts still require configured monitoring.
- Scheduler failures, oldest pending outbox age, expired-active backlog; expiry check during reads is authoritative even when jobs fail.
- Counters for ratelimits/reports, moderation queue age, payment pending/reconciliation discrepancy. No message text, names, raw tokens, cookies, or checkout email in telemetry.
- Use privacy-safe correlation IDs and redacting host/APM filters. Production logs must suppress or mask `/open/*`, `/api/public/letters/*`, query strings and body fields. Configure dashboard alerts and on-call owner before launch; this repo supplies readiness/jobs/aggregate foundation, not a connected monitoring account.
- Backups: verify encrypted backups, documented RPO/RTO and restore in isolated project. Do not purge until retention approved. Rehearse app rollback with additive schema; use forward-fix migration if needed.
- Compromised link: revoke/replace; recipient content already seen or copied cannot be recalled. Compromised server secrets: stop service, revoke credentials, rotate with incident plan; rotating guest secret invalidates existing device sessions.

## Release checklist

- [ ] Owner decisions and approved legal/privacy/retention, market, product duration/prices and support/moderation responsibility.
- [ ] Real staging migration (including 202612230003), exact configured expiry, data preservation and RLS deny-by-default/role tests; backup restore.
- [ ] TLS, correct trusted ingress, redacted logs, private no-store headers verified via host, readiness/scheduled jobs stable.
- [ ] Playwright real browser across mobile/desktop, keyboard, screen reader; Safari/Firefox and Android/iOS PWA installation, offline/update test. Complete 10–15 prototype sessions.
- [ ] Load and soak checks, cost budget, dashboards, alerts, incident/rollback dry run.
- [ ] Independent security review, dependency audit, secret scanning; production approval kept false until all gates pass. The current CSP restricts origins and disables production eval, but retains inline scripts/styles for Next hydration; validate browser behavior and strict nonce/hash CSP trade-offs before public launch.
- [ ] Sandbox Paystack merchant/provider integration and reconciliation only after owner consent. Live payments remain disabled, require subsequent reviewed implementation/approval.

No credible production capacity can be claimed until staging measurements exist.
