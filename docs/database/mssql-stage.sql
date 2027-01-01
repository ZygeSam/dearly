-- Empty staging schema only. Use an isolated target. No application permissions, keys, defaults or business logic.
CREATE TABLE [stage_abuse_reports] (
  [id] uniqueidentifier NOT NULL,
  [letter_id] uniqueidentifier NOT NULL,
  [reason] nvarchar(max) NOT NULL,
  [details] nvarchar(max),
  [status] nvarchar(max) NOT NULL,
  [reviewer_id] uniqueidentifier,
  [reviewed_at] datetimeoffset(6),
  [created_at] datetimeoffset(6) NOT NULL
);

CREATE TABLE [stage_account_sessions] (
  [session_hash] nvarchar(max) NOT NULL,
  [user_id] uniqueidentifier NOT NULL,
  [created_at] datetimeoffset(6) NOT NULL,
  [expires_at] datetimeoffset(6) NOT NULL,
  [credential_revision] nvarchar(max)
);

CREATE TABLE [stage_addon_catalogue] (
  [code] nvarchar(max) NOT NULL,
  [name] nvarchar(max) NOT NULL,
  [description] nvarchar(max) NOT NULL,
  [category] nvarchar(max) NOT NULL,
  [credit_cost] int NOT NULL,
  [illustrative_usd_cents] int NOT NULL,
  [max_per_letter] int NOT NULL,
  [requires_media_storage] bit NOT NULL,
  [active] bit NOT NULL,
  [sort_order] int NOT NULL,
  [updated_at] datetimeoffset(6) NOT NULL
);

CREATE TABLE [stage_addon_uses] (
  [id] uniqueidentifier NOT NULL,
  [letter_addon_id] uniqueidentifier NOT NULL,
  [letter_id] uniqueidentifier NOT NULL,
  [purchase_id] uniqueidentifier,
  [award_id] uniqueidentifier,
  [used_at] datetimeoffset(6) NOT NULL
);

CREATE TABLE [stage_admin_audit_logs] (
  [id] uniqueidentifier NOT NULL,
  [admin_user_id] uniqueidentifier,
  [action] nvarchar(max) NOT NULL,
  [target_type] nvarchar(max) NOT NULL,
  [target_id] uniqueidentifier NOT NULL,
  [metadata] nvarchar(max) NOT NULL,
  [created_at] datetimeoffset(6) NOT NULL
);

CREATE TABLE [stage_admin_roles] (
  [user_id] uniqueidentifier NOT NULL,
  [role] nvarchar(max) NOT NULL
);

CREATE TABLE [stage_ambassadors] (
  [user_id] uniqueidentifier NOT NULL,
  [code] nvarchar(max) NOT NULL,
  [status] nvarchar(max) NOT NULL,
  [recruited_by] uniqueidentifier,
  [created_at] datetimeoffset(6) NOT NULL,
  [updated_at] datetimeoffset(6) NOT NULL,
  [accepted_terms_at] datetimeoffset(6)
);

CREATE TABLE [stage_analytics_events] (
  [id] uniqueidentifier NOT NULL,
  [event_name] nvarchar(max) NOT NULL,
  [anonymous_session_id] nvarchar(max),
  [letter_id] uniqueidentifier,
  [properties] nvarchar(max) NOT NULL,
  [created_at] datetimeoffset(6) NOT NULL
);

CREATE TABLE [stage_asset_terms] (
  [expense_id] uniqueidentifier NOT NULL,
  [months] int NOT NULL
);

CREATE TABLE [stage_badge_catalogue] (
  [code] nvarchar(max) NOT NULL,
  [name] nvarchar(max) NOT NULL,
  [description] nvarchar(max) NOT NULL,
  [track] nvarchar(max) NOT NULL,
  [threshold_kind] nvarchar(max) NOT NULL,
  [threshold_value] int NOT NULL,
  [active] bit NOT NULL
);

