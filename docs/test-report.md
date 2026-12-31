# Dearly v2 Phase 0/1 — verification report

**Executed 22 December 2026** in the local workspace, on Node 24 and the original pinned Next.js dependency set, using synthetic messages, actors and price fixtures only.

| Check | Result |
|---|---|
| Architecture dependency check | PASS |
| TypeScript (`tsc --noEmit`) | PASS |
| ESLint | PASS (final run; no source warnings) |
| Vitest | PASS: 4 test files, 21 tests |
| Local Next HTTP integration journey | PASS |
| Optimized Next.js webpack production build | PASS |
| Built app HTTP liveness and fail-closed configuration | PASS |
| Playwright E2E (4 cases) | BLOCKED before interactions: Chromium wrapper installed but actual executable missing; browser download returned HTTP 403 |
| PWA browser offline/installation test | NOT RUN: browser unavailable. Manifest and service worker HTTP delivery passed |
| Real Supabase/MFA, ingress, scheduled hosting | NOT RUN: isolated hosted project/credentials not supplied |
| Paystack sandbox / actual payment | NOT RUN; live explicitly disabled |
| Load/soak, real-user 10–15 prototype sessions, accessibility and visual acceptance | NOT RUN; staging/browser required |

### Automated behavior exercised

- Original MVP integration regressions, including transactional premium fulfilment.
- Authoritative 7-day expiry from publication with immediate refusal after expiry and archived message retained; scheduled job replay without double counting.
- Creator ownership and foreign-owner refusal; pagination without duplicates; one publication wins under concurrent calls; opaque token replaced and old link refused; manual deletion redacts content.
- Five controlled reaction choices; database upsert deduplicates an actor per letter; reaction denied after expiry.
- No initial market/currency/price, active effective price-version selection, stale price rejection, immutable purchase amount/duration snapshot, idempotent verification and refund disable.
- Service-only RPC/table access grants and moderator scope.
- Injected ports and fake payment provider; hash-only storage boundary, no implicit market, amount mismatch, live-payment gate, release-configuration gate.
- Isolated Next.js HTTP process: readiness, initial empty catalogue, 7-day policy, origin/CSRF guard, HttpOnly cookie and owner denial, create/patch/list/publish, no-store and safe public DTO, server-rendered noscript and separate text-only reading (HTML escaped), reaction/report, replacement/revocation/deletion, scheduler authentication, premium publish blocked, forged unsigned webhook refused.
- Built production app without credentials: `/`, manifest, service worker and health HTTP 200; readiness, owner data API and catalogue HTTP 503. No silent fallback to local DB.

### Important limits

The embedded PGlite test database uses the same ordered SQL migrations, with local test auth-role shims. It is PostgreSQL-compatible, but **not a substitute for a full hosted Supabase integration, real parallel connection load, RLS/auth behavior or disaster recovery test**. The browser suite was updated to include reaction, dashboard, replacement, revocation and no-JS reading; it has not been executed successfully in a real browser on this branch. Do not infer that clickability or visual compatibility has been verified. CI contains the browser tests and dependency audit; deployment must wait for those gates. The production build emitted a benign metadataBase fallback warning because a real origin was deliberately absent; configured deployment must specify its HTTPS origin.

No external system was provisioned, no live credential supplied, no public/restricted preview was modified, and no GitHub push was made. The package is a local source branch with full original Git history plus the v2 commit. Production performance remains unmeasured; the runbook and load harness define a path to measure it, not a guaranteed capacity.
