# Phase 2B ? Plan selection and integrations

When a verified allowance reaches zero, the editor, preview (including the last published link) and member dashboard show the same sample plans. Choices live in session storage under the active identity. A guest choice stays separate after sign-in. No purchase, trial reset, charge or entitlement occurs. Prices are illustrative NGN minor units in src/modules/catalogue/public.ts. Approved checkout items still come from the existing catalogue.

## Adding providers

- Payments use PaymentProvider and paymentRouter. Register adapters in src/composition/commerce.ts. Keep historical processors enabled for verification. Legacy dearly-<48 hex> references belong to Paystack. Future adapters use dearly-<provider>-<48 hex> with a lowercase alphanumeric ID of up to 20 characters starting with a letter. Implement and test each signed webhook separately. Never retry an unresolved charge with another processor.
- Transactional email uses EmailProvider in src/modules/notifications/public.ts. Resend is opt-in through EMAIL_PROVIDER, EMAIL_FROM and RESEND_API_KEY. See the transactional email section for event triggers and activation. Supply a stable message ID across retries. Provider acceptance does not establish delivery. Supabase still owns verification and reset codes.
- Database adapters implement Database.rpc and register in src/shared/infrastructure/database.ts. Update readiness checks when adding one. Blank DATABASE_PROVIDER keeps automatic selection. PGlite is for local use. Supabase requires complete configuration. Each adapter must preserve the versioned RPC contract, transaction semantics, owner checks and error mapping. MigrationTarget handles ordered versioned SQL. New database engines require compatible operations and migrations.

## Rehearsing a PostgreSQL transfer

Use PostgreSQL client tools with separate libpq service profiles, a protected working directory outside the repository and a dedicated empty target. The public schema archive contains private data. Restrict access and encrypt it. The tool uses no application environment file.

1. Quiesce writes, back up the source, and prepare compatible roles, extensions and auth identities on the target. Preserve user IDs. Auth, secrets and object storage are outside the public schema.
2. Run `node scripts/database-transfer.mjs export dearly_source /secure/dearly.dump`. It refuses to overwrite an existing file. Discard incomplete archives after failed exports.
3. Run `node scripts/database-transfer.mjs inspect /secure/dearly.dump` and review the archive with pg_restore --list. Check dependencies, grants and function ownership. Only restore trusted archives.
4. Restore to a disposable, prepared target using pg_restore with --single-transaction --exit-on-error and an explicit target database. Resolve any schema, ownership or permission conflicts before cutover. Do not run the same migrations over a full restored schema.
5. Run `node scripts/database-transfer.mjs verify dearly_source dearly_target` with access to all rows. This compares public table names and counts. Separately verify row contents, sequences, policies, grants, RPC definitions, session handling, guest claims, links, allowances and payment references.
6. Switch configuration after a successful rehearsal. Keep the previous source intact and read-only. Reconcile any new writes before rollback. Switching configuration alone never copies data.

## Phase 2B.2 ? Transactional email

See [email routing and monitoring](mail-routing.md) for the current multi-provider setup after migration 036.

Apply [migration 008](../supabase/migrations/202612240008_member_mail.sql) after 007. The queue starts disabled. Configure EMAIL_PROVIDER=resend, RESEND_API_KEY and EMAIL_FROM on the server. Keep the existing authenticated POST /api/jobs schedule running once per minute. Restart the server after configuration changes. Use an isolated staging database and controlled inboxes for the first delivery check.

The database owner can start queueing new events with this statement.

~~~sql
update public.mail_settings set enabled_since=now() where enabled_since is null;
~~~

Set enabled_since to null to pause new events and claims. An in-flight send may still complete. Re-enabling skips older queued events. Do not enable during a data restore.

- One welcome for a newly verified identity opening its first session within 24 hours of confirmation. Existing users confirmed before activation are excluded.
- One receipt or refund notice per member purchase status transition, deduplicated by purchase and event type. Guest checkout addresses are not retained. Trial plan selection does not create a purchase.
- Recipients come from the current verified account. No letter text, links, passwords or verification codes enter the outbox. Supabase continues to handle authentication mail.
- Each job run handles up to two operations. The worker leases each row for two minutes. It retries definite failures up to five total attempts and holds ambiguous sends for review. After Resend acceptance it polls delivery status up to twelve times without resending. Backoff doubles from one minute to one hour. The queue stops processing events after twelve hours.
- Review unconfirmed, bounced and failed events before intervention. Check the existing provider message first to avoid duplicates. Delivery means the provider reported delivery or subsequent engagement. It does not prove readership.

Use a privileged SQL session for aggregate monitoring.

~~~sql
select kind,state,count(*),min(created_at) as oldest
from public.mail_outbox group by kind,state order by kind,state;
~~~

