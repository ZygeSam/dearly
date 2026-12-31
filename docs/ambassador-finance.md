# Ambassador earnings and finance

Apply migrations through 023 in the target environment before enabling the programme. The isolated database replays migrations automatically. No provider keys are needed for the integration test.

Members can opt in under My letters / Ambassador programme. With REFERRALS_ENABLED, LETTER_PLANS_ENABLED and WALLET_ENABLED, an active ambassador in a configured test market can confirm a pack against cleared earnings. Existing production restrictions on letter plans remain. The exchange shares the payout reservation lock and uses a unique request key. A negative commission adjustment links to an internally settled order. Pending funds and reserved payouts cannot be spent. There is no processor charge.

Admin / Business reports / Finance requires the existing allowlist and MFA plus a finance or super_admin role. Choose a currency and load lifetime totals. Record direct costs, operating expenses and capital expenditure separately. Record fees manually. Do not re-enter commissions. Entries are append-only. Other ranking reports require super_admin.

The estimate counts currently paid direct orders and the redeemed proportion of each credit pack, rounded down in minor units. Remaining value stays unused. External sales exclude earnings exchanges. Refunds are shown separately. Commissions include pending accruals. Operating profit excludes CAPEX, tax and depreciation. These are lifetime management estimates, without period closes or bank reconciliation.

Run npm test -- --maxWorkers=1 and npm run test:e2e -- tests/e2e/wallet.spec.ts against the isolated test setup. The browser fixture simulates the APIs. The finance integration test uses the database functions directly.

See [period reporting and settlement review](operations-027.md) for migration 027.
