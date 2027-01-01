-- Empty staging schema only. Use an isolated target. No application permissions, keys, defaults or business logic.
CREATE TABLE "stage_abuse_reports" (
  "id" uuid NOT NULL,
  "letter_id" uuid NOT NULL,
  "reason" text NOT NULL,
  "details" text,
  "status" text NOT NULL,
  "reviewer_id" uuid,
  "reviewed_at" timestamptz,
  "created_at" timestamptz NOT NULL
);

CREATE TABLE "stage_account_sessions" (
  "session_hash" text NOT NULL,
  "user_id" uuid NOT NULL,
  "created_at" timestamptz NOT NULL,
  "expires_at" timestamptz NOT NULL,
  "credential_revision" text
);

CREATE TABLE "stage_addon_catalogue" (
  "code" text NOT NULL,
  "name" text NOT NULL,
  "description" text NOT NULL,
  "category" text NOT NULL,
  "credit_cost" integer NOT NULL,
  "illustrative_usd_cents" integer NOT NULL,
  "max_per_letter" integer NOT NULL,
  "requires_media_storage" boolean NOT NULL,
  "active" boolean NOT NULL,
  "sort_order" integer NOT NULL,
  "updated_at" timestamptz NOT NULL
);

CREATE TABLE "stage_addon_uses" (
  "id" uuid NOT NULL,
  "letter_addon_id" uuid NOT NULL,
  "letter_id" uuid NOT NULL,
  "purchase_id" uuid,
  "award_id" uuid,
  "used_at" timestamptz NOT NULL
);

CREATE TABLE "stage_admin_audit_logs" (
  "id" uuid NOT NULL,
  "admin_user_id" uuid,
  "action" text NOT NULL,
  "target_type" text NOT NULL,
  "target_id" uuid NOT NULL,
  "metadata" jsonb NOT NULL,
  "created_at" timestamptz NOT NULL
);

CREATE TABLE "stage_admin_roles" (
  "user_id" uuid NOT NULL,
  "role" text NOT NULL
);

CREATE TABLE "stage_ambassadors" (
  "user_id" uuid NOT NULL,
  "code" text NOT NULL,
  "status" text NOT NULL,
  "recruited_by" uuid,
  "created_at" timestamptz NOT NULL,
  "updated_at" timestamptz NOT NULL,
  "accepted_terms_at" timestamptz
);

CREATE TABLE "stage_analytics_events" (
  "id" uuid NOT NULL,
  "event_name" text NOT NULL,
  "anonymous_session_id" text,
  "letter_id" uuid,
  "properties" jsonb NOT NULL,
  "created_at" timestamptz NOT NULL
);

CREATE TABLE "stage_asset_terms" (
  "expense_id" uuid NOT NULL,
  "months" integer NOT NULL
);

CREATE TABLE "stage_badge_catalogue" (
  "code" text NOT NULL,
  "name" text NOT NULL,
  "description" text NOT NULL,
  "track" text NOT NULL,
  "threshold_kind" text NOT NULL,
  "threshold_value" integer NOT NULL,
  "active" boolean NOT NULL
);

CREATE TABLE "stage_campaign_recipients" (
  "id" uuid NOT NULL,
  "campaign_id" uuid NOT NULL,
  "recipient_name" text NOT NULL,
  "recipient_hash" text NOT NULL,
  "consent_basis" text NOT NULL,
  "personal_note" text NOT NULL,
  "token_hash" text,
  "status" text NOT NULL,
  "opened_at" timestamptz,
  "created_at" timestamptz NOT NULL
);

CREATE TABLE "stage_challenge_claims" (
  "user_id" uuid NOT NULL,
  "challenge_code" text NOT NULL,
  "award_id" uuid,
  "claimed_at" timestamptz NOT NULL
);

CREATE TABLE "stage_challenges" (
  "code" text NOT NULL,
  "name" text NOT NULL,
  "description" text NOT NULL,
  "track" text NOT NULL,
  "goal_days" integer NOT NULL,
  "xp_reward" integer NOT NULL,
  "promo_points_reward" integer NOT NULL,
  "active" boolean NOT NULL
);

CREATE TABLE "stage_collaboration_usage" (
  "member" uuid NOT NULL,
  "kind" text NOT NULL,
  "item" uuid NOT NULL,
  "purchase" uuid,
  "period_start" timestamptz,
  "recorded_at" timestamptz NOT NULL
);

