-- Empty staging schema only. Use an isolated target. No application permissions, keys, defaults or business logic.
CREATE TABLE "stage_abuse_reports" (
  "id" varchar2(36) NOT NULL,
  "letter_id" varchar2(36) NOT NULL,
  "reason" clob,
  "details" clob,
  "status" clob,
  "reviewer_id" varchar2(36),
  "reviewed_at" timestamp(6) with time zone,
  "created_at" timestamp(6) with time zone NOT NULL
);

CREATE TABLE "stage_account_sessions" (
  "session_hash" clob,
  "user_id" varchar2(36) NOT NULL,
  "created_at" timestamp(6) with time zone NOT NULL,
  "expires_at" timestamp(6) with time zone NOT NULL,
  "credential_revision" clob
);

CREATE TABLE "stage_addon_catalogue" (
  "code" clob,
  "name" clob,
  "description" clob,
  "category" clob,
  "credit_cost" number(10) NOT NULL,
  "illustrative_usd_cents" number(10) NOT NULL,
  "max_per_letter" number(10) NOT NULL,
  "requires_media_storage" number(1) NOT NULL,
  "active" number(1) NOT NULL,
  "sort_order" number(10) NOT NULL,
  "updated_at" timestamp(6) with time zone NOT NULL
);

CREATE TABLE "stage_addon_uses" (
  "id" varchar2(36) NOT NULL,
  "letter_addon_id" varchar2(36) NOT NULL,
  "letter_id" varchar2(36) NOT NULL,
  "purchase_id" varchar2(36),
  "award_id" varchar2(36),
  "used_at" timestamp(6) with time zone NOT NULL
);

CREATE TABLE "stage_admin_audit_logs" (
  "id" varchar2(36) NOT NULL,
  "admin_user_id" varchar2(36),
  "action" clob,
  "target_type" clob,
  "target_id" varchar2(36) NOT NULL,
  "metadata" clob NOT NULL,
  "created_at" timestamp(6) with time zone NOT NULL
);

CREATE TABLE "stage_admin_roles" (
  "user_id" varchar2(36) NOT NULL,
  "role" clob
);

CREATE TABLE "stage_ambassadors" (
  "user_id" varchar2(36) NOT NULL,
  "code" clob,
  "status" clob,
  "recruited_by" varchar2(36),
  "created_at" timestamp(6) with time zone NOT NULL,
  "updated_at" timestamp(6) with time zone NOT NULL,
  "accepted_terms_at" timestamp(6) with time zone
);

CREATE TABLE "stage_analytics_events" (
  "id" varchar2(36) NOT NULL,
  "event_name" clob,
  "anonymous_session_id" clob,
  "letter_id" varchar2(36),
  "properties" clob NOT NULL,
  "created_at" timestamp(6) with time zone NOT NULL
);

CREATE TABLE "stage_asset_terms" (
  "expense_id" varchar2(36) NOT NULL,
  "months" number(10) NOT NULL
);

CREATE TABLE "stage_badge_catalogue" (
  "code" clob,
  "name" clob,
  "description" clob,
  "track" clob,
  "threshold_kind" clob,
  "threshold_value" number(10) NOT NULL,
  "active" number(1) NOT NULL
);

CREATE TABLE "stage_campaign_recipients" (
  "id" varchar2(36) NOT NULL,
  "campaign_id" varchar2(36) NOT NULL,
  "recipient_name" clob,
  "recipient_hash" clob,
  "consent_basis" clob,
  "personal_note" clob,
  "token_hash" clob,
  "status" clob,
  "opened_at" timestamp(6) with time zone,
  "created_at" timestamp(6) with time zone NOT NULL
);

CREATE TABLE "stage_challenge_claims" (
  "user_id" varchar2(36) NOT NULL,
  "challenge_code" clob,
  "award_id" varchar2(36),
  "claimed_at" timestamp(6) with time zone NOT NULL
);

