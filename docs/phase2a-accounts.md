# Phase 2A — Creator accounts: email/password and Google

This update retains the modular monolith and the existing Supabase Auth user IDs, letters, recipient links, guest claims, trial counts and expiry policy. It changes only account authentication and independent Dearly session revocation. Payments remain disabled. The recipient never needs an account.

## Apply the upgrade

1. Stop the development server. Back up the database and keep your existing `.env.local` and guest secret. Apply the project patch, or use the complete source ZIP in a new folder. No new npm dependencies.
2. In Supabase SQL Editor run the contents of **`supabase/migrations/202612230006_password_sessions.sql`** in a single transaction (precede with `BEGIN;` and end with `COMMIT;`). The migration is rerunnable and backfills existing account sessions without changing letters. It requires migrations 001–005; if you haven't applied them, repair the earlier schema first. For new databases apply all numbered migrations in order. For CI use the migration ledger, not manual SQL. Local embedded guest development runs new migrations automatically.
3. In your existing environment file, set the following without changing other values:

   ```dotenv
   ACCOUNT_AUTH_ENABLED=true
   GOOGLE_AUTH_ENABLED=false
   LEGACY_PASSWORDLESS_ENABLED=false
   APP_BASE_URL=http://localhost:3000
   NEXT_PUBLIC_APP_URL=http://localhost:3000
   PAYSTACK_MODE=disabled
   PRODUCTION_RELEASE_APPROVED=false
   ```

   Keep your existing Supabase URL, anon key and server-only service role key. Set the actual HTTPS origin and `APP_ENV=staging` on deployed staging. Keep the original `GUEST_TOKEN_SECRET`, free-trial limit and expiry policy. No market or currency defaults are introduced.

## Configure email/password in Supabase

1. Authentication → Providers → Email: enable email sign-in, new signups and **Confirm email**. Set password minimum length to 12; enable the password policy and leaked-password protection where supported. Keep appropriate rate limits and an OTP expiry (e.g. 10 minutes).
2. Authentication → URL Configuration: Site URL = exact Dearly origin (local `http://localhost:3000`).
3. Authentication → Emails → Templates: update **Confirm signup** and **Reset password** to use a typed code, not a magic link. Example signup:

   ```html
   <h2>Welcome to Dearly.</h2>
   <p>Enter this verification code in Dearly: <strong>{{ .Token }}</strong></p>
   <p>If you didn't request it, you can ignore this email.</p>
   ```

   Reset password:

   ```html
   <h2>Reset your Dearly password.</h2>
   <p>
     Enter this password reset code in Dearly: <strong>{{ .Token }}</strong>
   </p>
   <p>If you didn't request it, you can ignore this email.</p>
   ```

   Configure custom SMTP for production delivery. A password change notification is recommended. Existing Magic link or OTP templates can remain unchanged; legacy issuance and verification are disabled by default.

4. Start Dearly. Use Create account, add email/password, verify the code, and open My letters. Create a letter and sign out. Sign in with email/password. A previous passwordless user can use Forgot password to establish a password on the same verified account.

## Enable Google

1. Open Google Cloud / Google Auth Platform. Configure branding, audience (external/test users for staging), and basic email/profile/OpenID access.
2. In Clients create OAuth client ID → Web application. Copy your Supabase Google provider's **Callback URL** from Authentication → Providers → Google (typically `https://YOUR_PROJECT.supabase.co/auth/v1/callback`) into Google's Authorized redirect URIs. Add the Dearly origin to Authorized JavaScript origins.
3. Enter Google's Client ID and Client Secret in Supabase's Google provider configuration and enable Google. Store these values in Supabase, not in Dearly's public env.
4. In Supabase Authentication → URL Configuration → Redirect URLs add `http://localhost:3000/account/google/callback` and the exact approved staging callback, as needed. The SDK adds its PKCE flow query parameter. Use exact origin/path allowlists and do not broadly wildcard production origins. Adjust the allowed callback according to the provider's redirect validation if it requires an explicit query glob.
5. Set `GOOGLE_AUTH_ENABLED=true` in Dearly and restart. Click Continue with Google and choose your test user. Sign in returns to `/account`. The same verified email normally links to the existing Supabase identity under Supabase's identity-linking rules; check the user ID before assuming account merging.

Official setup: https://supabase.com/docs/guides/auth/social-sign-in/auth-google, https://supabase.com/docs/guides/auth/passwords, https://supabase.com/docs/guides/auth/auth-email-templates, https://supabase.com/docs/guides/auth/redirect-urls.

## Account onboarding update

Migration 007 separates the guest and member allowance (see [creator trials](creator-trials.md)). After verification or Google login, Dearly opens My letters automatically unless guest recovery needs a decision. Account status failures display a retry and reference without exposing letters. Optional guest recovery failures never invalidate an otherwise verified session.

## Acceptance checklist

- Register, receive email code, reject wrong/expired code, verify and open My letters.
- Sign out, reject incorrect password, sign in on a second browser. Existing account data must still be present.
- Forgot password → typed recovery code → choose new password → sign in. Previous Dearly sessions (including on a second device) must be denied after the password changes. Wrong/expired codes cannot update passwords.
- Google works only when enabled; cancel/deny or access the callback without its initiating HttpOnly cookie must not sign anyone in. Valid Google login establishes a separate opaque Dearly session. Do not expose provider access/refresh tokens.
- Guest archive remains hidden until account sign-in. Move guest letters only after explicit confirmation. Claim preserves published recipient links and usage in the original guest quota. The verified account has a separate allowance. Another account cannot access claimed letters.
- Open recipient link in incognito and verify reading, reveal, skip and expiry never show account/member navigation.
- `/api/ready` returns ready with migrations/configuration in place. Check safe logs, hosting/IP trust, SMTP and provider rate limits. Backup/restore, real browser cross-device acceptance, accessibility, security and production load testing remain staging gates.

## Architecture and security

- Identity's input port supports registration, signup verification, login, reset and Google; the Supabase adapter handles provider credentials server-side. The existing session and guest claim application service is shared.
- Login and verification create a new opaque 30-day HttpOnly session cookie. Database stores only its SHA256 hash. Migration 006 derives a credential revision from the provider's encrypted-password representation, never returning it to clients. Replacing a password invalidates prior Dearly sessions, including those opened before the migration. Global provider sign-out is attempted on reset.
- Google uses S256 PKCE and a short-lived signed HttpOnly verifier cookie scoped to the callback. No provider tokens stored in browser JavaScript, no arbitrary callback redirect, no implicit guest claim.
- All account writes use same-origin checks and shared DB rate buckets. A fixed server callback and trusted issuer exchange guard Google login. No raw emails, passwords, token hashes, codes, or recipient content in application logs; configure proxy access-log redaction independently.
- The legacy magic-link/OTP endpoints are available only through explicit `LEGACY_PASSWORDLESS_ENABLED=true` compatibility opt-in. Use password recovery instead of enabling them for ordinary deployments.

Live hosted Supabase/SMTP and Google testing requires credentials and an approved staging project; local synthetic tests do not constitute production acceptance. Do not release live payments or public production until separate release gates pass.
