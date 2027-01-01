# NOWPayments on Dearly

Use the USD catalogue for crypto checkout. Choose a coin and network on the hosted invoice. Availability and minimums depend on the network. A USD price does not enable card payments.

Set NOWPAYMENTS_API_KEY and NOWPAYMENTS_IPN_SECRET on the server only. Use NOWPAYMENTS_MODE=sandbox with separate sandbox credentials and a public HTTPS APP_BASE_URL in staging. Set NOWPAYMENTS_ENABLED=true only when ready to accept callbacks. Live mode requires production, PRODUCTION_RELEASE_APPROVED, COMMERCIAL_HOSTING_APPROVED and LIVE_PAYMENTS_APPROVED. Check other provider settings before changing shared approvals. Keep LETTER_PLANS_ENABLED and WALLET_ENABLED enabled for plan and wallet orders.

Set the dashboard callback to https://dearly-8b85.onrender.com/api/webhooks/nowpayments for production, Classic format, with retries. Each invoice also sends its callback URL. Disabled environments reject notifications. Do not disable processing while invoices are outstanding without arranging manual reconciliation.

Verify a test order in the sandbox before enabling live checkout. Confirm the redirect, payment ID, USD amount, invoice and final status. Check the order and wallet or plan once, then repeat verification. Admin > Payments accepts the numeric NOWPayments payment ID for missed notifications. Partial or short payments stay pending. Investigate failed, expired and split payments in the merchant dashboard. Do not ask the customer to pay twice. Extra funds require manual review and do not grant extra credits. Refunds must match the credited payment ID.