CREATE TABLE "stage_challenges" (
  "code" clob,
  "name" clob,
  "description" clob,
  "track" clob,
  "goal_days" number(10) NOT NULL,
  "xp_reward" number(10) NOT NULL,
  "promo_points_reward" number(10) NOT NULL,
  "active" number(1) NOT NULL
);

CREATE TABLE "stage_collaboration_usage" (
  "member" varchar2(36) NOT NULL,
  "kind" clob,
  "item" varchar2(36) NOT NULL,
  "purchase" varchar2(36),
  "period_start" timestamp(6) with time zone,
  "recorded_at" timestamp(6) with time zone NOT NULL
);

CREATE TABLE "stage_commission_ledger" (
  "id" varchar2(36) NOT NULL,
  "event_key" clob,
  "ambassador_user_id" varchar2(36) NOT NULL,
  "referred_user_id" varchar2(36),
  "purchase_id" varchar2(36),
  "payout_id" varchar2(36),
  "level" number(10) NOT NULL,
  "rate_bps" number(10) NOT NULL,
  "base_amount_minor" number(19) NOT NULL,
  "commission_minor" number(19) NOT NULL,
  "currency" clob,
  "entry_type" clob,
  "status" clob,
  "eligible_at" timestamp(6) with time zone,
  "created_at" timestamp(6) with time zone NOT NULL
);

CREATE TABLE "stage_credit_spend" (
  "letter_id" varchar2(36) NOT NULL,
  "purchase_id" varchar2(36) NOT NULL,
  "used_at" timestamp(6) with time zone NOT NULL
);

CREATE TABLE "stage_crypto_invoices" (
  "reference" clob,
  "invoice" clob,
  "payment" clob,
  "state" clob,
  "updated_at" timestamp(6) with time zone NOT NULL
);

CREATE TABLE "stage_daily_metrics" (
  "day" date NOT NULL,
  "event_type" clob,
  "total" number(19) NOT NULL
);

CREATE TABLE "stage_domain_outbox" (
  "id" varchar2(36) NOT NULL,
  "event_type" clob,
  "source_key" clob,
  "aggregate_id" varchar2(36) NOT NULL,
  "occurred_at" timestamp(6) with time zone NOT NULL,
  "processed_at" timestamp(6) with time zone
);

CREATE TABLE "stage_enterprise_campaigns" (
  "id" varchar2(36) NOT NULL,
  "org_id" varchar2(36) NOT NULL,
  "title" clob,
  "occasion" clob,
  "template_key" clob,
  "sender_name" clob,
  "status" clob,
  "scheduled_for" timestamp(6) with time zone,
  "retention_until" timestamp(6) with time zone,
  "created_by" varchar2(36) NOT NULL,
  "created_at" timestamp(6) with time zone NOT NULL,
  "updated_at" timestamp(6) with time zone NOT NULL
);

CREATE TABLE "stage_entitlements" (
  "id" varchar2(36) NOT NULL,
  "purchase_id" varchar2(36) NOT NULL,
  "owner_key" clob,
  "entitlement_code" clob,
  "letter_id" varchar2(36) NOT NULL,
  "starts_at" timestamp(6) with time zone NOT NULL,
  "ends_at" timestamp(6) with time zone,
  "revoked_at" timestamp(6) with time zone
);

CREATE TABLE "stage_finance_expenses" (
  "id" varchar2(36) NOT NULL,
  "recorded_by" varchar2(36) NOT NULL,
  "incurred" date NOT NULL,
  "kind" clob,
  "currency" clob,
  "amount_minor" number(19) NOT NULL,
  "description" clob,
  "created_at" timestamp(6) with time zone NOT NULL
);

CREATE TABLE "stage_free_trial_publications" (
  "letter_id" varchar2(36) NOT NULL,
  "owner_key" clob,
  "published_at" timestamp(6) with time zone NOT NULL
);

CREATE TABLE "stage_group_contributions" (
  "id" varchar2(36) NOT NULL,
  "group_id" varchar2(36) NOT NULL,
  "contributor_user_id" varchar2(36),
  "actor_hash" clob,
  "display_name" clob,
  "message_text" clob,
  "visibility" clob,
  "created_at" timestamp(6) with time zone NOT NULL,
  "updated_at" timestamp(6) with time zone NOT NULL
);

