-- Empty staging schema only. Use an isolated target. No application permissions, keys, defaults or business logic.
CREATE TABLE `stage_abuse_reports` (
  `id` char(36) NOT NULL,
  `letter_id` char(36) NOT NULL,
  `reason` longtext NOT NULL,
  `details` longtext,
  `status` longtext NOT NULL,
  `reviewer_id` char(36),
  `reviewed_at` datetime(6),
  `created_at` datetime(6) NOT NULL
);

CREATE TABLE `stage_account_sessions` (
  `session_hash` longtext NOT NULL,
  `user_id` char(36) NOT NULL,
  `created_at` datetime(6) NOT NULL,
  `expires_at` datetime(6) NOT NULL,
  `credential_revision` longtext
);

CREATE TABLE `stage_addon_catalogue` (
  `code` longtext NOT NULL,
  `name` longtext NOT NULL,
  `description` longtext NOT NULL,
  `category` longtext NOT NULL,
  `credit_cost` int NOT NULL,
  `illustrative_usd_cents` int NOT NULL,
  `max_per_letter` int NOT NULL,
  `requires_media_storage` tinyint(1) NOT NULL,
  `active` tinyint(1) NOT NULL,
  `sort_order` int NOT NULL,
  `updated_at` datetime(6) NOT NULL
);

CREATE TABLE `stage_addon_uses` (
  `id` char(36) NOT NULL,
  `letter_addon_id` char(36) NOT NULL,
  `letter_id` char(36) NOT NULL,
  `purchase_id` char(36),
  `award_id` char(36),
  `used_at` datetime(6) NOT NULL
);

CREATE TABLE `stage_admin_audit_logs` (
  `id` char(36) NOT NULL,
  `admin_user_id` char(36),
  `action` longtext NOT NULL,
  `target_type` longtext NOT NULL,
  `target_id` char(36) NOT NULL,
  `metadata` json NOT NULL,
  `created_at` datetime(6) NOT NULL
);

CREATE TABLE `stage_admin_roles` (
  `user_id` char(36) NOT NULL,
  `role` longtext NOT NULL
);

CREATE TABLE `stage_ambassadors` (
  `user_id` char(36) NOT NULL,
  `code` longtext NOT NULL,
  `status` longtext NOT NULL,
  `recruited_by` char(36),
  `created_at` datetime(6) NOT NULL,
  `updated_at` datetime(6) NOT NULL,
  `accepted_terms_at` datetime(6)
);

CREATE TABLE `stage_analytics_events` (
  `id` char(36) NOT NULL,
  `event_name` longtext NOT NULL,
  `anonymous_session_id` longtext,
  `letter_id` char(36),
  `properties` json NOT NULL,
  `created_at` datetime(6) NOT NULL
);

CREATE TABLE `stage_asset_terms` (
  `expense_id` char(36) NOT NULL,
  `months` int NOT NULL
);

CREATE TABLE `stage_badge_catalogue` (
  `code` longtext NOT NULL,
  `name` longtext NOT NULL,
  `description` longtext NOT NULL,
  `track` longtext NOT NULL,
  `threshold_kind` longtext NOT NULL,
  `threshold_value` int NOT NULL,
  `active` tinyint(1) NOT NULL
);

CREATE TABLE `stage_campaign_recipients` (
  `id` char(36) NOT NULL,
  `campaign_id` char(36) NOT NULL,
  `recipient_name` longtext NOT NULL,
  `recipient_hash` longtext NOT NULL,
  `consent_basis` longtext NOT NULL,
  `personal_note` longtext NOT NULL,
  `token_hash` longtext,
  `status` longtext NOT NULL,
  `opened_at` datetime(6),
  `created_at` datetime(6) NOT NULL
);

CREATE TABLE `stage_challenge_claims` (
  `user_id` char(36) NOT NULL,
  `challenge_code` longtext NOT NULL,
  `award_id` char(36),
  `claimed_at` datetime(6) NOT NULL
);

