# Recipient-only flow update

The shared root header and footer previously appeared on bearer-link pages, including the creator's "My letters" navigation. Recipient routes now have an independent server-rendered layout, with a quiet non-interactive Dearly wordmark and small privacy/support links. Creator/marketing pages retain the existing shared navigation inside the (site) route group; URL paths and APIs remain unchanged.

Recipient journey:

1. Open the private link directly (no login, pricing, dashboard navigation, or app update prompt).
2. Reveal the letter or skip to its readable text.
3. Read, optionally acknowledge, replay, or report; generic "Share Dearly" does not share the bearer link.
4. Optionally follow a small "Write your own letter" link to enter the normal creator flow only after reading. The promotional card has been removed.
5. The text-only and JavaScript-disabled fallbacks use the same recipient layout. Missing/revoked links show the unavailable state without a creation prompt.

This is a presentation change. It does not change the access guards, schema, guest cookie, payment entitlement rules, no-store headers, or database configuration. Existing published links keep the same URLs.

## Updating the previous Windows source

Stop the dev server. Put the supplied patch in the project folder alongside package.json and use Git Bash:

```bash
git apply --check Dearly-Recipient-Flow.patch
git apply Dearly-Recipient-Flow.patch
rm -rf .next
npm run dev
```

If the check fails, don't force it. Preserve your source and configuration and use the complete updated ZIP in a new directory. Do not delete .env.local or .dearly-data. The patch does not touch them, package.json, package-lock.json or node_modules.

## Verification

The HTTP integration test checks absence of the creator header, footer and dashboard link on valid recipient pages (including with the creator's cookie), text-only and revoked pages; it checks presence of normal navigation on creator/marketing pages and existing ownership, publishing, reporting, reactions, expiry, link rotation/revocation and payment guards. Browser regression tests cover the same shell separation before/after reveal and no-JavaScript reading. Real-browser execution remains unavailable in this workspace and must run on Windows or CI.