CREATE TABLE "stage_group_experiences" (
  "id" varchar2(36) NOT NULL,
  "organiser_user_id" varchar2(36) NOT NULL,
  "title" clob,
  "recipient_name" clob,
  "occasion" clob,
  "template_key" clob,
  "invite_token_hash" clob,
  "invite_expires_at" timestamp(6) with time zone NOT NULL,
  "contributor_cap" number(10) NOT NULL,
  "moderation_required" number(1) NOT NULL,
  "public_token_hash" clob,
  "status" clob,
  "published_at" timestamp(6) with time zone,
  "expires_at" timestamp(6) with time zone,
  "created_at" timestamp(6) with time zone NOT NULL,
  "updated_at" timestamp(6) with time zone NOT NULL,
  "link_nonce" clob
);

CREATE TABLE "stage_guest_claims" (
  "guest_key" clob,
  "user_id" varchar2(36) NOT NULL,
  "claimed_at" timestamp(6) with time zone NOT NULL,
  "letter_count" number(10) NOT NULL
);

CREATE TABLE "stage_guest_networks" (
  "owner_key" clob,
  "address" varchar2(50) NOT NULL,
  "seen_at" timestamp(6) with time zone NOT NULL
);

CREATE TABLE "stage_hosted_checkouts" (
  "reference" clob,
  "provider" clob,
  "session_id" clob,
  "proof" clob,
  "created_at" timestamp(6) with time zone NOT NULL
);

CREATE TABLE "stage_letter_access_tokens" (
  "id" varchar2(36) NOT NULL,
  "letter_id" varchar2(36) NOT NULL,
  "token_hash" clob,
  "created_at" timestamp(6) with time zone NOT NULL,
  "revoked_at" timestamp(6) with time zone,
  "last_accessed_at" timestamp(6) with time zone
);

CREATE TABLE "stage_letter_addons" (
  "id" varchar2(36) NOT NULL,
  "letter_id" varchar2(36) NOT NULL,
  "addon_code" clob,
  "owner_key" clob,
  "credits_spent" number(10) NOT NULL,
  "metadata" clob NOT NULL,
  "status" clob,
  "created_at" timestamp(6) with time zone NOT NULL,
  "updated_at" timestamp(6) with time zone NOT NULL
);

CREATE TABLE "stage_letter_debits" (
  "id" varchar2(36) NOT NULL,
  "letter_id" varchar2(36) NOT NULL,
  "purchase_id" varchar2(36),
  "award_id" varchar2(36),
  "units" number(10) NOT NULL,
  "used_at" timestamp(6) with time zone NOT NULL
);

CREATE TABLE "stage_letter_policy_versions" (
  "id" varchar2(36) NOT NULL,
  "version" number(10) NOT NULL,
  "max_chars" number(10) NOT NULL,
  "free_duration_days" number(10),
  "effective_from" timestamp(6) with time zone NOT NULL,
  "created_at" timestamp(6) with time zone NOT NULL
);

CREATE TABLE "stage_letter_responses" (
  "id" varchar2(36) NOT NULL,
  "letter_id" varchar2(36) NOT NULL,
  "author_id" varchar2(36) NOT NULL,
  "body" clob,
  "created_at" timestamp(6) with time zone NOT NULL,
  "hidden" number(1) NOT NULL,
  "reported" number(1) NOT NULL
);

CREATE TABLE "stage_letter_status_history" (
  "id" varchar2(36) NOT NULL,
  "letter_id" varchar2(36) NOT NULL,
  "status" clob,
  "created_at" timestamp(6) with time zone NOT NULL
);