CREATE TABLE `stage_challenges` (
  `code` longtext NOT NULL,
  `name` longtext NOT NULL,
  `description` longtext NOT NULL,
  `track` longtext NOT NULL,
  `goal_days` int NOT NULL,
  `xp_reward` int NOT NULL,
  `promo_points_reward` int NOT NULL,
  `active` tinyint(1) NOT NULL
);

CREATE TABLE `stage_collaboration_usage` (
  `member` char(36) NOT NULL,
  `kind` longtext NOT NULL,
  `item` char(36) NOT NULL,
  `purchase` char(36),
  `period_start` datetime(6),
  `recorded_at` datetime(6) NOT NULL
);

CREATE TABLE `stage_commission_ledger` (
  `id` char(36) NOT NULL,
  `event_key` longtext NOT NULL,
  `ambassador_user_id` char(36) NOT NULL,
  `referred_user_id` char(36),
  `purchase_id` char(36),
  `payout_id` char(36),
  `level` int NOT NULL,
  `rate_bps` int NOT NULL,
  `base_amount_minor` bigint NOT NULL,
  `commission_minor` bigint NOT NULL,
  `currency` longtext NOT NULL,
  `entry_type` longtext NOT NULL,
  `status` longtext NOT NULL,
  `eligible_at` datetime(6),
  `created_at` datetime(6) NOT NULL
);

CREATE TABLE `stage_credit_spend` (
  `letter_id` char(36) NOT NULL,
  `purchase_id` char(36) NOT NULL,
  `used_at` datetime(6) NOT NULL
);

CREATE TABLE `stage_crypto_invoices` (
  `reference` longtext NOT NULL,
  `invoice` longtext NOT NULL,
  `payment` longtext,
  `state` longtext NOT NULL,
  `updated_at` datetime(6) NOT NULL
);

CREATE TABLE `stage_daily_metrics` (
  `day` date NOT NULL,
  `event_type` longtext NOT NULL,
  `total` bigint NOT NULL
);

CREATE TABLE `stage_domain_outbox` (
  `id` char(36) NOT NULL,
  `event_type` longtext NOT NULL,
  `source_key` longtext NOT NULL,
  `aggregate_id` char(36) NOT NULL,
  `occurred_at` datetime(6) NOT NULL,
  `processed_at` datetime(6)
);

CREATE TABLE `stage_enterprise_campaigns` (
  `id` char(36) NOT NULL,
  `org_id` char(36) NOT NULL,
  `title` longtext NOT NULL,
  `occasion` longtext NOT NULL,
  `template_key` longtext NOT NULL,
  `sender_name` longtext NOT NULL,
  `status` longtext NOT NULL,
  `scheduled_for` datetime(6),
  `retention_until` datetime(6),
  `created_by` char(36) NOT NULL,
  `created_at` datetime(6) NOT NULL,
  `updated_at` datetime(6) NOT NULL
);

CREATE TABLE `stage_entitlements` (
  `id` char(36) NOT NULL,
  `purchase_id` char(36) NOT NULL,
  `owner_key` longtext NOT NULL,
  `entitlement_code` longtext NOT NULL,
  `letter_id` char(36) NOT NULL,
  `starts_at` datetime(6) NOT NULL,
  `ends_at` datetime(6),
  `revoked_at` datetime(6)
);

CREATE TABLE `stage_finance_expenses` (
  `id` char(36) NOT NULL,
  `recorded_by` char(36) NOT NULL,
  `incurred` date NOT NULL,
  `kind` longtext NOT NULL,
  `currency` longtext NOT NULL,
  `amount_minor` bigint NOT NULL,
  `description` longtext NOT NULL,
  `created_at` datetime(6) NOT NULL
);

CREATE TABLE `stage_free_trial_publications` (
  `letter_id` char(36) NOT NULL,
  `owner_key` longtext NOT NULL,
  `published_at` datetime(6) NOT NULL
);

