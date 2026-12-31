# Dearly transactional email

## Configuration

Migration 036 adds server-side routing and monitoring. Credentials belong in server environment variables only. Use the same verified sender in EMAIL_FROM across services. Set APP_BASE_URL to the HTTPS application origin for the template links. Redeploy after changing environment variables.

Set EMAIL_PROVIDER to auto for Resend, Brevo, Postmark, Mailgun and finally Nodemailer SMTP. A named API provider is preferred first in automatic mode. Missing providers are skipped. The disabled setting stops the worker. The older EMAIL_FALLBACK_PROVIDER variable is not used.

| Provider | Secrets and settings | Connection check |
| --- | --- | --- |
| Resend | RESEND_API_KEY and optional RESEND_STATUS_API_KEY | List domains with the read key |
| Brevo | BREVO_API_KEY | Read account |
| Postmark | POSTMARK_SERVER_TOKEN | Read server |
| Mailgun | MAILGUN_API_KEY, MAILGUN_DOMAIN and MAILGUN_REGION (us or eu) | Read domain |
| Nodemailer | SMTP_HOST, SMTP_USER, SMTP_PASS and SMTP_PORT (465 or 587) | TLS and authentication |

Nodemailer requires a separate working SMTP account. Use a different underlying service for resilience. Keep provider-level tracking disabled unless separately authorised. The optional Dearly image remains opt-in. Authentication messages are managed in Supabase Auth separately.

## Operations

Open Admin > Email delivery with an allowlisted MFA session and the super_admin role. Check connections does not send email. An access denial on a restricted read key does not establish a sending failure. The dashboard shows latest results, cumulative attempt counts, last send issue and queued or held totals. It refreshes once per minute while visible. A check becomes overdue after 30 minutes.

Automatic mode skips unconfigured services and tries the next on provider unavailability, access failure and quota errors. Choosing a named provider pins new attempts to it with fallback disabled. Save route records an audit entry. Changing the route cannot recall an in-flight send. Resend status queries stay on Resend. Other services report acceptance only, with no inbox delivery inference.

Schedule authenticated POST /api/jobs once per minute using JOBS_SECRET. The worker claims up to two jobs per invocation, and one invocation per 15 minutes claims connection checks. Provide sufficient worker execution time for sequential failover. A stalled scheduler cannot update checks. Use an external uptime check for the scheduler itself.

If acceptance is uncertain, the routing reservation prevents a second send. Check mail_routes by job ID and reconcile with the provider logs before taking manual action. Reservations expire after 30 days, beyond the normal 12-hour queue window. An unresolved reservation is counted as held after two minutes. Do not replay historical mail.

## Activation

Verify sending domains, approval for the recipient population and provider limits. Run a controlled staging delivery before using the database-owner activation instructions in [Phase 2B](phase2b-providers.md). Enabling the worker does not enable the database queue. No credentials or real recipient data are required to preview templates.