CREATE TABLE "stage_letters" (
  "id" varchar2(36) NOT NULL,
  "creator_user_id" varchar2(36),
  "creator_guest_id" clob,
  "occasion" clob,
  "template_key" clob,
  "sender_name" clob NOT NULL,
  "recipient_name" clob NOT NULL,
  "message_text" clob NOT NULL,
  "signoff" clob NOT NULL,
  "status" clob,
  "published_at" timestamp(6) with time zone,
  "expires_at" timestamp(6) with time zone,
  "created_at" timestamp(6) with time zone NOT NULL,
  "updated_at" timestamp(6) with time zone NOT NULL,
  "policy_version_id" varchar2(36),
  "free_link_duration_seconds" number(10),
  "reveal_key" clob,
  "reveal_config" clob NOT NULL
);

CREATE TABLE "stage_login_failures" (
  "bucket" clob,
  "failures" number(10) NOT NULL,
  "started" timestamp(6) with time zone NOT NULL,
  "locked_until" timestamp(6) with time zone,
  "lease" varchar2(36),
  "lease_until" timestamp(6) with time zone
);

CREATE TABLE "stage_login_policy" (
  "id" number(10) NOT NULL,
  "attempts" number(10) NOT NULL,
  "window_minutes" number(10) NOT NULL,
  "lock_minutes" number(10) NOT NULL
);

CREATE TABLE "stage_mail_image_consent" (
  "member" varchar2(36) NOT NULL,
  "opted_at" timestamp(6) with time zone NOT NULL
);

CREATE TABLE "stage_mail_image_loads" (
  "mail" varchar2(36) NOT NULL,
  "member" varchar2(36) NOT NULL,
  "token" varchar2(36) NOT NULL,
  "expires_at" timestamp(6) with time zone NOT NULL,
  "loaded" number(1) NOT NULL
);

CREATE TABLE "stage_mail_outbox" (
  "id" varchar2(36) NOT NULL,
  "user_id" varchar2(36) NOT NULL,
  "kind" clob,
  "event_key" clob,
  "amount_minor" number(19),
  "currency" clob,
  "purchase_id" varchar2(36),
  "created_at" timestamp(6) with time zone NOT NULL,
  "due_at" timestamp(6) with time zone NOT NULL,
  "state" clob,
  "attempts" number(10) NOT NULL,
  "lease" varchar2(36),
  "provider" clob,
  "message_id" clob,
  "updated_at" timestamp(6) with time zone NOT NULL
);

CREATE TABLE "stage_mail_routes" (
  "job" clob,
  "service" clob,
  "receipt" clob,
  "started_at" timestamp(6) with time zone NOT NULL
);

CREATE TABLE "stage_mail_settings" (
  "singleton" number(1) NOT NULL,
  "enabled_since" timestamp(6) with time zone,
  "next_check" timestamp(6) with time zone,
  "routing" clob
);

CREATE TABLE "stage_mail_signals" (
  "service" clob,
  "channel" clob,
  "result" clob,
  "observed_at" timestamp(6) with time zone NOT NULL,
  "attempts" number(19) NOT NULL,
  "failures" number(19) NOT NULL,
  "last_failure" timestamp(6) with time zone,
  "last_reason" clob
);

CREATE TABLE "stage_media_assets" (
  "id" varchar2(36) NOT NULL,
  "letter_id" varchar2(36) NOT NULL,
  "owner_key" clob,
  "kind" clob,
  "mime_type" clob,
  "object_key" clob,
  "byte_size" number(19) NOT NULL,
  "sha256_hex" clob,
  "status" clob,
  "created_at" timestamp(6) with time zone NOT NULL,
  "updated_at" timestamp(6) with time zone NOT NULL
);

CREATE TABLE "stage_membership_offers" (
  "code" clob,
  "title" clob,
  "months" number(10) NOT NULL,
  "letters" number(10) NOT NULL,
  "extras" number(10) NOT NULL,
  "ngn" number(19) NOT NULL,
  "usd" number(19)
);

CREATE TABLE "stage_membership_uses" (
  "purchase_id" varchar2(36) NOT NULL,
  "period_start" timestamp(6) with time zone NOT NULL,
  "letter_id" varchar2(36) NOT NULL,
  "addon_id" varchar2(36),
  "used_at" timestamp(6) with time zone NOT NULL
);