CREATE TABLE "stage_commission_ledger" (
  "id" uuid NOT NULL,
  "event_key" text NOT NULL,
  "ambassador_user_id" uuid NOT NULL,
  "referred_user_id" uuid,
  "purchase_id" uuid,
  "payout_id" uuid,
  "level" integer NOT NULL,
  "rate_bps" integer NOT NULL,
  "base_amount_minor" bigint NOT NULL,
  "commission_minor" bigint NOT NULL,
  "currency" text NOT NULL,
  "entry_type" text NOT NULL,
  "status" text NOT NULL,
  "eligible_at" timestamptz,
  "created_at" timestamptz NOT NULL
);

CREATE TABLE "stage_credit_spend" (
  "letter_id" uuid NOT NULL,
  "purchase_id" uuid NOT NULL,
  "used_at" timestamptz NOT NULL
);

CREATE TABLE "stage_crypto_invoices" (
  "reference" text NOT NULL,
  "invoice" text NOT NULL,
  "payment" text,
  "state" text NOT NULL,
  "updated_at" timestamptz NOT NULL
);

CREATE TABLE "stage_daily_metrics" (
  "day" date NOT NULL,
  "event_type" text NOT NULL,
  "total" bigint NOT NULL
);

CREATE TABLE "stage_domain_outbox" (
  "id" uuid NOT NULL,
  "event_type" text NOT NULL,
  "source_key" text NOT NULL,
  "aggregate_id" uuid NOT NULL,
  "occurred_at" timestamptz NOT NULL,
  "processed_at" timestamptz
);

CREATE TABLE "stage_enterprise_campaigns" (
  "id" uuid NOT NULL,
  "org_id" uuid NOT NULL,
  "title" text NOT NULL,
  "occasion" text NOT NULL,
  "template_key" text NOT NULL,
  "sender_name" text NOT NULL,
  "status" text NOT NULL,
  "scheduled_for" timestamptz,
  "retention_until" timestamptz,
  "created_by" uuid NOT NULL,
  "created_at" timestamptz NOT NULL,
  "updated_at" timestamptz NOT NULL
);

CREATE TABLE "stage_entitlements" (
  "id" uuid NOT NULL,
  "purchase_id" uuid NOT NULL,
  "owner_key" text NOT NULL,
  "entitlement_code" text NOT NULL,
  "letter_id" uuid NOT NULL,
  "starts_at" timestamptz NOT NULL,
  "ends_at" timestamptz,
  "revoked_at" timestamptz
);

CREATE TABLE "stage_finance_expenses" (
  "id" uuid NOT NULL,
  "recorded_by" uuid NOT NULL,
  "incurred" date NOT NULL,
  "kind" text NOT NULL,
  "currency" text NOT NULL,
  "amount_minor" bigint NOT NULL,
  "description" text NOT NULL,
  "created_at" timestamptz NOT NULL
);

CREATE TABLE "stage_free_trial_publications" (
  "letter_id" uuid NOT NULL,
  "owner_key" text NOT NULL,
  "published_at" timestamptz NOT NULL
);

CREATE TABLE "stage_group_contributions" (
  "id" uuid NOT NULL,
  "group_id" uuid NOT NULL,
  "contributor_user_id" uuid,
  "actor_hash" text NOT NULL,
  "display_name" text NOT NULL,
  "message_text" text NOT NULL,
  "visibility" text NOT NULL,
  "created_at" timestamptz NOT NULL,
  "updated_at" timestamptz NOT NULL
);

CREATE TABLE "stage_group_experiences" (
  "id" uuid NOT NULL,
  "organiser_user_id" uuid NOT NULL,
  "title" text NOT NULL,
  "recipient_name" text NOT NULL,
  "occasion" text NOT NULL,
  "template_key" text NOT NULL,
  "invite_token_hash" text NOT NULL,
  "invite_expires_at" timestamptz NOT NULL,
  "contributor_cap" integer NOT NULL,
  "moderation_required" boolean NOT NULL,
  "public_token_hash" text,
  "status" text NOT NULL,
  "published_at" timestamptz,
  "expires_at" timestamptz,
  "created_at" timestamptz NOT NULL,
  "updated_at" timestamptz NOT NULL,
  "link_nonce" text
);

CREATE TABLE "stage_guest_claims" (
  "guest_key" text NOT NULL,
  "user_id" uuid NOT NULL,
  "claimed_at" timestamptz NOT NULL,
  "letter_count" integer NOT NULL
);