CREATE TABLE `stage_group_contributions` (
  `id` char(36) NOT NULL,
  `group_id` char(36) NOT NULL,
  `contributor_user_id` char(36),
  `actor_hash` longtext NOT NULL,
  `display_name` longtext NOT NULL,
  `message_text` longtext NOT NULL,
  `visibility` longtext NOT NULL,
  `created_at` datetime(6) NOT NULL,
  `updated_at` datetime(6) NOT NULL
);

CREATE TABLE `stage_group_experiences` (
  `id` char(36) NOT NULL,
  `organiser_user_id` char(36) NOT NULL,
  `title` longtext NOT NULL,
  `recipient_name` longtext NOT NULL,
  `occasion` longtext NOT NULL,
  `template_key` longtext NOT NULL,
  `invite_token_hash` longtext NOT NULL,
  `invite_expires_at` datetime(6) NOT NULL,
  `contributor_cap` int NOT NULL,
  `moderation_required` tinyint(1) NOT NULL,
  `public_token_hash` longtext,
  `status` longtext NOT NULL,
  `published_at` datetime(6),
  `expires_at` datetime(6),
  `created_at` datetime(6) NOT NULL,
  `updated_at` datetime(6) NOT NULL,
  `link_nonce` longtext
);

CREATE TABLE `stage_guest_claims` (
  `guest_key` longtext NOT NULL,
  `user_id` char(36) NOT NULL,
  `claimed_at` datetime(6) NOT NULL,
  `letter_count` int NOT NULL
);

CREATE TABLE `stage_guest_networks` (
  `owner_key` longtext NOT NULL,
  `address` varchar(50) NOT NULL,
  `seen_at` datetime(6) NOT NULL
);

CREATE TABLE `stage_hosted_checkouts` (
  `reference` longtext NOT NULL,
  `provider` longtext NOT NULL,
  `session_id` longtext NOT NULL,
  `proof` json,
  `created_at` datetime(6) NOT NULL
);

CREATE TABLE `stage_letter_access_tokens` (
  `id` char(36) NOT NULL,
  `letter_id` char(36) NOT NULL,
  `token_hash` longtext NOT NULL,
  `created_at` datetime(6) NOT NULL,
  `revoked_at` datetime(6),
  `last_accessed_at` datetime(6)
);

CREATE TABLE `stage_letter_addons` (
  `id` char(36) NOT NULL,
  `letter_id` char(36) NOT NULL,
  `addon_code` longtext NOT NULL,
  `owner_key` longtext NOT NULL,
  `credits_spent` int NOT NULL,
  `metadata` json NOT NULL,
  `status` longtext NOT NULL,
  `created_at` datetime(6) NOT NULL,
  `updated_at` datetime(6) NOT NULL
);

CREATE TABLE `stage_letter_debits` (
  `id` char(36) NOT NULL,
  `letter_id` char(36) NOT NULL,
  `purchase_id` char(36),
  `award_id` char(36),
  `units` int NOT NULL,
  `used_at` datetime(6) NOT NULL
);

CREATE TABLE `stage_letter_policy_versions` (
  `id` char(36) NOT NULL,
  `version` int NOT NULL,
  `max_chars` int NOT NULL,
  `free_duration_days` int,
  `effective_from` datetime(6) NOT NULL,
  `created_at` datetime(6) NOT NULL
);

CREATE TABLE `stage_letter_responses` (
  `id` char(36) NOT NULL,
  `letter_id` char(36) NOT NULL,
  `author_id` char(36) NOT NULL,
  `body` longtext NOT NULL,
  `created_at` datetime(6) NOT NULL,
  `hidden` tinyint(1) NOT NULL,
  `reported` tinyint(1) NOT NULL
);

CREATE TABLE `stage_letter_status_history` (
  `id` char(36) NOT NULL,
  `letter_id` char(36) NOT NULL,
  `status` longtext NOT NULL,
  `created_at` datetime(6) NOT NULL
);