CREATE TABLE "stage_monthly_budgets" (
  "currency" clob,
  "period" date NOT NULL,
  "amount_minor" number(19) NOT NULL
);

CREATE TABLE "stage_organisation_members" (
  "org_id" varchar2(36) NOT NULL,
  "user_id" varchar2(36) NOT NULL,
  "role" clob,
  "added_at" timestamp(6) with time zone NOT NULL
);

CREATE TABLE "stage_organisation_suppressions" (
  "org_id" varchar2(36) NOT NULL,
  "email_hash" clob,
  "reason" clob,
  "created_at" timestamp(6) with time zone NOT NULL
);

CREATE TABLE "stage_organisations" (
  "id" varchar2(36) NOT NULL,
  "name" clob,
  "slug" clob,
  "brand_color" clob,
  "logo_url" clob,
  "retention_days" number(10) NOT NULL,
  "status" clob,
  "created_by" varchar2(36) NOT NULL,
  "created_at" timestamp(6) with time zone NOT NULL,
  "updated_at" timestamp(6) with time zone NOT NULL
);

CREATE TABLE "stage_payment_events" (
  "fingerprint" clob,
  "event_name" clob,
  "reference" clob,
  "created_at" timestamp(6) with time zone NOT NULL,
  "processed_at" timestamp(6) with time zone
);

CREATE TABLE "stage_payout_accounts" (
  "member" varchar2(36) NOT NULL,
  "bank" clob,
  "holder" clob,
  "last4" clob,
  "recipient" clob,
  "mode" clob,
  "changed_at" timestamp(6) with time zone NOT NULL
);

CREATE TABLE "stage_payout_transfers" (
  "payout" varchar2(36) NOT NULL,
  "recipient" clob,
  "mode" clob,
  "bank" clob,
  "last4" clob,
  "ref" clob,
  "state" clob,
  "transfer_code" clob,
  "fee_minor" number(19),
  "updated_at" timestamp(6) with time zone NOT NULL
);

CREATE TABLE "stage_point_awards" (
  "id" varchar2(36) NOT NULL,
  "owner_key" clob,
  "points" number(10) NOT NULL,
  "created_at" timestamp(6) with time zone NOT NULL,
  "expires_at" timestamp(6) with time zone NOT NULL
);

CREATE TABLE "stage_point_uses" (
  "letter_id" varchar2(36) NOT NULL,
  "kind" clob,
  "purchase_id" varchar2(36),
  "award_id" varchar2(36),
  "used_at" timestamp(6) with time zone NOT NULL,
  "previous_expiry" timestamp(6) with time zone
);

CREATE TABLE "stage_price_books" (
  "id" varchar2(36) NOT NULL,
  "market" clob,
  "currency" clob,
  "active" number(1) NOT NULL
);

CREATE TABLE "stage_price_versions" (
  "id" varchar2(36) NOT NULL,
  "price_book_id" varchar2(36) NOT NULL,
  "product_code" clob,
  "amount_minor" number(19) NOT NULL,
  "duration_days" number(10),
  "enabled" number(1) NOT NULL,
  "effective_from" timestamp(6) with time zone NOT NULL,
  "created_at" timestamp(6) with time zone NOT NULL
);

CREATE TABLE "stage_products" (
  "code" clob,
  "template_key" clob,
  "amount_minor" number(19) NOT NULL,
  "currency" clob,
  "active" number(1) NOT NULL,
  "credits" number(10) NOT NULL
);

CREATE TABLE "stage_profiles" (
  "id" varchar2(36) NOT NULL,
  "display_name" clob,
  "created_at" timestamp(6) with time zone NOT NULL
);

