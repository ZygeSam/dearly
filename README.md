# Dearly v2 — digital appreciation letters

Dearly is an appreciation and kindness platform.

**Phase 0/1 production foundation** · based on the original Christmas MVP and Dearly Consolidated PRD v2.0 (2). Dearly is the approved temporary working name. This branch is a production-oriented foundation, not an approved live launch.

## Run the local app

Requires Node.js 22+ (24 recommended), npm and Git.

```sh
npm ci
npm run dev -- --hostname 127.0.0.1
```

Open **http://127.0.0.1:3000**. No Supabase/Paystack credentials are needed for the local guest flow. The embedded PostgreSQL-compatible database is development-only, stored under ignored `.dearly-data/`. Free links default to seven days in development, then archive without losing the letter. Configure duration with `LETTER_LINK_EXPIRY` in `.env.local`. No automatic content purge. Paystack stays disabled; there is no default market, currency or pricing.

1. Create a free Wax-Sealed Letter. Preview saves a private server draft.
2. Publish and save the one-time private recipient link; open it in a different browser context.
3. Reveal/skip/replay, read text-only, send a structured reaction, or report.
4. Sign in to a verified creator account, then move your guest letters into it. **My letters** and published-letter management require sign-in.
5. Explore the premium Frosted Window and Christmas Tree examples; checkout is disabled by default.

Local URLs work only on your machine. Keep test content synthetic. To reset local data, stop the server and delete only the ignored development data directory.

## Configure link expiry

Add or edit one server-only setting in your existing `.env.local` (do not overwrite your other credentials):

```dotenv
LETTER_LINK_EXPIRY=30s
```

Choose a positive whole number and a suffix: `s` seconds, `m` minutes, `h` hours, or `d` days (e.g. `15m`, `2h`, `7d`). The maximum is 3650 days. Restart the server after changes. The setting applies only to **newly published free letters**; already published links and verified paid terms are unchanged. Link rotation never extends expiry. Expiry is enforced by the database clock on each read and reaction/report, independent of scheduler timing. The creator retains the archived message; no automatic purge. An already delivered document cannot be recalled.

The embedded development DB automatically applies the additive migration. If you configured Supabase, apply `supabase/migrations/202612230003_link_expiry.sql` once using the migration ledger before starting the updated app (after the first two migrations). Back up and use staging first. Hosted staging/production requires an explicit duration and still requires release approval. See [hardening notes](docs/production-hardening.md).

## Phase 2A: optional creator accounts

Guest use and recipient reading still work with `ACCOUNT_AUTH_ENABLED=false` (the default). With a configured Supabase staging Auth project, verified email/password and optional Google sign-in enable cross-device access to server-saved letters. Existing guest letters can be moved only through an explicit confirmation in the account screen. No changes to existing recipient links or expiry dates. See [Phase 2A configuration and acceptance](docs/phase2a-accounts.md) for the migration, signup/reset email templates and Google configuration, SMTP, test plan and rollout gates.

## Creator archive and free trial allowance

```dotenv
ACCOUNT_AUTH_ENABLED=true
GUEST_FREE_TRIAL_LIMIT=3
REGISTERED_FREE_TRIAL_LIMIT=1
PAYSTACK_MODE=disabled
```

`GUEST_FREE_TRIAL_LIMIT` and `REGISTERED_FREE_TRIAL_LIMIT` independently configure lifetime successful free publications (0–10000). The former falls back to legacy `FREE_TRIAL_LIMIT` when absent. A verified account gets its own quota and claiming guest letters does not consume it. A signed guest browser quota survives claim and sign-out. New free publication is atomically rejected when exhausted; writing and saving drafts remain available. Existing recipient links remain unchanged. See [creator flow and trial policy](docs/creator-trials.md).

## Checks

```sh
npm run check:architecture
npm run typecheck
npm run lint
npm test
npm run test:http
npm run test:http:expiry
npx playwright install chromium
npm run test:e2e
npm run test:e2e:expiry
npm run build
npm run test:release
npm run test:pwa
```

`test:http` and `test:http:expiry` use separate temporary databases on port 3102; the latter validates a real five-second deadline. Browser tests use ports 3100 (core) and 3103 (15-second expiry); PWA uses port 3101 and the built app. Test launchers replace inherited Supabase and payment credentials, release flags, analytics and guest/job secrets before Next loads environment files. They refuse an already running server. Rebuild after development-server tests before production release/PWA checks. Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` only for a compatible installed Chromium. Release and PWA tests deliberately start a fail-closed, unconfigured production app.

## Architecture

One Next.js modular monolith, one PostgreSQL database, one release. The application runtime is stateless in deployed environments. Module APIs, repositories/provider ports and explicit dependency composition are used instead of microservices, generic repositories or a framework-heavy domain model.

- `src/app/`: HTTP/page adapters; no direct database calls. `(site)` uses the creator/marketing shell; `open` uses a minimal, recipient-only server layout, including plain-text and unavailable states. Public URLs remain unchanged.
- `src/modules/`: letters, catalogue, commerce, identity, recipient, moderation, administration, lifecycle, audit; domain and application boundaries independent of frameworks.
- `src/composition/`: wires concrete adapters to module contracts.
- `src/shared/`: genuinely shared domain errors, database/crypto and deployment gate.
- `src/components/`: existing UI and shared reading view; v2 dashboard/management/reactions.
- `supabase/migrations/`: existing migration preserved; additive v2 schema, scoped RPCs, transactional outbox, indexes, versioned price/policy.
- `tests/`, `scripts/`: unit, PostgreSQL-compatible integration, HTTP, browser and staged load harness.

See [implemented architecture](docs/v2-implementation.md) and the [approved blueprint](docs/production-architecture-blueprint.md). The blueprint is a design target, not a claim that later phases are implemented.

## Security and release

Published links are random 256-bit bearer credentials; only the SHA-256 hash is stored. Raw links cannot be retrieved; replacing a link invalidates the previous link. Previously published v1 links remain valid until expiry/revocation/deletion. Guest drafts use signed HttpOnly cookies; clearing site data loses the ability to claim unlinked guest letters. The archive and published-letter management require a signed-in verified account. No end-to-end encryption claim. Recipient/owner routes and APIs are no-store and non-indexable. Service workers cache only static assets and the generic offline shell.

Use [deployment and operations](docs/deployment.md), [production runbook](docs/runbooks/production.md), and [test report](docs/test-report.md). Production build requires a real Supabase project, secure origin, secrets, trusted ingress and explicit release approval; there is no production embedded database fallback. Live payments are disabled in code. Original repository: https://github.com/ZygeSam/digital_appreciation_letters.git.

## Import the Git history

The delivered archive contains an editable source tree and `Dearly-v2.git.bundle`. To clone the actual branch with the original history:

```sh
git clone --branch build/v2-modular-monolith Dearly-v2.git.bundle Dearly-v2-git
cd Dearly-v2-git
git remote set-url origin https://github.com/ZygeSam/digital_appreciation_letters.git
```

Alternatively, fetch the bundle into your existing repo and review the branch before merging. Nothing has been pushed to GitHub.