CREATE TABLE [stage_campaign_recipients] (
  [id] uniqueidentifier NOT NULL,
  [campaign_id] uniqueidentifier NOT NULL,
  [recipient_name] nvarchar(max) NOT NULL,
  [recipient_hash] nvarchar(max) NOT NULL,
  [consent_basis] nvarchar(max) NOT NULL,
  [personal_note] nvarchar(max) NOT NULL,
  [token_hash] nvarchar(max),
  [status] nvarchar(max) NOT NULL,
  [opened_at] datetimeoffset(6),
  [created_at] datetimeoffset(6) NOT NULL
);

CREATE TABLE [stage_challenge_claims] (
  [user_id] uniqueidentifier NOT NULL,
  [challenge_code] nvarchar(max) NOT NULL,
  [award_id] uniqueidentifier,
  [claimed_at] datetimeoffset(6) NOT NULL
);

CREATE TABLE [stage_challenges] (
  [code] nvarchar(max) NOT NULL,
  [name] nvarchar(max) NOT NULL,
  [description] nvarchar(max) NOT NULL,
  [track] nvarchar(max) NOT NULL,
  [goal_days] int NOT NULL,
  [xp_reward] int NOT NULL,
  [promo_points_reward] int NOT NULL,
  [active] bit NOT NULL
);

CREATE TABLE [stage_collaboration_usage] (
  [member] uniqueidentifier NOT NULL,
  [kind] nvarchar(max) NOT NULL,
  [item] uniqueidentifier NOT NULL,
  [purchase] uniqueidentifier,
  [period_start] datetimeoffset(6),
  [recorded_at] datetimeoffset(6) NOT NULL
);

CREATE TABLE [stage_commission_ledger] (
  [id] uniqueidentifier NOT NULL,
  [event_key] nvarchar(max) NOT NULL,
  [ambassador_user_id] uniqueidentifier NOT NULL,
  [referred_user_id] uniqueidentifier,
  [purchase_id] uniqueidentifier,
  [payout_id] uniqueidentifier,
  [level] int NOT NULL,
  [rate_bps] int NOT NULL,
  [base_amount_minor] bigint NOT NULL,
  [commission_minor] bigint NOT NULL,
  [currency] nvarchar(max) NOT NULL,
  [entry_type] nvarchar(max) NOT NULL,
  [status] nvarchar(max) NOT NULL,
  [eligible_at] datetimeoffset(6),
  [created_at] datetimeoffset(6) NOT NULL
);

CREATE TABLE [stage_credit_spend] (
  [letter_id] uniqueidentifier NOT NULL,
  [purchase_id] uniqueidentifier NOT NULL,
  [used_at] datetimeoffset(6) NOT NULL
);

CREATE TABLE [stage_crypto_invoices] (
  [reference] nvarchar(max) NOT NULL,
  [invoice] nvarchar(max) NOT NULL,
  [payment] nvarchar(max),
  [state] nvarchar(max) NOT NULL,
  [updated_at] datetimeoffset(6) NOT NULL
);

CREATE TABLE [stage_daily_metrics] (
  [day] date NOT NULL,
  [event_type] nvarchar(max) NOT NULL,
  [total] bigint NOT NULL
);

CREATE TABLE [stage_domain_outbox] (
  [id] uniqueidentifier NOT NULL,
  [event_type] nvarchar(max) NOT NULL,
  [source_key] nvarchar(max) NOT NULL,
  [aggregate_id] uniqueidentifier NOT NULL,
  [occurred_at] datetimeoffset(6) NOT NULL,
  [processed_at] datetimeoffset(6)
);

CREATE TABLE [stage_enterprise_campaigns] (
  [id] uniqueidentifier NOT NULL,
  [org_id] uniqueidentifier NOT NULL,
  [title] nvarchar(max) NOT NULL,
  [occasion] nvarchar(max) NOT NULL,
  [template_key] nvarchar(max) NOT NULL,
  [sender_name] nvarchar(max) NOT NULL,
  [status] nvarchar(max) NOT NULL,
  [scheduled_for] datetimeoffset(6),
  [retention_until] datetimeoffset(6),
  [created_by] uniqueidentifier NOT NULL,
  [created_at] datetimeoffset(6) NOT NULL,
  [updated_at] datetimeoffset(6) NOT NULL
);