CREATE TABLE "stage_guest_networks" (
  "owner_key" text NOT NULL,
  "address" inet NOT NULL,
  "seen_at" timestamptz NOT NULL
);

CREATE TABLE "stage_hosted_checkouts" (
  "reference" text NOT NULL,
  "provider" text NOT NULL,
  "session_id" text NOT NULL,
  "proof" jsonb,
  "created_at" timestamptz NOT NULL
);

CREATE TABLE "stage_letter_access_tokens" (
  "id" uuid NOT NULL,
  "letter_id" uuid NOT NULL,
  "token_hash" text NOT NULL,
  "created_at" timestamptz NOT NULL,
  "revoked_at" timestamptz,
  "last_accessed_at" timestamptz
);

CREATE TABLE "stage_letter_addons" (
  "id" uuid NOT NULL,
  "letter_id" uuid NOT NULL,
  "addon_code" text NOT NULL,
  "owner_key" text NOT NULL,
  "credits_spent" integer NOT NULL,
  "metadata" jsonb NOT NULL,
  "status" text NOT NULL,
  "created_at" timestamptz NOT NULL,
  "updated_at" timestamptz NOT NULL
);

CREATE TABLE "stage_letter_debits" (
  "id" uuid NOT NULL,
  "letter_id" uuid NOT NULL,
  "purchase_id" uuid,
  "award_id" uuid,
  "units" integer NOT NULL,
  "used_at" timestamptz NOT NULL
);

CREATE TABLE "stage_letter_policy_versions" (
  "id" uuid NOT NULL,
  "version" integer NOT NULL,
  "max_chars" integer NOT NULL,
  "free_duration_days" integer,
  "effective_from" timestamptz NOT NULL,
  "created_at" timestamptz NOT NULL
);

CREATE TABLE "stage_letter_responses" (
  "id" uuid NOT NULL,
  "letter_id" uuid NOT NULL,
  "author_id" uuid NOT NULL,
  "body" text NOT NULL,
  "created_at" timestamptz NOT NULL,
  "hidden" boolean NOT NULL,
  "reported" boolean NOT NULL
);

CREATE TABLE "stage_letter_status_history" (
  "id" uuid NOT NULL,
  "letter_id" uuid NOT NULL,
  "status" text NOT NULL,
  "created_at" timestamptz NOT NULL
);

CREATE TABLE "stage_letters" (
  "id" uuid NOT NULL,
  "creator_user_id" uuid,
  "creator_guest_id" text,
  "occasion" text NOT NULL,
  "template_key" text NOT NULL,
  "sender_name" text NOT NULL,
  "recipient_name" text NOT NULL,
  "message_text" text NOT NULL,
  "signoff" text NOT NULL,
  "status" text NOT NULL,
  "published_at" timestamptz,
  "expires_at" timestamptz,
  "created_at" timestamptz NOT NULL,
  "updated_at" timestamptz NOT NULL,
  "policy_version_id" uuid,
  "free_link_duration_seconds" integer,
  "reveal_key" text,
  "reveal_config" jsonb NOT NULL
);

CREATE TABLE "stage_login_failures" (
  "bucket" text NOT NULL,
  "failures" integer NOT NULL,
  "started" timestamptz NOT NULL,
  "locked_until" timestamptz,
  "lease" uuid,
  "lease_until" timestamptz
);

CREATE TABLE "stage_login_policy" (
  "id" integer NOT NULL,
  "attempts" integer NOT NULL,
  "window_minutes" integer NOT NULL,
  "lock_minutes" integer NOT NULL
);

CREATE TABLE "stage_mail_image_consent" (
  "member" uuid NOT NULL,
  "opted_at" timestamptz NOT NULL
);

CREATE TABLE "stage_mail_image_loads" (
  "mail" uuid NOT NULL,
  "member" uuid NOT NULL,
  "token" uuid NOT NULL,
  "expires_at" timestamptz NOT NULL,
  "loaded" boolean NOT NULL
);

CREATE TABLE "stage_mail_outbox" (
  "id" uuid NOT NULL,
  "user_id" uuid NOT NULL,
  "kind" text NOT NULL,
  "event_key" text NOT NULL,
  "amount_minor" bigint,
  "currency" text,
  "purchase_id" uuid,
  "created_at" timestamptz NOT NULL,
  "due_at" timestamptz NOT NULL,
  "state" text NOT NULL,
  "attempts" integer NOT NULL,
  "lease" uuid,
  "provider" text,
  "message_id" text,
  "updated_at" timestamptz NOT NULL
);