CREATE TABLE `stage_letters` (
  `id` char(36) NOT NULL,
  `creator_user_id` char(36),
  `creator_guest_id` longtext,
  `occasion` longtext NOT NULL,
  `template_key` longtext NOT NULL,
  `sender_name` longtext NOT NULL,
  `recipient_name` longtext NOT NULL,
  `message_text` longtext NOT NULL,
  `signoff` longtext NOT NULL,
  `status` longtext NOT NULL,
  `published_at` datetime(6),
  `expires_at` datetime(6),
  `created_at` datetime(6) NOT NULL,
  `updated_at` datetime(6) NOT NULL,
  `policy_version_id` char(36),
  `free_link_duration_seconds` int,
  `reveal_key` longtext,
  `reveal_config` json NOT NULL
);

CREATE TABLE `stage_login_failures` (
  `bucket` longtext NOT NULL,
  `failures` int NOT NULL,
  `started` datetime(6) NOT NULL,
  `locked_until` datetime(6),
  `lease` char(36),
  `lease_until` datetime(6)
);

CREATE TABLE `stage_login_policy` (
  `id` int NOT NULL,
  `attempts` int NOT NULL,
  `window_minutes` int NOT NULL,
  `lock_minutes` int NOT NULL
);

CREATE TABLE `stage_mail_image_consent` (
  `member` char(36) NOT NULL,
  `opted_at` datetime(6) NOT NULL
);

CREATE TABLE `stage_mail_image_loads` (
  `mail` char(36) NOT NULL,
  `member` char(36) NOT NULL,
  `token` char(36) NOT NULL,
  `expires_at` datetime(6) NOT NULL,
  `loaded` tinyint(1) NOT NULL
);

CREATE TABLE `stage_mail_outbox` (
  `id` char(36) NOT NULL,
  `user_id` char(36) NOT NULL,
  `kind` longtext NOT NULL,
  `event_key` longtext NOT NULL,
  `amount_minor` bigint,
  `currency` longtext,
  `purchase_id` char(36),
  `created_at` datetime(6) NOT NULL,
  `due_at` datetime(6) NOT NULL,
  `state` longtext NOT NULL,
  `attempts` int NOT NULL,
  `lease` char(36),
  `provider` longtext,
  `message_id` longtext,
  `updated_at` datetime(6) NOT NULL
);

CREATE TABLE `stage_mail_routes` (
  `job` longtext NOT NULL,
  `service` longtext NOT NULL,
  `receipt` longtext,
  `started_at` datetime(6) NOT NULL
);

CREATE TABLE `stage_mail_settings` (
  `singleton` tinyint(1) NOT NULL,
  `enabled_since` datetime(6),
  `next_check` datetime(6),
  `routing` longtext NOT NULL
);

CREATE TABLE `stage_mail_signals` (
  `service` longtext NOT NULL,
  `channel` longtext NOT NULL,
  `result` longtext NOT NULL,
  `observed_at` datetime(6) NOT NULL,
  `attempts` bigint NOT NULL,
  `failures` bigint NOT NULL,
  `last_failure` datetime(6),
  `last_reason` longtext
);

CREATE TABLE `stage_media_assets` (
  `id` char(36) NOT NULL,
  `letter_id` char(36) NOT NULL,
  `owner_key` longtext NOT NULL,
  `kind` longtext NOT NULL,
  `mime_type` longtext NOT NULL,
  `object_key` longtext NOT NULL,
  `byte_size` bigint NOT NULL,
  `sha256_hex` longtext,
  `status` longtext NOT NULL,
  `created_at` datetime(6) NOT NULL,
  `updated_at` datetime(6) NOT NULL
);

CREATE TABLE `stage_membership_offers` (
  `code` longtext NOT NULL,
  `title` longtext NOT NULL,
  `months` int NOT NULL,
  `letters` int NOT NULL,
  `extras` int NOT NULL,
  `ngn` bigint NOT NULL,
  `usd` bigint
);

CREATE TABLE `stage_membership_uses` (
  `purchase_id` char(36) NOT NULL,
  `period_start` datetime(6) NOT NULL,
  `letter_id` char(36) NOT NULL,
  `addon_id` char(36),
  `used_at` datetime(6) NOT NULL
);

CREATE TABLE `stage_monthly_budgets` (
  `currency` longtext NOT NULL,
  `period` date NOT NULL,
  `amount_minor` bigint NOT NULL
);