CREATE TABLE [stage_entitlements] (
  [id] uniqueidentifier NOT NULL,
  [purchase_id] uniqueidentifier NOT NULL,
  [owner_key] nvarchar(max) NOT NULL,
  [entitlement_code] nvarchar(max) NOT NULL,
  [letter_id] uniqueidentifier NOT NULL,
  [starts_at] datetimeoffset(6) NOT NULL,
  [ends_at] datetimeoffset(6),
  [revoked_at] datetimeoffset(6)
);

CREATE TABLE [stage_finance_expenses] (
  [id] uniqueidentifier NOT NULL,
  [recorded_by] uniqueidentifier NOT NULL,
  [incurred] date NOT NULL,
  [kind] nvarchar(max) NOT NULL,
  [currency] nvarchar(max) NOT NULL,
  [amount_minor] bigint NOT NULL,
  [description] nvarchar(max) NOT NULL,
  [created_at] datetimeoffset(6) NOT NULL
);

CREATE TABLE [stage_free_trial_publications] (
  [letter_id] uniqueidentifier NOT NULL,
  [owner_key] nvarchar(max) NOT NULL,
  [published_at] datetimeoffset(6) NOT NULL
);

CREATE TABLE [stage_group_contributions] (
  [id] uniqueidentifier NOT NULL,
  [group_id] uniqueidentifier NOT NULL,
  [contributor_user_id] uniqueidentifier,
  [actor_hash] nvarchar(max) NOT NULL,
  [display_name] nvarchar(max) NOT NULL,
  [message_text] nvarchar(max) NOT NULL,
  [visibility] nvarchar(max) NOT NULL,
  [created_at] datetimeoffset(6) NOT NULL,
  [updated_at] datetimeoffset(6) NOT NULL
);

CREATE TABLE [stage_group_experiences] (
  [id] uniqueidentifier NOT NULL,
  [organiser_user_id] uniqueidentifier NOT NULL,
  [title] nvarchar(max) NOT NULL,
  [recipient_name] nvarchar(max) NOT NULL,
  [occasion] nvarchar(max) NOT NULL,
  [template_key] nvarchar(max) NOT NULL,
  [invite_token_hash] nvarchar(max) NOT NULL,
  [invite_expires_at] datetimeoffset(6) NOT NULL,
  [contributor_cap] int NOT NULL,
  [moderation_required] bit NOT NULL,
  [public_token_hash] nvarchar(max),
  [status] nvarchar(max) NOT NULL,
  [published_at] datetimeoffset(6),
  [expires_at] datetimeoffset(6),
  [created_at] datetimeoffset(6) NOT NULL,
  [updated_at] datetimeoffset(6) NOT NULL,
  [link_nonce] nvarchar(max)
);

CREATE TABLE [stage_guest_claims] (
  [guest_key] nvarchar(max) NOT NULL,
  [user_id] uniqueidentifier NOT NULL,
  [claimed_at] datetimeoffset(6) NOT NULL,
  [letter_count] int NOT NULL
);

CREATE TABLE [stage_guest_networks] (
  [owner_key] nvarchar(max) NOT NULL,
  [address] varchar(50) NOT NULL,
  [seen_at] datetimeoffset(6) NOT NULL
);

CREATE TABLE [stage_hosted_checkouts] (
  [reference] nvarchar(max) NOT NULL,
  [provider] nvarchar(max) NOT NULL,
  [session_id] nvarchar(max) NOT NULL,
  [proof] nvarchar(max),
  [created_at] datetimeoffset(6) NOT NULL
);

CREATE TABLE [stage_letter_access_tokens] (
  [id] uniqueidentifier NOT NULL,
  [letter_id] uniqueidentifier NOT NULL,
  [token_hash] nvarchar(max) NOT NULL,
  [created_at] datetimeoffset(6) NOT NULL,
  [revoked_at] datetimeoffset(6),
  [last_accessed_at] datetimeoffset(6)
);

CREATE TABLE [stage_letter_addons] (
  [id] uniqueidentifier NOT NULL,
  [letter_id] uniqueidentifier NOT NULL,
  [addon_code] nvarchar(max) NOT NULL,
  [owner_key] nvarchar(max) NOT NULL,
  [credits_spent] int NOT NULL,
  [metadata] nvarchar(max) NOT NULL,
  [status] nvarchar(max) NOT NULL,
  [created_at] datetimeoffset(6) NOT NULL,
  [updated_at] datetimeoffset(6) NOT NULL
);