CREATE TABLE "stage_mail_routes" (
  "job" text NOT NULL,
  "service" text NOT NULL,
  "receipt" text,
  "started_at" timestamptz NOT NULL
);

CREATE TABLE "stage_mail_settings" (
  "singleton" boolean NOT NULL,
  "enabled_since" timestamptz,
  "next_check" timestamptz,
  "routing" text NOT NULL
);

CREATE TABLE "stage_mail_signals" (
  "service" text NOT NULL,
  "channel" text NOT NULL,
  "result" text NOT NULL,
  "observed_at" timestamptz NOT NULL,
  "attempts" bigint NOT NULL,
  "failures" bigint NOT NULL,
  "last_failure" timestamptz,
  "last_reason" text
);

CREATE TABLE "stage_media_assets" (
  "id" uuid NOT NULL,
  "letter_id" uuid NOT NULL,
  "owner_key" text NOT NULL,
  "kind" text NOT NULL,
  "mime_type" text NOT NULL,
  "object_key" text NOT NULL,
  "byte_size" bigint NOT NULL,
  "sha256_hex" text,
  "status" text NOT NULL,
  "created_at" timestamptz NOT NULL,
  "updated_at" timestamptz NOT NULL
);

CREATE TABLE "stage_membership_offers" (
  "code" text NOT NULL,
  "title" text NOT NULL,
  "months" integer NOT NULL,
  "letters" integer NOT NULL,
  "extras" integer NOT NULL,
  "ngn" bigint NOT NULL,
  "usd" bigint
);

CREATE TABLE "stage_membership_uses" (
  "purchase_id" uuid NOT NULL,
  "period_start" timestamptz NOT NULL,
  "letter_id" uuid NOT NULL,
  "addon_id" uuid,
  "used_at" timestamptz NOT NULL
);

CREATE TABLE "stage_monthly_budgets" (
  "currency" text NOT NULL,
  "period" date NOT NULL,
  "amount_minor" bigint NOT NULL
);

CREATE TABLE "stage_organisation_members" (
  "org_id" uuid NOT NULL,
  "user_id" uuid NOT NULL,
  "role" text NOT NULL,
  "added_at" timestamptz NOT NULL
);

CREATE TABLE "stage_organisation_suppressions" (
  "org_id" uuid NOT NULL,
  "email_hash" text NOT NULL,
  "reason" text NOT NULL,
  "created_at" timestamptz NOT NULL
);

CREATE TABLE "stage_organisations" (
  "id" uuid NOT NULL,
  "name" text NOT NULL,
  "slug" text NOT NULL,
  "brand_color" text NOT NULL,
  "logo_url" text,
  "retention_days" integer NOT NULL,
  "status" text NOT NULL,
  "created_by" uuid NOT NULL,
  "created_at" timestamptz NOT NULL,
  "updated_at" timestamptz NOT NULL
);

CREATE TABLE "stage_payment_events" (
  "fingerprint" text NOT NULL,
  "event_name" text NOT NULL,
  "reference" text,
  "created_at" timestamptz NOT NULL,
  "processed_at" timestamptz
);

CREATE TABLE "stage_payout_accounts" (
  "member" uuid NOT NULL,
  "bank" text NOT NULL,
  "holder" text NOT NULL,
  "last4" text NOT NULL,
  "recipient" text NOT NULL,
  "mode" text NOT NULL,
  "changed_at" timestamptz NOT NULL
);

CREATE TABLE "stage_payout_transfers" (
  "payout" uuid NOT NULL,
  "recipient" text NOT NULL,
  "mode" text NOT NULL,
  "bank" text NOT NULL,
  "last4" text NOT NULL,
  "ref" text NOT NULL,
  "state" text NOT NULL,
  "transfer_code" text,
  "fee_minor" bigint,
  "updated_at" timestamptz NOT NULL
);

CREATE TABLE "stage_point_awards" (
  "id" uuid NOT NULL,
  "owner_key" text NOT NULL,
  "points" integer NOT NULL,
  "created_at" timestamptz NOT NULL,
  "expires_at" timestamptz NOT NULL
);

CREATE TABLE "stage_point_uses" (
  "letter_id" uuid NOT NULL,
  "kind" text NOT NULL,
  "purchase_id" uuid,
  "award_id" uuid,
  "used_at" timestamptz NOT NULL,
  "previous_expiry" timestamptz
);

