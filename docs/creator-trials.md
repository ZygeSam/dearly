# Creator trials — separate guest and registered allowances

## Upgrade

1. Stop Dearly, back up Supabase, and preserve your existing environment and guest secret.
2. Apply migration 007 (`supabase/migrations/202612230007_separate_allowances.sql`) after 001–006, in a single transaction. It is rerunnable; earlier migrations may not be. Confirm the correct Supabase project. Deploy this version after the migration and drain earlier instances before serving writes.
3. In the project root's `.env.local`, set:

```dotenv
GUEST_FREE_TRIAL_LIMIT=3
REGISTERED_FREE_TRIAL_LIMIT=1
```

Each limit is an integer from 0 through 10000. Explicit zero disables that principal's complimentary publications. Local defaults are guest 3 and account 1; hosted staging/production require both values. If `GUEST_FREE_TRIAL_LIMIT` is absent, the old `FREE_TRIAL_LIMIT` remains a guest-only alias. The new name takes precedence. Restart after changes. Keep Paystack disabled. A limit change affects new publication, not previously published links or recipient access.

## Expected flow

- An anonymous guest can create, preview, and publish within their own browser's allowance. Guest archive access is blocked; a verified account is required to manage server-saved letters.
- A new verified account (email/password or Google) gets its own configured member allowance. Claiming previously sent guest letters never consumes the member allowance, and transferring a draft does not consume a trial; publishing the draft while signed in uses the member allowance. Existing guest recipient links and expiry dates do not change. Explicit claim remains necessary.
- Signing out does not replenish guest allowance after a claim. Guest draft ownership is rotated, but a separately signed quota identity persists in the cookie.
- Once a principal has exhausted their allowance, writing and saving drafts remain possible; live preview stays blurred, the preview button is disabled, free publication is blocked server-side, and configured pricing options show. Guests also see the registration invitation. Members see their remaining allowance in My letters.
- Unavailable or invalid quota responses are not interpreted as exhausted. Sending fails closed with a retry. Recipients never see the creator quota or need an account.

## Data migration and limits

A durable service-only ledger records each successful free publication with the principal that spent the allowance, before commit. Unique letter IDs prevent duplicate counts. Owner-indexed count scans at most the configured limit. Per-quota and owner transaction locks enforce the final slot across competing drafts and claims. Expired, revoked, deleted or transferred letters never refund a spent trial. The ledger is not exposed in recipient or creator DTOs. Hard purge/retention of quota history requires a future approved policy.

Existing free publication rows are backfilled using their stored current owner. Before 007, guest ownership was cleared when claiming; those rows cannot reliably be attributed to the former guest versus an account publication. The upgrade conservatively retains their existing account usage and does not reset historical counts. New publications and claims always use distinct allowances. Previously cleared guest cookies cannot be recovered. Clearing cookies or new browser profiles can create new anonymous identities, just as before; this is not a verified-person quota. Never rotate/reset guest secret to repair usage.

## Test

1. In a fresh browser use a guest quota of 1. Publish once and confirm `GET /api/trials` gives `{"limit":1,"used":1,"remaining":0}`. Create a further draft; preview/publish is blocked.
2. Create a new account or use Google with a new verified identity. Verify sign-in, explicitly claim guest letters if prompted, and open My letters. `GET /api/trials` returns `{"limit":1,"used":0,"remaining":1}`.
3. Publish a free letter as that account. Remaining becomes 0 and later free sends are blocked. Other verified accounts still have their own quotas.
4. Sign out. Guest usage remains exhausted. Previously published recipient links open anonymously before expiry. Revoke or delete an account letter; member usage is not refunded.
5. Change GUEST_FREE_TRIAL_LIMIT to 10 and REGISTERED_FREE_TRIAL_LIMIT to 2, restart, and verify the respective remaining counts in that session. If a value appears stale check shell variables and .env.development.local overrides.
6. If the app shows an account error, open `/api/account` in the same browser. A valid `signedIn:true` means account session verification succeeded. Retry using the on-screen button; a guest lookup failure does not block My letters. A response `database_upgrade_required` means the required versioned RPC or a dependency is missing (migrations 001–007), or the Supabase schema cache is stale. Run `NOTIFY pgrst, 'reload schema';` in SQL Editor after correctly applying pending migrations. `database_access_configuration` indicates a server database credential/privilege issue. Use safe request references and sanitized database error logs; do not share keys, cookies, token codes or letter contents.
7. Browser flow tests use mocked auth APIs. Hosted Supabase and Google must be verified with your own test identities. Production capacity remains unverified.

`npm run test:http:trials` tests a guest quota of 10 using an isolated synthetic database. Unit and database integration tests cover independent member quotas, concurrency, claim transfer, signed browser quota rotation and schema upgrades.
