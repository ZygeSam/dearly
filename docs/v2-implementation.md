# Implemented v2 foundation — scope and decisions

Phase 0/1, migrated from Git commit `3915c7e`. Preserve the original UI, routes and existing SQL migration. The full PRD and architecture blueprint provide the future roadmap.

## Dependency direction

```mermaid
flowchart LR
  R[Next routes and UI] --> C[Composition root]
  C --> U[Module application services]
  U --> D[Pure domain types and policies]
  C --> I[Infrastructure adapters]
  I --> P[(Supabase PostgreSQL)]
  I --> A[Supabase Auth]
  I --> S[Paystack test adapter]
  P --> O[Transactional outbox]
  O --> J[Scheduled job endpoint]
  J --> P
```

Import check: application/domain can depend on own inward layers, shared domain and typed public contracts; routes may not access database or module infrastructure directly. The composition root is the sanctioned concrete adapter boundary. Small modules expose simple factory functions directly rather than unnecessary boilerplate layers. SQL contains authoritative cross-module atomic transactions for publication/entitlement and payment fulfilment; this is a documented monolith boundary exception. Legacy baseline RPC is service-role only and wrapped by v2 API, not public HTTP.

## Scope

| Capability      | Implemented                                                                                                                                                                                  |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Letters         | Guest draft/preview/publish, 3 reveal templates, secure link, server-rendered plain text fallback; owner dashboard with keyset pagination, draft resume, archive view, replace/revoke/delete |
| Expiry          | Versioned message policy plus operator-configured free link duration in seconds (local default 7d); read-time enforcement + scheduled archive state, no content auto-purge                   |
| Recipient       | Five defined reactions, per-letter/actor dedupe, report, skip/replay, CTA; no account required                                                                                               |
| Catalogue       | Explicit configurable market/currency, empty by default, effective price versions, immutable purchase snapshots, no invented commercial pricing                                              |
| Commerce        | Provider and repository ports, test-only adapter, server-validated prices and entitlements, verified fulfilment/idempotency; live payments disabled                                          |
| Administration  | MFA/allowlist + DB role scope for moderation and finance; no hosted MFA test                                                                                                                 |
| Lifecycle/Audit | Transactional outbox, bounded restartable job, status history, daily aggregate metrics, rate-bucket cleanup (not letter purge)                                                               |
| Platform        | PWA static-only cache, explicit release/readiness gate, fail-closed production DB, CI, tests                                                                                                 |

## Decisions

- No default market/currency and no price rows. Market chosen explicitly at environment level for the first release; multi-market price-book schema supports expansion. Per-user market/currency experience is a later feature.
- Free link duration is configurable via `LETTER_LINK_EXPIRY` (positive integer + s/m/h/d, development default 7d); hosted staging and production require explicit values. Existing published link access is unchanged. See [production hardening](production-hardening.md). Archive visibility is separate from recipient access. No automatic deletion/backup purge until retention approval. Owner delete redacts primary content; it does not promise immediate backup erasure.
- Versioned length policy currently 3,000; schema hard safety ceiling 20,000. Database is authoritative; client validates for usability. No subscription or ad model changes.
- Preserve URL routing and visual brand; new raw random tokens shown once. Creator must explicitly replace forgotten links. Existing links remain hash-resolvable. No raw token in DB, events or analytics; bearer-link requests must still be redacted in host logs.
- Guest session remains device-specific; account claim and cross-device recovery are phase 2.
- Product entitlement duration applied from publish using purchase snapshot. Missing paid duration means no configured expiry; premium activation remains gated. New commercial policy must have approved value per product/market.
- No framework-heavy CQRS, distributed service, event bus, Redis or replica until measurements justify them.

## Deferred / outstanding

Phase 0 real prototype sessions (10–15), real infrastructure/deploy proof and cost model; phase 1 hosted Supabase role/policy checks, real browser acceptance and sandbox Paystack; no validated production capacity yet. Later-phase user auth/claim, written responses, add-ons, wallet, ads, progression, referrals, media, keepsakes, custom download/print controls, campaigns, pricing administration and enterprise functionality are not implemented. Full privacy/retention, market/legal, support and moderation procedure need approval. Current roles for pricing/analyst/support are explicitly reserved. Analytics projection foundation is not a full reporting dashboard. Existing CSP needs formal review/hardening before public launch. See test report and release runbook.
