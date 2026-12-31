# Delivery checks

Use `npm run check:delivery` from Dearly. It reads the environment and fills missing settings from .env.local. It does not contact providers, send email, call jobs or access customer records. Exit code 1 means staging configuration is incomplete. A local HTTP origin will intentionally fail the staging check. Matching settings do not establish provider reachability.

## Staging

Use a separate HTTPS staging app and a sandbox database. Set APP_ENV to staging and use the same canonical HTTPS origin for APP_BASE_URL and NEXT_PUBLIC_APP_URL. The Paystack test webhook points to /api/webhooks/paystack. The browser returns to /purchase/return. Leave live credentials disabled. Do not use localhost as a provider webhook destination.

Confirm the provider receives a successful response for an authorized test event. Match the verified purchase to the correct order and check wallet history. Replay the event and verify that the balance stays the same. Keep processor references, signatures and private links out of logs. The local payment-events integration test is a deterministic check with a simulated processor.

## Email

RESEND_API_KEY sends mail. The delivery tracker uses RESEND_STATUS_API_KEY when supplied, otherwise it uses the sending key. Keep these credentials server-side. HTTP 401 or 403 on status lookup means delivery cannot be confirmed through that credential. Check the provider's delivery record for the original message before considering a retry. Do not send another copy to determine whether the first arrived.

The default test run skips the real-inbox test. The opt-in test requires the single permitted RESEND_TEST_INBOX and a unique DEARLY_DELIVERY_TEST identifier beginning with dearly-. Leave that variable unset during everyday development. Use only after explicit approval for a real email. The jobs endpoint processes queued messages and must not be used for isolated tests.

## Push

Run the production build and `npm run test:pwa` for private cache and notification handling checks. The notification test intercepts display and window opening in the worker. It does not prove external push delivery.

For device testing use an ordinary Chrome window, a secure origin or localhost, and an opted-in account. Enable notifications in the member response panel. Permission to display a notification and registration with the push service are distinct. An AbortError during subscription means registration did not complete. Check network access to the push service and browser notification settings. Do not log endpoints or subscription keys. Only count a remote test as delivered after an authorized send and receipt on the registered device.

A click should open My letters at the response inbox. A notification must contain no private names, response text or bearer links.
