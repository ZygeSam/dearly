# Dearly payment providers and ambassador withdrawals

The Free card requires no checkout. Paid plans and packs use the selected market's server-side price book. Provider support for international cards depends on account approval. The app does not convert prices across currencies.

## Test configuration

Set server-only values in the local environment or a non-production Render service. Use a public HTTPS APP_BASE_URL without a trailing slash for hosted checkout. No secrets belong in browser code or Git.

| Service | Environment values | Callback under APP_BASE_URL |
| --- | --- | --- |
| Paystack banks | PAYSTACK_MODE=test, PAYSTACK_SECRET_KEY, PAYSTACK_BANKS_ENABLED=true | No callback required for resolution |
| Paystack transfers | PAYSTACK_TRANSFERS_ENABLED=true on a transfer-enabled test business | /api/webhooks/paystack |
| Bachs | BACHS_MODE=test, BACHS_SECRET_KEY (sk_sandbox_ prefix), BACHS_WEBHOOK_SECRET | /api/webhooks/bachs |
| Stripe | STRIPE_MODE=test, STRIPE_SECRET_KEY (sk_test_ prefix), STRIPE_WEBHOOK_SECRET | /api/webhooks/stripe |

For Bachs use a one-off checkout with merchant-paid fees. Subscribe to collection.succeeded with the v2 signature header. For Stripe subscribe to checkout.session.completed and checkout.session.async_payment_succeeded. Confirm that the checkout currency and amount match the order. Foreign card payments can use the configured currency. Do not enable automatic conversion that changes the price in collection events. Additional refund and dispute events on these two providers require manual review. Use PAYMENT_DEFAULT_PROVIDER to rank available processors. The catalogue requires a configured market and currency.

## Payout operations

The ambassador opens Referrals, resolves a Nigerian account, checks the returned name and saves the recipient. Name resolution does not independently prove ownership. The app stores a Paystack recipient token, bank, name and last four digits. Removing an account removes it from Dearly. Paystack keeps its own recipient records and existing payout snapshots remain for audit.

A finance administrator checks the masked destination and approves each request. Approval dispatches once, then OTP confirmation if required. Leave OTP enabled. Subscribe to transfer.success, transfer.failed and transfer.reversed. The webhook verifies the transfer by reference, and the jobs endpoint checks outstanding transfers daily. Use Check transfer after any timeout. A submitted transfer with an unknown result stays reserved. Confirm its status with Paystack before any manual remediation. Never retry by inventing another reference. Failed and reversed payments release the reservation. Paystack fees and stamp duty are borne by the business. Confirm actual fees in the provider statement.

Production providers require existing production and commercial release approvals, LIVE_PAYMENTS_APPROVED, matching live credentials, webhook secrets and provider mode live. Paystack additionally requires timestamped webhooks, a funded transfer-enabled business, PAYSTACK_TRANSFERS_ENABLED and PAYSTACK_LIVE_TRANSFERS_APPROVED. Reconfirm bank accounts when changing modes. No live approval flag is set by this migration.

## Verification

Exercise the full hosted return and signed webhook on a separate test environment before live use. Confirm one credit, subscription or payout per successful order even when a webhook is delivered twice. Check provider-specific payment limits and refund operations before activating a new market.
