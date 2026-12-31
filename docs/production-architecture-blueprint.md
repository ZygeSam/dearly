# Dearly v2 — Production architecture and implementation blueprint

**Date:** 22 December 2026
**Source:** Dearly Consolidated PRD v2.0 (2)
**Status:** Historical design baseline from before implementation. Phase 0/1 has since been implemented locally; consult v2-implementation.md and test-report.md for current scope. The owner explicitly chose no default market or currency and seven-day test access with archive/no automatic content purge. No staging or load validation has occurred.

## 1. Architecture decision

Adopt a feature-oriented modular monolith using Next.js App Router, strict TypeScript, Supabase PostgreSQL/Auth and a separately scheduled job runner from the same repository. One application, one primary transactional database, one application release train. Do not split into network microservices unless measurements justify the operational cost. The existing private preview is a usability artifact, not a production authority; use the original Next.js repository as a migration starting point subject to source audit. Preserve the warm letter/reveal experience.

- **Clean architecture:** dependencies point inward; domain rules know no Next.js, Supabase, Paystack, HTTP or UI.
- **SOLID:** cohesive use cases; interfaces for genuinely interchangeable boundaries (payments, storage, notification, clock, repository); composition at the application root. Avoid interfaces per trivial class/function.
- **DRY:** one canonical policy for pricing, access, entitlement, expiry, wallet and progression. Share a contract only after its meaning is stable. Do not merge distinct business policies just because they look similar.
- **KISS:** feature folders, small functions and explicit SQL transactions; no CQRS framework, distributed transaction, event-sourcing framework, generic repository base class or redundant wrapper by default.
- **Module ownership:** each module owns its tables and write operations. Other modules use exported application contracts, not internal SQL tables. Reporting projections may read through documented read models; audited exceptions require review. Cross-module transaction coordination stays inside the application without network calls.

### Architecture diagram

```mermaid
flowchart TB
    U[Creator and recipient browsers] --> CDN[CDN / TLS / edge rate limiting]
    CDN --> WEB[Stateless Next.js application]
    WEB --> P[Routes / pages / HTTP adapters]
    P --> A[Application use cases and authorization]
    A --> D[Domain rules and public module contracts]
    A --> I[Infrastructure adapters]
    I --> PG[(PostgreSQL)]
    I --> AUTH[Supabase Auth]
    I --> PAY[Paystack payment adapter]
    PG --> O[(Transactional outbox and jobs)]
    O --> W[Background job runner — same repository]
    W --> PG
    W --> N[Email / notification provider]
    W --> S[Private object storage — later]
    WEB --> OBS[Redacted monitoring and metrics]
    W --> OBS
```

Cloudflare/OpenNext is optional only after compatibility proof; choose a supported Next.js host otherwise. Public static assets and catalogue metadata can be CDN-cached; letter payloads, authenticated views and bearer-token requests must not be. Scale web and workers independently when justified, maintaining one codebase. Deploy behind a connection pool with explicit limits; do not add replicas, Redis or separate services until measured need.

## 2. Module and dependency map

| Module | Responsibility | Publishes / consumes |
| --- | --- | --- |
| Identity | sessions, profiles, guest capabilities, explicit account claims, roles | verified principal; account-claim operation |
| Letters | draft, publish, token resolution, permission, lifecycle | LetterPublished, LetterRevoked |
| Catalogue | occasions, templates, hooks, plans, products, versioned market prices | versioned catalogue read API |
| Entitlements | immutable grants and server-side eligibility/limits | EntitlementGranted/Revoked; eligibility API |
| Commerce | purchase intent, provider adapter, verification, refund, reconciliation | PaymentVerified, PaymentReversed |
| Recipient | reactions, written responses, response visibility | ReactionSubmitted, ResponseSubmitted |
| Lifecycle | expiry, deletion, archive, reminders, retention jobs | expiry/deletion operations, idempotent jobs |
| Moderation | reports, cases, disable/reinstate, abuse throttles | LetterDisabled, ModerationAction |
| Audit/Analytics | restricted audit entries; allowlisted event projections | aggregate metrics; no private content |
| Wallet (2) | non-cash credit balances, lots, append-only entries, redemption | CreditIssued/Redeemed/Reversed |
| Progression (3) | three independent tracks, XP, 1,000 definitions per track, badges, streaks, challenges, rewards | XPGranted, RewardClaimed |
| Growth (4) | referral attribution, commission ledger, payout review | ReferralAttributed, CommissionAccrued |
| Media & Keepsakes (4) | quota, scanning, signed media, conversion/export | MediaApproved, ExportReady |
| Groups / Campaigns (4/5) | group submissions, organization roles, campaigns, bulk operations | ContributionApproved, CampaignPublished |
| Advertising (2) | placements, consent, measurement and entitlement suppression | consent-aware aggregate ad events |