CREATE TABLE "stage_price_books" (
  "id" uuid NOT NULL,
  "market" text NOT NULL,
  "currency" text NOT NULL,
  "active" boolean NOT NULL
);

CREATE TABLE "stage_price_versions" (
  "id" uuid NOT NULL,
  "price_book_id" uuid NOT NULL,
  "product_code" text NOT NULL,
  "amount_minor" bigint NOT NULL,
  "duration_days" integer,
  "enabled" boolean NOT NULL,
  "effective_from" timestamptz NOT NULL,
  "created_at" timestamptz NOT NULL
);

CREATE TABLE "stage_products" (
  "code" text NOT NULL,
  "template_key" text NOT NULL,
  "amount_minor" bigint NOT NULL,
  "currency" text NOT NULL,
  "active" boolean NOT NULL,
  "credits" integer NOT NULL
);

CREATE TABLE "stage_profiles" (
  "id" uuid NOT NULL,
  "display_name" text,
  "created_at" timestamptz NOT NULL
);

CREATE TABLE "stage_purchases" (
  "id" uuid NOT NULL,
  "owner_key" text NOT NULL,
  "letter_id" uuid,
  "product_code" text NOT NULL,
  "template_key" text NOT NULL,
  "amount_minor" bigint NOT NULL,
  "currency" text NOT NULL,
  "status" text NOT NULL,
  "paystack_reference" text NOT NULL,
  "idempotency_key" uuid NOT NULL,
  "checkout_url" text,
  "transaction_id" text,
  "paid_at" timestamptz,
  "created_at" timestamptz NOT NULL,
  "updated_at" timestamptz NOT NULL,
  "price_version_id" uuid,
  "purchase_market" text,
  "duration_days" integer,
  "entitlement_snapshot" jsonb,
  "credits" integer NOT NULL,
  "funding_source" text NOT NULL
);

CREATE TABLE "stage_rate_limits" (
  "bucket" text NOT NULL,
  "count" integer NOT NULL,
  "expires_at" timestamptz NOT NULL
);

CREATE TABLE "stage_reactions" (
  "id" uuid NOT NULL,
  "letter_id" uuid NOT NULL,
  "actor_hash" text NOT NULL,
  "reaction" text NOT NULL,
  "created_at" timestamptz NOT NULL,
  "updated_at" timestamptz NOT NULL
);

CREATE TABLE "stage_referral_attributions" (
  "referred_user_id" uuid NOT NULL,
  "referrer_user_id" uuid NOT NULL,
  "code" text NOT NULL,
  "source_channel" text NOT NULL,
  "attributed_at" timestamptz NOT NULL,
  "expires_at" timestamptz NOT NULL,
  "first_purchase_id" uuid,
  "commission_start" timestamptz,
  "months_used" integer NOT NULL
);

CREATE TABLE "stage_referral_milestones" (
  "ambassador_user_id" uuid NOT NULL,
  "threshold" integer NOT NULL,
  "milestone_key" text NOT NULL,
  "promo_points" integer NOT NULL,
  "award_id" uuid,
  "unlocked_at" timestamptz NOT NULL
);

CREATE TABLE "stage_referral_payouts" (
  "id" uuid NOT NULL,
  "ambassador_user_id" uuid NOT NULL,
  "amount_minor" bigint NOT NULL,
  "currency" text NOT NULL,
  "status" text NOT NULL,
  "reference" text,
  "requested_at" timestamptz NOT NULL,
  "processed_at" timestamptz,
  "processed_by" uuid
);

CREATE TABLE "stage_referral_settings" (
  "id" integer NOT NULL,
  "direct_bps" integer NOT NULL,
  "override_bps" integer NOT NULL,
  "max_recruited" integer NOT NULL,
  "attribution_days" integer NOT NULL,
  "hold_days" integer NOT NULL,
  "min_payout_minor" bigint NOT NULL,
  "updated_at" timestamptz NOT NULL
);

CREATE TABLE "stage_response_blocks" (
  "creator" uuid NOT NULL,
  "author" uuid NOT NULL
);

CREATE TABLE "stage_response_deliveries" (
  "id" uuid NOT NULL,
  "response_id" uuid NOT NULL,
  "member" uuid NOT NULL,
  "device" uuid,
  "due_at" timestamptz NOT NULL,
  "attempts" integer NOT NULL,
  "lease" uuid,
  "state" text NOT NULL
);

CREATE TABLE "stage_response_devices" (
  "id" uuid NOT NULL,
  "member" uuid NOT NULL,
  "endpoint" text NOT NULL,
  "subscription" jsonb NOT NULL,
  "created_at" timestamptz NOT NULL
);