CREATE TABLE [stage_letter_debits] (
  [id] uniqueidentifier NOT NULL,
  [letter_id] uniqueidentifier NOT NULL,
  [purchase_id] uniqueidentifier,
  [award_id] uniqueidentifier,
  [units] int NOT NULL,
  [used_at] datetimeoffset(6) NOT NULL
);

CREATE TABLE [stage_letter_policy_versions] (
  [id] uniqueidentifier NOT NULL,
  [version] int NOT NULL,
  [max_chars] int NOT NULL,
  [free_duration_days] int,
  [effective_from] datetimeoffset(6) NOT NULL,
  [created_at] datetimeoffset(6) NOT NULL
);

CREATE TABLE [stage_letter_responses] (
  [id] uniqueidentifier NOT NULL,
  [letter_id] uniqueidentifier NOT NULL,
  [author_id] uniqueidentifier NOT NULL,
  [body] nvarchar(max) NOT NULL,
  [created_at] datetimeoffset(6) NOT NULL,
  [hidden] bit NOT NULL,
  [reported] bit NOT NULL
);

CREATE TABLE [stage_letter_status_history] (
  [id] uniqueidentifier NOT NULL,
  [letter_id] uniqueidentifier NOT NULL,
  [status] nvarchar(max) NOT NULL,
  [created_at] datetimeoffset(6) NOT NULL
);

CREATE TABLE [stage_letters] (
  [id] uniqueidentifier NOT NULL,
  [creator_user_id] uniqueidentifier,
  [creator_guest_id] nvarchar(max),
  [occasion] nvarchar(max) NOT NULL,
  [template_key] nvarchar(max) NOT NULL,
  [sender_name] nvarchar(max) NOT NULL,
  [recipient_name] nvarchar(max) NOT NULL,
  [message_text] nvarchar(max) NOT NULL,
  [signoff] nvarchar(max) NOT NULL,
  [status] nvarchar(max) NOT NULL,
  [published_at] datetimeoffset(6),
  [expires_at] datetimeoffset(6),
  [created_at] datetimeoffset(6) NOT NULL,
  [updated_at] datetimeoffset(6) NOT NULL,
  [policy_version_id] uniqueidentifier,
  [free_link_duration_seconds] int,
  [reveal_key] nvarchar(max),
  [reveal_config] nvarchar(max) NOT NULL
);

CREATE TABLE [stage_login_failures] (
  [bucket] nvarchar(max) NOT NULL,
  [failures] int NOT NULL,
  [started] datetimeoffset(6) NOT NULL,
  [locked_until] datetimeoffset(6),
  [lease] uniqueidentifier,
  [lease_until] datetimeoffset(6)
);

CREATE TABLE [stage_login_policy] (
  [id] int NOT NULL,
  [attempts] int NOT NULL,
  [window_minutes] int NOT NULL,
  [lock_minutes] int NOT NULL
);

CREATE TABLE [stage_mail_image_consent] (
  [member] uniqueidentifier NOT NULL,
  [opted_at] datetimeoffset(6) NOT NULL
);

CREATE TABLE [stage_mail_image_loads] (
  [mail] uniqueidentifier NOT NULL,
  [member] uniqueidentifier NOT NULL,
  [token] uniqueidentifier NOT NULL,
  [expires_at] datetimeoffset(6) NOT NULL,
  [loaded] bit NOT NULL
);

CREATE TABLE [stage_mail_outbox] (
  [id] uniqueidentifier NOT NULL,
  [user_id] uniqueidentifier NOT NULL,
  [kind] nvarchar(max) NOT NULL,
  [event_key] nvarchar(max) NOT NULL,
  [amount_minor] bigint,
  [currency] nvarchar(max),
  [purchase_id] uniqueidentifier,
  [created_at] datetimeoffset(6) NOT NULL,
  [due_at] datetimeoffset(6) NOT NULL,
  [state] nvarchar(max) NOT NULL,
  [attempts] int NOT NULL,
  [lease] uniqueidentifier,
  [provider] nvarchar(max),
  [message_id] nvarchar(max),
  [updated_at] datetimeoffset(6) NOT NULL
);