CREATE TABLE "stage_purchases" (
  "id" varchar2(36) NOT NULL,
  "owner_key" clob,
  "letter_id" varchar2(36),
  "product_code" clob,
  "template_key" clob,
  "amount_minor" number(19) NOT NULL,
  "currency" clob,
  "status" clob,
  "paystack_reference" clob,
  "idempotency_key" varchar2(36) NOT NULL,
  "checkout_url" clob,
  "transaction_id" clob,
  "paid_at" timestamp(6) with time zone,
  "created_at" timestamp(6) with time zone NOT NULL,
  "updated_at" timestamp(6) with time zone NOT NULL,
  "price_version_id" varchar2(36),
  "purchase_market" clob,
  "duration_days" number(10),
  "entitlement_snapshot" clob,
  "credits" number(10) NOT NULL,
  "funding_source" clob
);

CREATE TABLE "stage_rate_limits" (
  "bucket" clob,
  "count" number(10) NOT NULL,
  "expires_at" timestamp(6) with time zone NOT NULL
);

CREATE TABLE "stage_reactions" (
  "id" varchar2(36) NOT NULL,
  "letter_id" varchar2(36) NOT NULL,
  "actor_hash" clob,
  "reaction" clob,
  "created_at" timestamp(6) with time zone NOT NULL,
  "updated_at" timestamp(6) with time zone NOT NULL
);

CREATE TABLE "stage_referral_attributions" (
  "referred_user_id" varchar2(36) NOT NULL,
  "referrer_user_id" varchar2(36) NOT NULL,
  "code" clob,
  "source_channel" clob,
  "attributed_at" timestamp(6) with time zone NOT NULL,
  "expires_at" timestamp(6) with time zone NOT NULL,
  "first_purchase_id" varchar2(36),
  "commission_start" timestamp(6) with time zone,
  "months_used" number(10) NOT NULL
);

CREATE TABLE "stage_referral_milestones" (
  "ambassador_user_id" varchar2(36) NOT NULL,
  "threshold" number(10) NOT NULL,
  "milestone_key" clob,
  "promo_points" number(10) NOT NULL,
  "award_id" varchar2(36),
  "unlocked_at" timestamp(6) with time zone NOT NULL
);

CREATE TABLE "stage_referral_payouts" (
  "id" varchar2(36) NOT NULL,
  "ambassador_user_id" varchar2(36) NOT NULL,
  "amount_minor" number(19) NOT NULL,
  "currency" clob,
  "status" clob,
  "reference" clob,
  "requested_at" timestamp(6) with time zone NOT NULL,
  "processed_at" timestamp(6) with time zone,
  "processed_by" varchar2(36)
);

CREATE TABLE "stage_referral_settings" (
  "id" number(10) NOT NULL,
  "direct_bps" number(10) NOT NULL,
  "override_bps" number(10) NOT NULL,
  "max_recruited" number(10) NOT NULL,
  "attribution_days" number(10) NOT NULL,
  "hold_days" number(10) NOT NULL,
  "min_payout_minor" number(19) NOT NULL,
  "updated_at" timestamp(6) with time zone NOT NULL
);

CREATE TABLE "stage_response_blocks" (
  "creator" varchar2(36) NOT NULL,
  "author" varchar2(36) NOT NULL
);

CREATE TABLE "stage_response_deliveries" (
  "id" varchar2(36) NOT NULL,
  "response_id" varchar2(36) NOT NULL,
  "member" varchar2(36) NOT NULL,
  "device" varchar2(36),
  "due_at" timestamp(6) with time zone NOT NULL,
  "attempts" number(10) NOT NULL,
  "lease" varchar2(36),
  "state" clob
);

CREATE TABLE "stage_response_devices" (
  "id" varchar2(36) NOT NULL,
  "member" varchar2(36) NOT NULL,
  "endpoint" clob,
  "subscription" clob NOT NULL,
  "created_at" timestamp(6) with time zone NOT NULL
);

CREATE TABLE "stage_response_preferences" (
  "creator" varchar2(36) NOT NULL,
  "enabled" number(1) NOT NULL,
  "email" number(1) NOT NULL
);

