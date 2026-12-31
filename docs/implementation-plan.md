# Implementation plan and assumptions (December 2026)

The PRD and Technical Specification v1.0 are the source of truth. This branch is an MVP candidate, not a released product.

## Phases and gates

- Phase 0: establish strict Next.js/TypeScript, reusable visual system, local PostgreSQL-compatible prototype, RLS migration, CI and test harness. Acceptance: build, tests, local server, walkthrough. Production host spike, owner approval and 10–15 real user tests remain open.
- Phase 1: guest session, draft/create/preview/publish/resolve/read/share/revoke, three accessible reveals, reporting/admin and allowlisted analytics. Acceptance: end-to-end and SQL/privacy tests.
- Phase 1B: implement server catalogue, verified hosted Paystack checkout, transactional fulfilment, event dedupe and refund/reversal flags. No commercial activation without approved products, exact minor-unit prices, keys and provider test flow.
- Phase 1C: PWA manifest, static-only cache, offline/update UX, security headers, responsiveness and release documentation. Production launch only after actual staging checks, owner approvals and operational readiness.
- Phases 2/3/4 expressly excluded from this build.

## Architecture

```mermaid
flowchart TD
  B[Browser: editor and recipient PWA] -->|HTTPS + secure guest cookie| N[Next.js App Router]
  B --> W[Service worker: generic static assets only]
  N --> L[Letter, moderation, analytics, payment domain services]
  L -->|Service role / RPC| D[(Supabase Postgres: RLS, constraints)]
  L -->|Server-only checkout / verify| P[Paystack]
  P -->|Signed webhook| L
  L -. local development only .-> E[(Embedded PGlite)]
```

## Routes

| Route                                                                     | Purpose                                         |
| ------------------------------------------------------------------------- | ----------------------------------------------- |
| /                                                                         | Landing and example experiences                 |
| /create                                                                   | Three-step composition with local recovery      |
| /create/preview                                                           | Preview; explicit publish                       |
| /open/[token]                                                             | Anonymous reveal/read/report                    |
| /purchase/return                                                          | Verification of owner's checkout                |
| /admin                                                                    | Role-checked moderation and payments            |
| /legal/privacy, /legal/terms, /legal/refunds, /help                       | Trust information; owner-approved copy required |
| /api/letters; /api/letters/[id]; /publish; /delete                        | Create, update, publish and revoke owner data   |
| /api/public/letters/[token]; /api/reports                                 | Token resolution and reporting                  |
| /api/catalogue; /api/payments/initialize; /verify; /api/webhooks/paystack | Catalogue and payment lifecycle                 |
| /api/analytics; /api/admin/*; /api/health                                 | Allowlisted telemetry, admin and health         |

## ERD

```mermaid
erDiagram
  PROFILES ||--o{ LETTERS : owns_optional
  LETTERS ||--o| LETTER_ACCESS_TOKENS : has
  LETTERS ||--o{ ABUSE_REPORTS : receives
  LETTERS ||--o{ PURCHASES : for
  PRODUCTS ||--o{ PURCHASES : snapshots
  PURCHASES ||--o| ENTITLEMENTS : grants
  LETTERS ||--o{ ENTITLEMENTS : unlocks
  PURCHASES ||--o{ PAYMENT_EVENTS : reconciles
  LETTERS ||--o{ ANALYTICS_EVENTS : optional
```

## Threat model

| Risk                       | Design control                                                                                                                               |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Guessing / disclosure      | 256-bit random bearer token; hash stored; generic invalid response; no-referrer, no-index, no-store; never log token in app                  |
| Draft takeover             | Signed HttpOnly cookie; hashed guest identifier, ownership checks; SameSite + same-origin writes                                             |
| Injection / XSS            | Strict schema, plain React text, parameterized RPC calls, bounded payloads                                                                   |
| Payment tampering / replay | Server catalogue, reference/amount/currency/metadata verify, raw-body HMAC with timestamp tolerance, transaction and unique entitlement      |
| Abuse/DoS                  | DB-backed fixed-window quotas, report queue, protected admin and audit; adaptive challenge before public release                             |
| Privilege / data leakage   | RLS deny by default; service-only RPC; Supabase Auth admin MFA and allowlist; safe DTO                                                       |
| Cache / analytics          | Generic static files only; no private response in SW; event names/props allowlisted                                                          |
| Infrastructure             | HTTPS, secret storage, trusted proxy IP config, redacted access logs (including path tokens), backup, monitoring and restore drills required |

## Owner decisions

- Owner approved Dearly as a temporary name; no domain assigned.
- Christmas/text-only guest MVP; owner requested local build and setup steps; final host, region and budget unapproved. Next.js Node runtime baseline; Cloudflare OpenNext compatibility spike not run.
- Owner approved: Wax-Sealed Letter free; Frosted Window and Christmas Tree configurable premium. All previews usable; premium publishing requires verified entitlement. Exact prices require approval. No invented payment outcomes.
- Guest ownership cookie (same device) plus local draft recovery; no automatic expiry until retention is agreed. Creator can revoke; no account recovery.
- Support inbox, moderation operator, retention, refund terms, analytics consent and legal copy require owner approval. No fabricated policy.
- Set production secrets in hosting secret storage; never provide them in chat. Full inventory in .env.example.