CREATE TABLE [stage_mail_routes] (
  [job] nvarchar(max) NOT NULL,
  [service] nvarchar(max) NOT NULL,
  [receipt] nvarchar(max),
  [started_at] datetimeoffset(6) NOT NULL
);

CREATE TABLE [stage_mail_settings] (
  [singleton] bit NOT NULL,
  [enabled_since] datetimeoffset(6),
  [next_check] datetimeoffset(6),
  [routing] nvarchar(max) NOT NULL
);

CREATE TABLE [stage_mail_signals] (
  [service] nvarchar(max) NOT NULL,
  [channel] nvarchar(max) NOT NULL,
  [result] nvarchar(max) NOT NULL,
  [observed_at] datetimeoffset(6) NOT NULL,
  [attempts] bigint NOT NULL,
  [failures] bigint NOT NULL,
  [last_failure] datetimeoffset(6),
  [last_reason] nvarchar(max)
);

CREATE TABLE [stage_media_assets] (
  [id] uniqueidentifier NOT NULL,
  [letter_id] uniqueidentifier NOT NULL,
  [owner_key] nvarchar(max) NOT NULL,
  [kind] nvarchar(max) NOT NULL,
  [mime_type] nvarchar(max) NOT NULL,
  [object_key] nvarchar(max) NOT NULL,
  [byte_size] bigint NOT NULL,
  [sha256_hex] nvarchar(max),
  [status] nvarchar(max) NOT NULL,
  [created_at] datetimeoffset(6) NOT NULL,
  [updated_at] datetimeoffset(6) NOT NULL
);

CREATE TABLE [stage_membership_offers] (
  [code] nvarchar(max) NOT NULL,
  [title] nvarchar(max) NOT NULL,
  [months] int NOT NULL,
  [letters] int NOT NULL,
  [extras] int NOT NULL,
  [ngn] bigint NOT NULL,
  [usd] bigint
);

CREATE TABLE [stage_membership_uses] (
  [purchase_id] uniqueidentifier NOT NULL,
  [period_start] datetimeoffset(6) NOT NULL,
  [letter_id] uniqueidentifier NOT NULL,
  [addon_id] uniqueidentifier,
  [used_at] datetimeoffset(6) NOT NULL
);

CREATE TABLE [stage_monthly_budgets] (
  [currency] nvarchar(max) NOT NULL,
  [period] date NOT NULL,
  [amount_minor] bigint NOT NULL
);

CREATE TABLE [stage_organisation_members] (
  [org_id] uniqueidentifier NOT NULL,
  [user_id] uniqueidentifier NOT NULL,
  [role] nvarchar(max) NOT NULL,
  [added_at] datetimeoffset(6) NOT NULL
);

CREATE TABLE [stage_organisation_suppressions] (
  [org_id] uniqueidentifier NOT NULL,
  [email_hash] nvarchar(max) NOT NULL,
  [reason] nvarchar(max) NOT NULL,
  [created_at] datetimeoffset(6) NOT NULL
);

CREATE TABLE [stage_organisations] (
  [id] uniqueidentifier NOT NULL,
  [name] nvarchar(max) NOT NULL,
  [slug] nvarchar(max) NOT NULL,
  [brand_color] nvarchar(max) NOT NULL,
  [logo_url] nvarchar(max),
  [retention_days] int NOT NULL,
  [status] nvarchar(max) NOT NULL,
  [created_by] uniqueidentifier NOT NULL,
  [created_at] datetimeoffset(6) NOT NULL,
  [updated_at] datetimeoffset(6) NOT NULL
);

CREATE TABLE [stage_payment_events] (
  [fingerprint] nvarchar(max) NOT NULL,
  [event_name] nvarchar(max) NOT NULL,
  [reference] nvarchar(max),
  [created_at] datetimeoffset(6) NOT NULL,
  [processed_at] datetimeoffset(6)
);

CREATE TABLE [stage_payout_accounts] (
  [member] uniqueidentifier NOT NULL,
  [bank] nvarchar(max) NOT NULL,
  [holder] nvarchar(max) NOT NULL,
  [last4] nvarchar(max) NOT NULL,
  [recipient] nvarchar(max) NOT NULL,
  [mode] nvarchar(max) NOT NULL,
  [changed_at] datetimeoffset(6) NOT NULL
);