Phase 1 implements only required active modules and the early catalogue/entitlement/event/audit/ownership foundation. Other module contracts and data boundaries are documented; inactive UI and background processing remain disabled. No pretend payments, rewards, commissions or social proof.

## 3. Proposed repository layout

```text
src/
  app/                       # routes, pages, layouts; no authoritative business rules
    (marketing)/
    (creator)/
    (recipient)/
    (account)/
    (admin)/
    api/v1/
  modules/
    letters/
      domain/                # entities, policies, invariants, value objects
      application/           # use cases, input/output DTOs, ports
      infrastructure/        # PostgreSQL repository, token hashing adapter
      presentation/          # validators, HTTP mapper, feature components
      public.ts              # module's supported exports
    identity/
    catalogue/
    commerce/
    entitlements/
    recipient/
    lifecycle/
    moderation/
    audit/
  shared/
    domain/                  # tiny shared value types: ID, Money, Clock
    infrastructure/          # DB connection, transaction, event/outbox, logging
    ui/                      # reusable, accessible product primitives
  composition/               # concrete adapters, dependency wiring
  jobs/                      # dispatch registered use cases from outbox
supabase/migrations/         # ordered SQL, access policies, schema constraints
tests/
  unit/ integration/ e2e/ load/
docs/
  adr/ runbooks/
```

Use feature-level imports enforced by lint/import rules. Route handlers parse and authorize, invoke use cases, translate typed outcomes; repositories translate rows to domain values. Use cases test with fake ports; integration tests exercise real PostgreSQL. Keep UI state separate from domain facts. Avoid speculative abstractions. Use automated import-boundary checks, type checks, format and lint.

Example: PublishLetter validates ownership and status, resolves entitlement/expiry policy, allocates random token, stores hash, writes publication and event in a transaction, and returns the raw HTTPS URL once. Expiry is evaluated on each resolve even if a job is late. No raw token in logs; token recovery/reissue must be explicit rather than storing raw credentials.

## 4. Route map and trust boundaries