CREATE TABLE "stage_response_preferences" (
  "creator" uuid NOT NULL,
  "enabled" boolean NOT NULL,
  "email" boolean NOT NULL
);

CREATE TABLE "stage_reveal_catalogue" (
  "key" text NOT NULL,
  "number" integer NOT NULL,
  "name" text NOT NULL,
  "direction" text NOT NULL,
  "tier" text NOT NULL,
  "credit_cost" integer NOT NULL,
  "is_flagship" boolean NOT NULL,
  "tagline" text NOT NULL,
  "interaction_label" text NOT NULL,
  "active" boolean NOT NULL
);

CREATE TABLE "stage_reveal_unlocks" (
  "letter_id" uuid NOT NULL,
  "reveal_key" text NOT NULL,
  "owner_key" text NOT NULL,
  "credits_spent" integer NOT NULL,
  "purchase_id" uuid,
  "award_id" uuid,
  "unlocked_at" timestamptz NOT NULL
);

CREATE TABLE "stage_reward_rules" (
  "event_code" text NOT NULL,
  "points" integer NOT NULL,
  "daily_limit" integer NOT NULL
);

CREATE TABLE "stage_risk_events" (
  "id" uuid NOT NULL,
  "rule_code" text NOT NULL,
  "severity" text NOT NULL,
  "decision" text NOT NULL,
  "event_type" text NOT NULL,
  "actor_key" text NOT NULL,
  "device_hash" text,
  "ip_hash" text,
  "status" text NOT NULL,
  "details" jsonb NOT NULL,
  "created_at" timestamptz NOT NULL,
  "reviewed_at" timestamptz,
  "reviewed_by" uuid
);

CREATE TABLE "stage_risk_referral_links" (
  "referred_actor" text NOT NULL,
  "referrer_actor" text NOT NULL,
  "device_hash" text,
  "ip_hash" text,
  "email_hash" text,
  "created_at" timestamptz NOT NULL
);

CREATE TABLE "stage_risk_signals" (
  "id" uuid NOT NULL,
  "event_type" text NOT NULL,
  "actor_key" text NOT NULL,
  "device_hash" text,
  "ip_hash" text,
  "subnet_hash" text,
  "ua_hash" text,
  "email_hash" text,
  "target_key" text,
  "created_at" timestamptz NOT NULL
);

CREATE TABLE "stage_signup_trial_usage" (
  "user_id" uuid NOT NULL,
  "spent" integer NOT NULL
);

CREATE TABLE "stage_support_requests" (
  "id" uuid NOT NULL,
  "receipt_hash" text NOT NULL,
  "category" text NOT NULL,
  "email" text,
  "message" text NOT NULL,
  "status" text NOT NULL,
  "reply" text NOT NULL,
  "revision" integer NOT NULL,
  "created_at" timestamptz NOT NULL,
  "updated_at" timestamptz NOT NULL
);

CREATE TABLE "stage_user_badges" (
  "user_id" uuid NOT NULL,
  "badge_code" text NOT NULL,
  "unlocked_at" timestamptz NOT NULL
);

CREATE TABLE "stage_user_gamification_settings" (
  "user_id" uuid NOT NULL,
  "timezone" text NOT NULL,
  "last_tz_change_at" timestamptz,
  "updated_at" timestamptz NOT NULL
);

CREATE TABLE "stage_user_streaks" (
  "user_id" uuid NOT NULL,
  "track" text NOT NULL,
  "current_streak" integer NOT NULL,
  "longest_streak" integer NOT NULL,
  "last_active_date" date,
  "grace_used_on" date,
  "updated_at" timestamptz NOT NULL
);

CREATE TABLE "stage_user_track_progress" (
  "user_id" uuid NOT NULL,
  "track" text NOT NULL,
  "total_xp" bigint NOT NULL,
  "level" integer NOT NULL,
  "updated_at" timestamptz NOT NULL
);

CREATE TABLE "stage_xp_events" (
  "id" uuid NOT NULL,
  "idempotency_key" text NOT NULL,
  "user_id" uuid NOT NULL,
  "track" text NOT NULL,
  "event_code" text NOT NULL,
  "xp_delta" integer NOT NULL,
  "reversal_of" uuid,
  "local_date" date NOT NULL,
  "metadata" jsonb NOT NULL,
  "created_at" timestamptz NOT NULL
);