CREATE TABLE [stage_payout_transfers] (
  [payout] uniqueidentifier NOT NULL,
  [recipient] nvarchar(max) NOT NULL,
  [mode] nvarchar(max) NOT NULL,
  [bank] nvarchar(max) NOT NULL,
  [last4] nvarchar(max) NOT NULL,
  [ref] nvarchar(max) NOT NULL,
  [state] nvarchar(max) NOT NULL,
  [transfer_code] nvarchar(max),
  [fee_minor] bigint,
  [updated_at] datetimeoffset(6) NOT NULL
);

CREATE TABLE [stage_point_awards] (
  [id] uniqueidentifier NOT NULL,
  [owner_key] nvarchar(max) NOT NULL,
  [points] int NOT NULL,
  [created_at] datetimeoffset(6) NOT NULL,
  [expires_at] datetimeoffset(6) NOT NULL
);

CREATE TABLE [stage_point_uses] (
  [letter_id] uniqueidentifier NOT NULL,
  [kind] nvarchar(max) NOT NULL,
  [purchase_id] uniqueidentifier,
  [award_id] uniqueidentifier,
  [used_at] datetimeoffset(6) NOT NULL,
  [previous_expiry] datetimeoffset(6)
);

CREATE TABLE [stage_price_books] (
  [id] uniqueidentifier NOT NULL,
  [market] nvarchar(max) NOT NULL,
  [currency] nvarchar(max) NOT NULL,
  [active] bit NOT NULL
);

CREATE TABLE [stage_price_versions] (
  [id] uniqueidentifier NOT NULL,
  [price_book_id] uniqueidentifier NOT NULL,
  [product_code] nvarchar(max) NOT NULL,
  [amount_minor] bigint NOT NULL,
  [duration_days] int,
  [enabled] bit NOT NULL,
  [effective_from] datetimeoffset(6) NOT NULL,
  [created_at] datetimeoffset(6) NOT NULL
);

CREATE TABLE [stage_products] (
  [code] nvarchar(max) NOT NULL,
  [template_key] nvarchar(max) NOT NULL,
  [amount_minor] bigint NOT NULL,
  [currency] nvarchar(max) NOT NULL,
  [active] bit NOT NULL,
  [credits] int NOT NULL
);

CREATE TABLE [stage_profiles] (
  [id] uniqueidentifier NOT NULL,
  [display_name] nvarchar(max),
  [created_at] datetimeoffset(6) NOT NULL
);

CREATE TABLE [stage_purchases] (
  [id] uniqueidentifier NOT NULL,
  [owner_key] nvarchar(max) NOT NULL,
  [letter_id] uniqueidentifier,
  [product_code] nvarchar(max) NOT NULL,
  [template_key] nvarchar(max) NOT NULL,
  [amount_minor] bigint NOT NULL,
  [currency] nvarchar(max) NOT NULL,
  [status] nvarchar(max) NOT NULL,
  [paystack_reference] nvarchar(max) NOT NULL,
  [idempotency_key] uniqueidentifier NOT NULL,
  [checkout_url] nvarchar(max),
  [transaction_id] nvarchar(max),
  [paid_at] datetimeoffset(6),
  [created_at] datetimeoffset(6) NOT NULL,
  [updated_at] datetimeoffset(6) NOT NULL,
  [price_version_id] uniqueidentifier,
  [purchase_market] nvarchar(max),
  [duration_days] int,
  [entitlement_snapshot] nvarchar(max),
  [credits] int NOT NULL,
  [funding_source] nvarchar(max) NOT NULL
);

CREATE TABLE [stage_rate_limits] (
  [bucket] nvarchar(max) NOT NULL,
  [count] int NOT NULL,
  [expires_at] datetimeoffset(6) NOT NULL
);

CREATE TABLE [stage_reactions] (
  [id] uniqueidentifier NOT NULL,
  [letter_id] uniqueidentifier NOT NULL,
  [actor_hash] nvarchar(max) NOT NULL,
  [reaction] nvarchar(max) NOT NULL,
  [created_at] datetimeoffset(6) NOT NULL,
  [updated_at] datetimeoffset(6) NOT NULL
);