| Route | Access | Operation |
| --- | --- | --- |
| /, /occasions, /pricing, /examples, /help, /legal/* | public | safe public marketing/catalogue and policy pages |
| /create, /create/preview | guest or authenticated | editor, local draft, non-published preview |
| /open/[token] | bearer-link recipient | server validates token/status/expiry; reveal optional, text first |
| /dashboard, /letters/[id] | verified creator | list, expiry, archive, revoke/delete |
| /auth/* | public entry | email authentication, verified claim |
| /responses, /wallet, /achievements, /referrals | signed in; later phase flag | role/entitlement-specific account pages |
| /admin/* | scoped admin with strong auth | role-limited operations; permission and audit |
| POST /api/v1/letters; PATCH /api/v1/letters/[id] | owner | validated draft/create/update |
| POST /api/v1/letters/[id]/publish or /revoke | owner | idempotent publication/revocation |
| DELETE /api/v1/letters/[id] | owner | disclosed deletion lifecycle |
| POST /api/v1/recipient/[token]/reactions or /reports | bearer + rate limits | structured reaction/report; no account needed |
| POST /api/v1/recipient/[token]/responses | signed-in bearer participant; later | private response |
| GET /api/v1/catalogue | public | effective server prices and published catalogue |
| POST /api/v1/purchases | owner | validated product-ID-based purchase intent |
| GET /api/v1/purchases/[id] | owner | canonical payment status |
| POST /api/v1/webhooks/paystack | signature-verified source | idempotent verified payment processing |
| POST /api/v1/account/claims | verified account + guest capability | atomic transfer and audit |
| /api/v1/admin/* | scoped role | audited config, cases and reconciliation |

No public account enumeration. Authorize every object operation. No recipient registration wall, forced payment or install to read. Site-owner-only preview is not equivalent to public recipient access.

## 5. Logical entity relationships (foundation)

```mermaid
erDiagram
    PROFILES ||--o{ LETTERS : owns
    GUEST_OWNERS ||--o{ LETTERS : owns
    PROFILES ||--o{ ACCOUNT_CLAIMS : claims
    GUEST_OWNERS ||--o{ ACCOUNT_CLAIMS : proves
    OCCASIONS ||--o{ LETTERS : classifies
    REVEAL_TEMPLATES ||--o{ LETTERS : presents
    LETTERS ||--o{ ACCESS_TOKENS : issues
    LETTERS ||--o| LETTER_PERMISSIONS : configures
    LETTERS ||--o{ STATUS_HISTORY : records
    LETTERS ||--o{ REACTIONS : receives
    LETTERS ||--o{ RESPONSES : receives
    LETTERS ||--o{ ABUSE_REPORTS : reported
    PRODUCTS ||--o{ PRICE_VERSIONS : prices
    PRICE_BOOKS ||--o{ PRICE_VERSIONS : localizes
    PURCHASES ||--|{ PURCHASE_ITEMS : contains
    PRICE_VERSIONS ||--o{ PURCHASE_ITEMS : snapshots
    PURCHASE_ITEMS ||--o{ ENTITLEMENTS : grants
    LETTERS ||--o{ ENTITLEMENTS : targets
    PURCHASES ||--o{ PAYMENT_EVENTS : records
    PROFILES ||--o{ CREDIT_WALLETS : later
    CREDIT_WALLETS ||--o{ CREDIT_TRANSACTIONS : ledger
    PROFILES ||--o{ XP_EVENTS : later
    PROFILES ||--o{ USER_PROGRESS : later
    PROFILES ||--o{ REFERRAL_ATTRIBUTIONS : later
```

Ownership is XOR: exactly one of profile or guest owner on an active letter; claim transfers atomically after verification. Entitlement subjects may include account or letter, defined explicitly, not an unchecked arbitrary ID. Financial ledgers use immutable integer minor-unit amounts with currency; purchased and promo credits are separate internal units and ledgers. Keep business event IDs unique; all transitions are transactionally consistent. Avoid open/public DB access to private tables.

Indexes: unique token hash; (owner, updated_at DESC, id), (status, expires_at), (letter_id, created_at), unique provider/reference, unique source/idempotency key, (price_book_id, product_id, effective_from), queue (status, available_at). Cursor paginate dashboards and moderation. Review explain plans on realistic volumes; index only real query paths. Partition append-heavy event tables by time when size/query plans justify it, not at launch.

Transactional outbox: persist state + outbox event together; a runner leases bounded batches, retries with backoff, records failure and dead-letter state. Consumers deduplicate event ID and enforce caps; don't send email or call a payment provider inside a long database transaction. Store provider result/lookup keys and reconcile uncertain outcomes.

## 6. Scale and performance plan

PRD goals: p75 LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1; initial monthly availability target 99.5% under PRD's exclusions. Set separate APIs and job SLOs after baseline. Proposed load-test scenarios (not observed capacity):

| Monthly recipient opens | Average opens/s (30 days) | 50× peak stress assumption |
| --- | ---: | ---: |
| 100,000 | 0.039 | 2 |
| 1,000,000 | 0.386 | 19 |
| 10,000,000 | 3.86 | 193 |

These are opens, not all requests, and do not model every seasonal spike. Begin with 100 open journeys/s and 20 concurrent publish operations/s as an illustrative staging target; ramp and soak, then test 250–500 opens/s only after measuring the previous tier. Include hot links, notification backlogs, webhook replay, large drafts and rate-limit adversaries. Report p50/p95/p99, error rate, pool saturation, DB locks/slow queries, memory, CPU, job lag, bytes/recipient and cost. Establish thresholds from actual measurements. Never promise a request rate from architecture alone.

Performance priorities: static cacheable artwork/CSS; code-split reveal and account/admin bundles; server-render readable letter or text-first fallback; keep third-party/ad/analytics scripts off recipient critical path; signed URLs for media (later); compress and cap payloads; no N+1; isolate long work in bounded jobs. Rescale stateless web instances when latency or saturation rises. Tune indexes and pooling before adding cache. Cache only safe catalogue metadata (version-keyed); never delay revocation due to a cache. If handling peaks still fails, measure read scaling, a rate-limit store or separately deployed workers before splitting the business core.

FinOps: track cost per open, purchase, storage GB, processed media, email and retained ledger record. Configure budgets, alerts, storage quotas and traffic caps. Do not add speculative microservices or keep unlimited private data.

## 7. Threat model and failure control

| Threat / failure | Control and test |
| --- | --- |
| Guessing, leakage, replay of share token | CSPRNG ≥128 bits (recommended 256); hash at rest; no-referrer, no-store, noindex, scrub paths; immediate revoke, generic errors |
| Guest ownership theft / IDOR / CSRF | separate secure HttpOnly capability, session rotation/claim, origin checks and server authorization; cross-account tests |
| XSS / malicious content | React text rendering, strict validation/language-neutral plain text, safe link policy, CSP; report/moderate |
| Payment forgery or repeat events | provider signature and server verification of merchant, amount, currency, reference; unique event/ref, transaction, reconciliation |
| Overspend / duplicate XP or reward | atomic ledger write with row lock and dedupe; feature gates; cap/anti-farming and refund reversal tests |
| Abuse / moderation overload | operation-specific rate limits, adaptive challenge, restricted admin roles, audit and incident runbook |
| PII exposure through dashboards, logs, media | least privilege/RLS, server-mediated public DTO, redaction before logs, no private caches, signed media, test data only in staging |
| Database/provider outage | timeouts, bounded retries, pending state, outbox recovery, health probes, no invented success |
| Broken client deployment | asset bundling and content-type smoke tests, full browser E2E on deployed artifact, navigation and version/cache tests; rollback |
| Operational mistakes | separate environments, role-restricted deploy and migrations, backup restore drill, safe schema evolution, immutable audit records |

Review threats before enabling later modules. Legal/tax/privacy/age and payout approvals remain external launch gates.

## 8. Retention and lifecycle map

| Data | Active use | Expiry/deletion rule |
| --- | --- | --- |
| Local draft | browser creator | clear on request, show device-local privacy; no server storage until needed |
| Private letter / access token | valid link and owner | expiry enforced at resolve; revoke immediately; archive and purge windows owner-approved |
| Reactions/responses | authorized participants | follow approved letter/account deletion policy; no orphan private data |
| Guest owner & claim | management authorization | revoke/rotate capability on claim; bounded retention decided with owner |
| Media (later) | entitled letter | private signed access, quotas; delete primary, variants and backups per policy |
| Purchase/ledger/audit | finance and security | retain minimal required records; decouple private text; jurisdiction-specific schedule pending |
| Analytics | pseudonymous product metrics | allowlisted properties only; bounded raw retention and aggregate rollups |
| Backups | disaster recovery | encrypted, limited access, restore drill and approved RPO/RTO/purge window |

Seven-day free expiry, day-five reminder, paid durations, recovery and deletion schedule are proposed, not live defaults; use versioned policy snapshots. Background job marks expired/queues permitted reminder; recipient must be denied after expiry even with delayed job. Archive != deletion; deletion != immediate backup purge. User-facing exact expiry, timezone and recovery terms required.

## 9. Environment and operational setup

Separate local, CI, staging and production PostgreSQL/auth projects and credentials; never clone private production messages into test. CI builds immutable artifact, runs migrations against temporary/staging DB, unit/integration/E2E and security checks; deploy staged preview, run smoke probes, approve promotion, monitor and rollback. Migrate via expand/backfill/contract and verify backups; never drop old schema during rolling deployment.

Proposed env contracts (names to be verified in implementation; secret values never in source):
- APP_BASE_URL, APP_ENV, SUPABASE_URL, SUPABASE_ANON_KEY, server-only SUPABASE_SERVICE_ROLE_KEY where strictly necessary, DATABASE_URL (pool), DIRECT_DATABASE_URL (migrations).
- PAYSTACK_SECRET_KEY (separate test/live), payment provider config, webhook settings, allowed currencies only after capability confirmation.
- Guest capability/session integrity secret if design requires signing, CSRF/origin config, rate-limiting config.
- SUPPORT_CONTACT, email API credentials and sender, job authentication secret/schedule, observability DSN and redaction config.
- Feature flags: PAYMENTS_LIVE, CREDITS_ENABLED, ADS_ENABLED, GAMIFICATION_ENABLED, REFERRALS_ENABLED, MEDIA_ENABLED, GROUPS_ENABLED, ENTERPRISE_ENABLED (off until phase gate). Feature flags not a substitute for auth.

Use secret manager, separate project keys, least-privilege DB roles, encrypted backups and tested recovery. Dashboard and alerts: request latency/error, DB pool/utilization, webhook failures/pending reconciliation, job lag, abuse reports, release health and cost. Specify operational owner and RPO/RTO before go-live.

## 10. Implementation phases and release gates

0. **Discovery and foundation:** audit original source and prior preview, approve architecture ADR and policies, compatibility/hosting spike, schema, threat and retention review, deploy simple safe staging build, test usability. No production promises.
1. **Core MVP:** guest text flow, three reveals, accountless recipient, optional reactions/report, share/revoke/delete, basic owner dashboard, versioned catalogue + entitlements + audit, payment adapter test-mode + idempotent reconciliation, approved expiry controls, privacy and accessibility. Launch only after policy, hosting, live payment and release signoff.
2. **Commerce & recipient:** pricing admin/regional books, add-ons, credit ledgers, private responses/account, ads gated behind consent; concurrency, finance and privacy acceptance.
3. **Retention:** three progression tracks independently, level-config generator/validation (1,000 independently addressable thresholds each), XP, streaks, badges/challenges/rewards; anti-farming, timezone and reversal tests.
4. **Growth:** referral commissions and payout review only after economics/legal approval, media/keepsakes/storage quotas, bundles, groups and scheduling as scoped.
5. **Enterprise:** organization tenancy/RBAC, bulk campaigns, recipient operations, reporting, consent/data-retention review and measured load.

### Test strategy and evidence

- Unit: pure domain invariants, expiry at boundaries, token DTO redaction, entitlement and price snapshots, money integer arithmetic, idempotency, later credit concurrency/XP thresholds and timezone logic.
- Integration: real PostgreSQL constraints/RLS/transaction/locking; concurrent publish/payment; duplicate webhook/incorrect signature, amount, currency, chargeback; queue retry/expiry; claim atomicity; ownership denial, no content after revoke.
- Browser E2E: create → draft refresh → preview → publish → copy → anonymous recipient open → three reveals and skip → reaction → revoke/delete; secondary links, legal/help, auth handoff, narrow and desktop view, mobile Safari/Chrome, keyboard, reduced motion, intermittent network, no private caching. Confirm on production-like deployment, not only dev server. Preserve existing test letters and never use live payment keys in QA.
- Performance/security: load and soak scenarios, CWV measurement at field p75 once sufficient data, accessibility WCAG 2.2 AA review, dependency scanning, adversarial IDOR/CSRF/XSS/replay/enumeration; test redacted logs/traces/OG; backup restore and rollback.
- Phase evidence: changed file list, migration IDs, environment variable names, CI and staging results, known issues, approval state. No claim of completion from code build alone.

## 11. Decisions before implementation / production

Proceed with Phase 0 and then Phase 1 as a separate branch and private staging environment, preserving the old preview. Need owner confirmation of initial market/currency (suggest Nigeria/NGN with international-ready price books), hosting budget/provider (compatibility spike first), Supabase project/region and admin ownership, free expiry/retention and archive recovery periods, support/age/privacy/refund terms. Proposed $ tiers and NGN anchors are not authorized price decisions. Preserve prior Wax-Sealed free and two configurable premium experiences as test policy unless superseded. Paystack remains disabled for live transactions until verified test flows and approved settlement. Later features remain off.

**Definition of done for this document:** engineering blueprint completed; no application changes, production deployment, load benchmark, legal approval, or infrastructure provisioning has been performed.
