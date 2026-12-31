# Dearly Phase 2 staging

## Upgrade the configured sandbox from 013

On 24 December 2026, dearly-dev received [the manual 014 upgrade](../scripts/phase2-member-access.sql) and all three NGN test prices. Do not rerun the manual scripts there. The 014 transaction is for a database at 013 with the approved products, an active NGN book and no matching prices. It includes migration 014 and checks the pack details before enabling the three prices. Skip the standalone migration when using this transaction. New projects using migration tooling should apply 014 after 013 and configure prices separately.

Signed-in creators can choose to spend a purchased point even with free sends remaining. Paid member letters have no automatic expiry, including after spending the last point. Free sends and promotional sends expire. Paid guests receive the guest duration in the price version, set to 30 days in this sandbox. Historical links retain the expiry recorded at publication. Revocation, deletion, moderation and payment reversals still apply.

## Install

Back up the staging Supabase project and confirm it has migrations 001–009 only. Apply 010, 011, 012 and 013 in order using the migration tooling. For manual SQL Editor installations, [the combined transaction](../scripts/phase2-staging.sql) runs those four migrations once. Use one method. The manual transaction does not update the Supabase CLI migration ledger. If any of 010–013 are already installed, apply only the missing files in order.

Deploy the updated worker with the application before enabling responses. Older workers cannot render response mail. Keep live payments disabled. Set these values in the isolated test environment after migration.

```dotenv
ACCOUNT_AUTH_ENABLED=true
LETTER_PLANS_ENABLED=true
WALLET_ENABLED=true
PRIVATE_RESPONSES_ENABLED=true
PRICING_ADMIN_ENABLED=true
DEFAULT_MARKET=NG
DEFAULT_CURRENCY=NGN
PAYSTACK_MODE=test
LETTER_LINK_EXPIRY=7d
WALLET_EXTENSION_DAYS=7
```

Restart. For hosted staging use APP_ENV=staging, an HTTPS origin and the remaining [deployment settings](deployment.md). Configure the test processor, callback and webhook per [provider setup](phase2b-providers.md). Enable the outbox and schedule the authenticated jobs worker only for controlled inboxes. Keep letter plans and wallet routing active while test orders remain open. Production payment and wallet modes remain blocked.

## Verify

1. Check /api/ready. In /admin use an allowlisted MFA account with pricing_admin or super_admin. Create the first pack with a new code or choose an existing product. Enter the amount in minor units and check the effective date. Saving creates an active regional book if missing. A disabled version removes the product from sale at its effective date. Each point funds one Wax-Sealed Letter. Guest access terms are saved at purchase. Paid member links have no automatic expiry.
2. In /dashboard select Add points. Verify that an abandoned or pending checkout grants nothing. Complete a sandbox payment, verify the callback and webhook, and confirm a single balance increase. Check across devices. The default order is free sends, expiring promotional points, then purchases. A signed-in creator can explicitly spend a purchased point first. A successful publication spends one point after the free allowance runs out. A refund removes outstanding points from the pack and disables active letters funded by that pack.
3. A super_admin can award promotional points to a confirmed member UUID with an expiry and reason. Inform the member of expiry before issuance. Each promotional send gives seven days of access. Test expiry, simultaneous publication from two tabs, repeated callbacks, refund and reversal. The dashboard shows the last 30 events.
4. To test extensions, set WALLET_EXTENSION_DAYS to an approved integer from 1 to 365 and restart. One point extends a currently published, unexpired Wax-Sealed Letter once. Verify duplicate attempts spend nothing and a refunded extension restores the original expiry.
5. Open a member’s letter in another browser. Test guest reading and quick reactions. A written response requires a different verified account. Keep the original tab open during sign-in. The draft is held in memory for up to 15 minutes. Review before sending. Check private inbox isolation, opt-in generic email, hide, block, report, moderator review, and letter deletion. The inbox displays the latest 50 visible responses. Expiry stops new replies. Letter deletion purges associated responses.

## Remaining release work

Hosted account recovery, processor and email delivery, parallel transactions across hosted instances, permission checks, and operating policies still require acceptance. Advertising and paid ad removal remain unimplemented. The only point-funded add-on here is link extension. No live credentials or production approval are supplied by this change.