CREATE TABLE [stage_referral_attributions] (
  [referred_user_id] uniqueidentifier NOT NULL,
  [referrer_user_id] uniqueidentifier NOT NULL,
  [code] nvarchar(max) NOT NULL,
  [source_channel] nvarchar(max) NOT NULL,
  [attributed_at] datetimeoffset(6) NOT NULL,
  [expires_at] datetimeoffset(6) NOT NULL,
  [first_purchase_id] uniqueidentifier,
  [commission_start] datetimeoffset(6),
  [months_used] int NOT NULL
);

CREATE TABLE [stage_referral_milestones] (
  [ambassador_user_id] uniqueidentifier NOT NULL,
  [threshold] int NOT NULL,
  [milestone_key] nvarchar(max) NOT NULL,
  [promo_points] int NOT NULL,
  [award_id] uniqueidentifier,
  [unlocked_at] datetimeoffset(6) NOT NULL
);

CREATE TABLE [stage_referral_payouts] (
  [id] uniqueidentifier NOT NULL,
  [ambassador_user_id] uniqueidentifier NOT NULL,
  [amount_minor] bigint NOT NULL,
  [currency] nvarchar(max) NOT NULL,
  [status] nvarchar(max) NOT NULL,
  [reference] nvarchar(max),
  [requested_at] datetimeoffset(6) NOT NULL,
  [processed_at] datetimeoffset(6),
  [processed_by] uniqueidentifier
);

CREATE TABLE [stage_referral_settings] (
  [id] int NOT NULL,
  [direct_bps] int NOT NULL,
  [override_bps] int NOT NULL,
  [max_recruited] int NOT NULL,
  [attribution_days] int NOT NULL,
  [hold_days] int NOT NULL,
  [min_payout_minor] bigint NOT NULL,
  [updated_at] datetimeoffset(6) NOT NULL
);

CREATE TABLE [stage_response_blocks] (
  [creator] uniqueidentifier NOT NULL,
  [author] uniqueidentifier NOT NULL
);

CREATE TABLE [stage_response_deliveries] (
  [id] uniqueidentifier NOT NULL,
  [response_id] uniqueidentifier NOT NULL,
  [member] uniqueidentifier NOT NULL,
  [device] uniqueidentifier,
  [due_at] datetimeoffset(6) NOT NULL,
  [attempts] int NOT NULL,
  [lease] uniqueidentifier,
  [state] nvarchar(max) NOT NULL
);

CREATE TABLE [stage_response_devices] (
  [id] uniqueidentifier NOT NULL,
  [member] uniqueidentifier NOT NULL,
  [endpoint] nvarchar(max) NOT NULL,
  [subscription] nvarchar(max) NOT NULL,
  [created_at] datetimeoffset(6) NOT NULL
);

CREATE TABLE [stage_response_preferences] (
  [creator] uniqueidentifier NOT NULL,
  [enabled] bit NOT NULL,
  [email] bit NOT NULL
);

CREATE TABLE [stage_reveal_catalogue] (
  [key] nvarchar(max) NOT NULL,
  [number] int NOT NULL,
  [name] nvarchar(max) NOT NULL,
  [direction] nvarchar(max) NOT NULL,
  [tier] nvarchar(max) NOT NULL,
  [credit_cost] int NOT NULL,
  [is_flagship] bit NOT NULL,
  [tagline] nvarchar(max) NOT NULL,
  [interaction_label] nvarchar(max) NOT NULL,
  [active] bit NOT NULL
);

CREATE TABLE [stage_reveal_unlocks] (
  [letter_id] uniqueidentifier NOT NULL,
  [reveal_key] nvarchar(max) NOT NULL,
  [owner_key] nvarchar(max) NOT NULL,
  [credits_spent] int NOT NULL,
  [purchase_id] uniqueidentifier,
  [award_id] uniqueidentifier,
  [unlocked_at] datetimeoffset(6) NOT NULL
);