CREATE TABLE `stage_organisation_members` (
  `org_id` char(36) NOT NULL,
  `user_id` char(36) NOT NULL,
  `role` longtext NOT NULL,
  `added_at` datetime(6) NOT NULL
);

CREATE TABLE `stage_organisation_suppressions` (
  `org_id` char(36) NOT NULL,
  `email_hash` longtext NOT NULL,
  `reason` longtext NOT NULL,
  `created_at` datetime(6) NOT NULL
);

CREATE TABLE `stage_organisations` (
  `id` char(36) NOT NULL,
  `name` longtext NOT NULL,
  `slug` longtext NOT NULL,
  `brand_color` longtext NOT NULL,
  `logo_url` longtext,
  `retention_days` int NOT NULL,
  `status` longtext NOT NULL,
  `created_by` char(36) NOT NULL,
  `created_at` datetime(6) NOT NULL,
  `updated_at` datetime(6) NOT NULL
);

CREATE TABLE `stage_payment_events` (
  `fingerprint` longtext NOT NULL,
  `event_name` longtext NOT NULL,
  `reference` longtext,
  `created_at` datetime(6) NOT NULL,
  `processed_at` datetime(6)
);

CREATE TABLE `stage_payout_accounts` (
  `member` char(36) NOT NULL,
  `bank` longtext NOT NULL,
  `holder` longtext NOT NULL,
  `last4` longtext NOT NULL,
  `recipient` longtext NOT NULL,
  `mode` longtext NOT NULL,
  `changed_at` datetime(6) NOT NULL
);

CREATE TABLE `stage_payout_transfers` (
  `payout` char(36) NOT NULL,
  `recipient` longtext NOT NULL,
  `mode` longtext NOT NULL,
  `bank` longtext NOT NULL,
  `last4` longtext NOT NULL,
  `ref` longtext NOT NULL,
  `state` longtext NOT NULL,
  `transfer_code` longtext,
  `fee_minor` bigint,
  `updated_at` datetime(6) NOT NULL
);

CREATE TABLE `stage_point_awards` (
  `id` char(36) NOT NULL,
  `owner_key` longtext NOT NULL,
  `points` int NOT NULL,
  `created_at` datetime(6) NOT NULL,
  `expires_at` datetime(6) NOT NULL
);

CREATE TABLE `stage_point_uses` (
  `letter_id` char(36) NOT NULL,
  `kind` longtext NOT NULL,
  `purchase_id` char(36),
  `award_id` char(36),
  `used_at` datetime(6) NOT NULL,
  `previous_expiry` datetime(6)
);

CREATE TABLE `stage_price_books` (
  `id` char(36) NOT NULL,
  `market` longtext NOT NULL,
  `currency` longtext NOT NULL,
  `active` tinyint(1) NOT NULL
);

CREATE TABLE `stage_price_versions` (
  `id` char(36) NOT NULL,
  `price_book_id` char(36) NOT NULL,
  `product_code` longtext NOT NULL,
  `amount_minor` bigint NOT NULL,
  `duration_days` int,
  `enabled` tinyint(1) NOT NULL,
  `effective_from` datetime(6) NOT NULL,
  `created_at` datetime(6) NOT NULL
);

CREATE TABLE `stage_products` (
  `code` longtext NOT NULL,
  `template_key` longtext NOT NULL,
  `amount_minor` bigint NOT NULL,
  `currency` longtext NOT NULL,
  `active` tinyint(1) NOT NULL,
  `credits` int NOT NULL
);

CREATE TABLE `stage_profiles` (
  `id` char(36) NOT NULL,
  `display_name` longtext,
  `created_at` datetime(6) NOT NULL
);