CREATE TABLE "stage_reveal_catalogue" (
  "key" clob,
  "number" number(10) NOT NULL,
  "name" clob,
  "direction" clob,
  "tier" clob,
  "credit_cost" number(10) NOT NULL,
  "is_flagship" number(1) NOT NULL,
  "tagline" clob,
  "interaction_label" clob,
  "active" number(1) NOT NULL
);

CREATE TABLE "stage_reveal_unlocks" (
  "letter_id" varchar2(36) NOT NULL,
  "reveal_key" clob,
  "owner_key" clob,
  "credits_spent" number(10) NOT NULL,
  "purchase_id" varchar2(36),
  "award_id" varchar2(36),
  "unlocked_at" timestamp(6) with time zone NOT NULL
);

CREATE TABLE "stage_reward_rules" (
  "event_code" clob,
  "points" number(10) NOT NULL,
  "daily_limit" number(10) NOT NULL
);

CREATE TABLE "stage_risk_events" (
  "id" varchar2(36) NOT NULL,
  "rule_code" clob,
  "severity" clob,
  "decision" clob,
  "event_type" clob,
  "actor_key" clob,
  "device_hash" clob,
  "ip_hash" clob,
  "status" clob,
  "details" clob NOT NULL,
  "created_at" timestamp(6) with time zone NOT NULL,
  "reviewed_at" timestamp(6) with time zone,
  "reviewed_by" varchar2(36)
);

CREATE TABLE "stage_risk_referral_links" (
  "referred_actor" clob,
  "referrer_actor" clob,
  "device_hash" clob,
  "ip_hash" clob,
  "email_hash" clob,
  "created_at" timestamp(6) with time zone NOT NULL
);

CREATE TABLE "stage_risk_signals" (
  "id" varchar2(36) NOT NULL,
  "event_type" clob,
  "actor_key" clob,
  "device_hash" clob,
  "ip_hash" clob,
  "subnet_hash" clob,
  "ua_hash" clob,
  "email_hash" clob,
  "target_key" clob,
  "created_at" timestamp(6) with time zone NOT NULL
);

CREATE TABLE "stage_signup_trial_usage" (
  "user_id" varchar2(36) NOT NULL,
  "spent" number(10) NOT NULL
);

CREATE TABLE "stage_support_requests" (
  "id" varchar2(36) NOT NULL,
  "receipt_hash" clob,
  "category" clob,
  "email" clob,
  "message" clob,
  "status" clob,
  "reply" clob,
  "revision" number(10) NOT NULL,
  "created_at" timestamp(6) with time zone NOT NULL,
  "updated_at" timestamp(6) with time zone NOT NULL
);

CREATE TABLE "stage_user_badges" (
  "user_id" varchar2(36) NOT NULL,
  "badge_code" clob,
  "unlocked_at" timestamp(6) with time zone NOT NULL
);

CREATE TABLE "stage_user_gamification_settings" (
  "user_id" varchar2(36) NOT NULL,
  "timezone" clob,
  "last_tz_change_at" timestamp(6) with time zone,
  "updated_at" timestamp(6) with time zone NOT NULL
);

CREATE TABLE "stage_user_streaks" (
  "user_id" varchar2(36) NOT NULL,
  "track" clob,
  "current_streak" number(10) NOT NULL,
  "longest_streak" number(10) NOT NULL,
  "last_active_date" date,
  "grace_used_on" date,
  "updated_at" timestamp(6) with time zone NOT NULL
);

CREATE TABLE "stage_user_track_progress" (
  "user_id" varchar2(36) NOT NULL,
  "track" clob,
  "total_xp" number(19) NOT NULL,
  "level" number(10) NOT NULL,
  "updated_at" timestamp(6) with time zone NOT NULL
);

CREATE TABLE "stage_xp_events" (
  "id" varchar2(36) NOT NULL,
  "idempotency_key" clob,
  "user_id" varchar2(36) NOT NULL,
  "track" clob,
  "event_code" clob,
  "xp_delta" number(10) NOT NULL,
  "reversal_of" varchar2(36),
  "local_date" date NOT NULL,
  "metadata" clob NOT NULL,
  "created_at" timestamp(6) with time zone NOT NULL
);