See [Resend message retrieval](https://resend.com/docs/api-reference/emails/retrieve-email) and [idempotency keys](https://resend.com/docs/dashboard/emails/idempotency-keys).

## Phase 2B.3 ? Payment sandbox

Paystack remains the default. Flutterwave Standard v3 supports NGN sandbox purchases through the existing premium letter checkout. There is no live mode or automatic processor failover. The sample choices remain separate from the versioned checkout catalogue. See Phase 2B.4 for sandbox bundles.

1. Use an isolated staging environment with a canonical HTTPS APP_BASE_URL, migrations through 008, and an approved test product, enabled price version and active price book. Set DEFAULT_MARKET to the matching two-letter market and DEFAULT_CURRENCY to NGN.
2. Set PAYMENT_DEFAULT_PROVIDER=flutterwave and FLUTTERWAVE_MODE=test. Configure FLUTTERWAVE_SECRET_KEY with a v3 test secret and FLUTTERWAVE_WEBHOOK_SECRET with a separate random secret of at least 32 characters. Configure the same secret hash for the v3 webhook at /api/webhooks/flutterwave. Keep credentials server-side. Restart the server.
3. Confirm /purchase/return handles tx_ref. The browser status never grants access. The server compares the processor transaction ID when stored, reference, amount, currency, order and letter metadata. Nonmatching or missing metadata fails closed.
4. Test a successful payment, cancellation, duplicate callback, delayed webhook, incorrect amount, admin reconciliation and a full refund. The admin refund form checks an existing Flutterwave refund ID. It cannot issue money. Pending refunds require another check. Only confirmed full refunds are applied. Partial or ambiguous refunds require manual review.
5. Keep old providers configured when changing the default. Pending checkouts reuse their persisted reference and checkout URL. Concurrent starts are coalesced per process. Confirm provider retry behavior on multiple staging instances before launch.

Provider references include [Standard checkout](https://developer.flutterwave.com/api/charge/standard), [verification](https://developer.flutterwave.com/api/transactions/verify-transaction-with-tx-ref), [v3 webhooks](https://developer.flutterwave.com/docs/webhooks), [refund states](https://developer.flutterwave.com/docs/payment-operations/refunds) and [Paystack refunds](https://paystack.com/docs/api/refund/).

## Phase 2B.4 ? Pricing, checkout and publication credits

Open /pricing from the footer. With no configured plans, the sample choices stay in the tab. In local development with Paystack test credentials, the selected sample can also open a hosted test checkout. Only active, versioned products from the configured market can start checkout. A saved draft is required. A guest can buy a single Wax-Sealed Letter. Bundles require a verified account.

### Sandbox setup

1. Apply [migration 009](../supabase/migrations/202612240009_letter_plans.sql) once after migrations 001 through 008. Back up the sandbox first. This changes the product constraints to allow multiple credit quantities for the same template.
2. On a fresh disposable sandbox only, run [sandbox-prices.sql](../scripts/sandbox-prices.sql). It deliberately fails on a conflicting NG/NGN book. For an existing catalogue, add the products and price versions to its price book separately. The example prices are NGN 750, 3,000 and 7,500 for one, five and fifteen letters. After 014, the sandbox prices give paid guests 30 days. Signed-in members who spend a purchased point have no automatic link expiry.
3. Set LETTER_PLANS_ENABLED=true, DEFAULT_MARKET=NG and DEFAULT_CURRENCY=NGN. Configure at least one test processor and its webhook as described above. Restart the app. Keep the flag enabled while there are pending payments or outstanding credits. Turning it off switches the app back to the pre-009 payment and publication functions.
4. Review a plan, write a letter, then choose an enabled processor at /checkout. Verify that checkout returns to /purchase/return and that the original browser can reopen the draft. Reconcile uncertain transactions before retrying. A sample selection or callback URL alone cannot grant access.

### Accounting rules

The purchase snapshots the quantity and access duration. A paid purchase contributes its quantity once. Publishing consumes complimentary letters first, then the oldest available paid credit for that owner. A failed publication does not spend a credit. The credit_spend table records the funding purchase per published letter. A full refund, reversal or dispute removes the unused balance and disables active links funded by that purchase. An unrelated complimentary link remains available. Premium reveals continue to use their own per-letter entitlements.

The tests use local PGlite and simulated API responses. Check hosted permissions, processor redirects, callbacks, receipts and simultaneous requests across staging instances before any release.

## Local Paystack checkout preview

With NODE_ENV=development, APP_ENV empty, APP_BASE_URL pointing to a local HTTP loopback origin, PAYSTACK_MODE=test, a test secret and LETTER_PLANS_ENABLED off, /pricing and exhausted trial prompts offer Continue to Paystack. A blank callback uses /purchase/return on the configured local origin. Enter a test email on the selected plan. Only the server selects the NGN amount. The hosted test transaction is verified against that plan and the original browser identity on return. This preview creates no purchase, receipt, credit or publication entitlement. To exercise actual sandbox fulfilment, configure the versioned catalogue and migration 009 above.