CREATE TABLE `stage_purchases` (
  `id` char(36) NOT NULL,
  `owner_key` longtext NOT NULL,
  `letter_id` char(36),
  `product_code` longtext NOT NULL,
  `template_key` longtext NOT NULL,
  `amount_minor` bigint NOT NULL,
  `currency` longtext NOT NULL,
  `status` longtext NOT NULL,
  `paystack_reference` longtext NOT NULL,
  `idempotency_key` char(36) NOT NULL,
  `checkout_url` longtext,
  `transaction_id` longtext,
  `paid_at` datetime(6),
  `created_at` datetime(6) NOT NULL,
  `updated_at` datetime(6) NOT NULL,
  `price_version_id` char(36),
  `purchase_market` longtext,
  `duration_days` int,
  `entitlement_snapshot` json,
  `credits` int NOT NULL,
  `funding_source` longtext NOT NULL
);

CREATE TABLE `stage_rate_limits` (
  `bucket` longtext NOT NULL,
  `count` int NOT NULL,
  `expires_at` datetime(6) NOT NULL
);

CREATE TABLE `stage_reactions` (
  `id` char(36) NOT NULL,
  `letter_id` char(36) NOT NULL,
  `actor_hash` longtext NOT NULL,
  `reaction` longtext NOT NULL,
  `created_at` datetime(6) NOT NULL,
  `updated_at` datetime(6) NOT NULL
);

CREATE TABLE `stage_referral_attributions` (
  `referred_user_id` char(36) NOT NULL,
  `referrer_user_id` char(36) NOT NULL,
  `code` longtext NOT NULL,
  `source_channel` longtext NOT NULL,
  `attributed_at` datetime(6) NOT NULL,
  `expires_at` datetime(6) NOT NULL,
  `first_purchase_id` char(36),
  `commission_start` datetime(6),
  `months_used` int NOT NULL
);

CREATE TABLE `stage_referral_milestones` (
  `ambassador_user_id` char(36) NOT NULL,
  `threshold` int NOT NULL,
  `milestone_key` longtext NOT NULL,
  `promo_points` int NOT NULL,
  `award_id` char(36),
  `unlocked_at` datetime(6) NOT NULL
);

CREATE TABLE `stage_referral_payouts` (
  `id` char(36) NOT NULL,
  `ambassador_user_id` char(36) NOT NULL,
  `amount_minor` bigint NOT NULL,
  `currency` longtext NOT NULL,
  `status` longtext NOT NULL,
  `reference` longtext,
  `requested_at` datetime(6) NOT NULL,
  `processed_at` datetime(6),
  `processed_by` char(36)
);

CREATE TABLE `stage_referral_settings` (
  `id` int NOT NULL,
  `direct_bps` int NOT NULL,
  `override_bps` int NOT NULL,
  `max_recruited` int NOT NULL,
  `attribution_days` int NOT NULL,
  `hold_days` int NOT NULL,
  `min_payout_minor` bigint NOT NULL,
  `updated_at` datetime(6) NOT NULL
);

CREATE TABLE `stage_response_blocks` (
  `creator` char(36) NOT NULL,
  `author` char(36) NOT NULL
);

CREATE TABLE `stage_response_deliveries` (
  `id` char(36) NOT NULL,
  `response_id` char(36) NOT NULL,
  `member` char(36) NOT NULL,
  `device` char(36),
  `due_at` datetime(6) NOT NULL,
  `attempts` int NOT NULL,
  `lease` char(36),
  `state` longtext NOT NULL
);

CREATE TABLE `stage_response_devices` (
  `id` char(36) NOT NULL,
  `member` char(36) NOT NULL,
  `endpoint` longtext NOT NULL,
  `subscription` json NOT NULL,
  `created_at` datetime(6) NOT NULL
);

CREATE TABLE `stage_response_preferences` (
  `creator` char(36) NOT NULL,
  `enabled` tinyint(1) NOT NULL,
  `email` tinyint(1) NOT NULL
);

CREATE TABLE `stage_reveal_catalogue` (
  `key` longtext NOT NULL,
  `number` int NOT NULL,
  `name` longtext NOT NULL,
  `direction` longtext NOT NULL,
  `tier` longtext NOT NULL,
  `credit_cost` int NOT NULL,
  `is_flagship` tinyint(1) NOT NULL,
  `tagline` longtext NOT NULL,
  `interaction_label` longtext NOT NULL,
  `active` tinyint(1) NOT NULL
);

