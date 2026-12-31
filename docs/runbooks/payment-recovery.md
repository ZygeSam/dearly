# Recovering a checkout

A member who has closed the checkout tab can open My letters, expand Order history & receipts, and choose Check payment status on a pending order. This opens the existing payment return page. The server checks the current account and resolves the order UUID against that owner before verifying the original processor reference. It never starts a new checkout. A member whose account changed must sign back in to the original account.

* For a pending transaction, use Check again. Never create a replacement order merely because a callback timed out.
* For a verified wallet payment, open the wallet and review the balance and recent activity. A verified letter purchase returns to the preview if the draft is available, or to letter management otherwise.
* On a discrepancy, keep the order pending for reconciliation. Use order IDs and redacted server request IDs for support. Never ask for private share links, credentials, full card data or message text.
* Extension eligibility comes from the signed-in member’s letter page and the point-use ledger. A missing ledger result disables the extension action while leaving the archive accessible. The database still enforces one extension per eligible letter.

## Verification

Run `npm test` for automated database and webhook tests. The payment-events test uses generated test credentials, an isolated local database and simulated provider responses. It checks a bad signature, incorrect amount, retry, duplicates, and refund. The opt-in hosted Paystack checkout test is a separate exercise requiring test credentials and a successful manual simulator checkout. Do not use live keys.

Run `npm run test:e2e -- tests/e2e/wallet.spec.ts` against an isolated development server to test order recovery and extension visibility. The browser fixtures simulate member identity and payment responses.

## Delivery worker

The authenticated jobs endpoint returns aggregate response alert counts. Accepted means a provider accepted a request. Retry counts attempts reported for retry, including attempts that reach the database limit. Gone indicates an obsolete push subscription. Skipped indicates a suppressed job. Stale indicates an expired or replaced lease whose result was ignored. The mail worker has separate delivery and bounce counters.

If one delivery worker fails, the jobs endpoint returns 503 after both workers settle. Inspect the unavailable worker and retry through the normal scheduler. Keep the same delivery identifiers for retries. Do not log email addresses, subscription URLs or message contents. The endpoint dispatches notifications, so never call it as a read-only health check.

Before release, verify the public HTTPS webhook and signed events against the intended sandbox project, reconcile the order and wallet on that project, and check mail and push with consenting test accounts. Local route tests cannot establish that a provider reached the deployed endpoint.