CREATE TABLE [stage_reward_rules] (
  [event_code] nvarchar(max) NOT NULL,
  [points] int NOT NULL,
  [daily_limit] int NOT NULL
);

CREATE TABLE [stage_risk_events] (
  [id] uniqueidentifier NOT NULL,
  [rule_code] nvarchar(max) NOT NULL,
  [severity] nvarchar(max) NOT NULL,
  [decision] nvarchar(max) NOT NULL,
  [event_type] nvarchar(max) NOT NULL,
  [actor_key] nvarchar(max) NOT NULL,
  [device_hash] nvarchar(max),
  [ip_hash] nvarchar(max),
  [status] nvarchar(max) NOT NULL,
  [details] nvarchar(max) NOT NULL,
  [created_at] datetimeoffset(6) NOT NULL,
  [reviewed_at] datetimeoffset(6),
  [reviewed_by] uniqueidentifier
);

CREATE TABLE [stage_risk_referral_links] (
  [referred_actor] nvarchar(max) NOT NULL,
  [referrer_actor] nvarchar(max) NOT NULL,
  [device_hash] nvarchar(max),
  [ip_hash] nvarchar(max),
  [email_hash] nvarchar(max),
  [created_at] datetimeoffset(6) NOT NULL
);

CREATE TABLE [stage_risk_signals] (
  [id] uniqueidentifier NOT NULL,
  [event_type] nvarchar(max) NOT NULL,
  [actor_key] nvarchar(max) NOT NULL,
  [device_hash] nvarchar(max),
  [ip_hash] nvarchar(max),
  [subnet_hash] nvarchar(max),
  [ua_hash] nvarchar(max),
  [email_hash] nvarchar(max),
  [target_key] nvarchar(max),
  [created_at] datetimeoffset(6) NOT NULL
);

CREATE TABLE [stage_signup_trial_usage] (
  [user_id] uniqueidentifier NOT NULL,
  [spent] int NOT NULL
);

CREATE TABLE [stage_support_requests] (
  [id] uniqueidentifier NOT NULL,
  [receipt_hash] nvarchar(max) NOT NULL,
  [category] nvarchar(max) NOT NULL,
  [email] nvarchar(max),
  [message] nvarchar(max) NOT NULL,
  [status] nvarchar(max) NOT NULL,
  [reply] nvarchar(max) NOT NULL,
  [revision] int NOT NULL,
  [created_at] datetimeoffset(6) NOT NULL,
  [updated_at] datetimeoffset(6) NOT NULL
);

CREATE TABLE [stage_user_badges] (
  [user_id] uniqueidentifier NOT NULL,
  [badge_code] nvarchar(max) NOT NULL,
  [unlocked_at] datetimeoffset(6) NOT NULL
);

CREATE TABLE [stage_user_gamification_settings] (
  [user_id] uniqueidentifier NOT NULL,
  [timezone] nvarchar(max) NOT NULL,
  [last_tz_change_at] datetimeoffset(6),
  [updated_at] datetimeoffset(6) NOT NULL
);

CREATE TABLE [stage_user_streaks] (
  [user_id] uniqueidentifier NOT NULL,
  [track] nvarchar(max) NOT NULL,
  [current_streak] int NOT NULL,
  [longest_streak] int NOT NULL,
  [last_active_date] date,
  [grace_used_on] date,
  [updated_at] datetimeoffset(6) NOT NULL
);

CREATE TABLE [stage_user_track_progress] (
  [user_id] uniqueidentifier NOT NULL,
  [track] nvarchar(max) NOT NULL,
  [total_xp] bigint NOT NULL,
  [level] int NOT NULL,
  [updated_at] datetimeoffset(6) NOT NULL
);

CREATE TABLE [stage_xp_events] (
  [id] uniqueidentifier NOT NULL,
  [idempotency_key] nvarchar(max) NOT NULL,
  [user_id] uniqueidentifier NOT NULL,
  [track] nvarchar(max) NOT NULL,
  [event_code] nvarchar(max) NOT NULL,
  [xp_delta] int NOT NULL,
  [reversal_of] uniqueidentifier,
  [local_date] date NOT NULL,
  [metadata] nvarchar(max) NOT NULL,
  [created_at] datetimeoffset(6) NOT NULL
);