CREATE TABLE `stage_reveal_unlocks` (
  `letter_id` char(36) NOT NULL,
  `reveal_key` longtext NOT NULL,
  `owner_key` longtext NOT NULL,
  `credits_spent` int NOT NULL,
  `purchase_id` char(36),
  `award_id` char(36),
  `unlocked_at` datetime(6) NOT NULL
);

CREATE TABLE `stage_reward_rules` (
  `event_code` longtext NOT NULL,
  `points` int NOT NULL,
  `daily_limit` int NOT NULL
);

CREATE TABLE `stage_risk_events` (
  `id` char(36) NOT NULL,
  `rule_code` longtext NOT NULL,
  `severity` longtext NOT NULL,
  `decision` longtext NOT NULL,
  `event_type` longtext NOT NULL,
  `actor_key` longtext NOT NULL,
  `device_hash` longtext,
  `ip_hash` longtext,
  `status` longtext NOT NULL,
  `details` json NOT NULL,
  `created_at` datetime(6) NOT NULL,
  `reviewed_at` datetime(6),
  `reviewed_by` char(36)
);

CREATE TABLE `stage_risk_referral_links` (
  `referred_actor` longtext NOT NULL,
  `referrer_actor` longtext NOT NULL,
  `device_hash` longtext,
  `ip_hash` longtext,
  `email_hash` longtext,
  `created_at` datetime(6) NOT NULL
);

CREATE TABLE `stage_risk_signals` (
  `id` char(36) NOT NULL,
  `event_type` longtext NOT NULL,
  `actor_key` longtext NOT NULL,
  `device_hash` longtext,
  `ip_hash` longtext,
  `subnet_hash` longtext,
  `ua_hash` longtext,
  `email_hash` longtext,
  `target_key` longtext,
  `created_at` datetime(6) NOT NULL
);

CREATE TABLE `stage_signup_trial_usage` (
  `user_id` char(36) NOT NULL,
  `spent` int NOT NULL
);

CREATE TABLE `stage_support_requests` (
  `id` char(36) NOT NULL,
  `receipt_hash` longtext NOT NULL,
  `category` longtext NOT NULL,
  `email` longtext,
  `message` longtext NOT NULL,
  `status` longtext NOT NULL,
  `reply` longtext NOT NULL,
  `revision` int NOT NULL,
  `created_at` datetime(6) NOT NULL,
  `updated_at` datetime(6) NOT NULL
);

CREATE TABLE `stage_user_badges` (
  `user_id` char(36) NOT NULL,
  `badge_code` longtext NOT NULL,
  `unlocked_at` datetime(6) NOT NULL
);

CREATE TABLE `stage_user_gamification_settings` (
  `user_id` char(36) NOT NULL,
  `timezone` longtext NOT NULL,
  `last_tz_change_at` datetime(6),
  `updated_at` datetime(6) NOT NULL
);

CREATE TABLE `stage_user_streaks` (
  `user_id` char(36) NOT NULL,
  `track` longtext NOT NULL,
  `current_streak` int NOT NULL,
  `longest_streak` int NOT NULL,
  `last_active_date` date,
  `grace_used_on` date,
  `updated_at` datetime(6) NOT NULL
);

CREATE TABLE `stage_user_track_progress` (
  `user_id` char(36) NOT NULL,
  `track` longtext NOT NULL,
  `total_xp` bigint NOT NULL,
  `level` int NOT NULL,
  `updated_at` datetime(6) NOT NULL
);

CREATE TABLE `stage_xp_events` (
  `id` char(36) NOT NULL,
  `idempotency_key` longtext NOT NULL,
  `user_id` char(36) NOT NULL,
  `track` longtext NOT NULL,
  `event_code` longtext NOT NULL,
  `xp_delta` int NOT NULL,
  `reversal_of` char(36),
  `local_date` date NOT NULL,
  `metadata` json NOT NULL,
  `created_at` datetime(6) NOT NULL
);
