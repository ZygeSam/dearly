-- Admin Management Systems & Leaderboards (Gamification, Referrals, Commerce/Buyers, Add-ons, Appreciation).
-- Read-only aggregate + leaderboard RPC strictly gated to super_admin.
-- Never exposes private letter body text, bearer links, tokens, or private response bodies.

create function public.app_admin_systems_v22(p_admin uuid, p_payload jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare
  v_system text := coalesce(p_payload->>'system', 'overview');
  v_limit int := greatest(1, least(50, coalesce((p_payload->>'limit')::int, 10)));
  v_days int := coalesce((p_payload->>'days')::int, 0);
  v_since timestamptz;
  v_metrics jsonb;
  v_boards jsonb;
  v_items jsonb;
begin
  if p_admin is null or not exists(
    select 1 from public.admin_roles where user_id = p_admin and role = 'super_admin'
  ) then
    return '{"error":"admin_required"}';
  end if;
  if v_days not in (0, 7, 30, 90) then
    return '{"error":"invalid_input"}';
  end if;
  v_since := case when v_days = 0 then '-infinity'::timestamptz else now() - make_interval(days => v_days) end;

  if v_system = 'gamification' then
    select jsonb_build_object(
      'participants', (select count(distinct user_id) from public.user_track_progress where total_xp > 0),
      'totalXp', (select coalesce(sum(xp_delta), 0) from public.xp_events where created_at >= v_since),
      'xpByTrack', coalesce((
        select jsonb_agg(row_to_json(t)) from (
          select track, coalesce(sum(xp_delta), 0) as xp, count(*) filter (where xp_delta > 0) as events
          from public.xp_events where created_at >= v_since group by track order by xp desc
        ) t
      ), '[]'::jsonb),
      'badgesUnlocked', (select count(*) from public.user_badges where unlocked_at >= v_since),
      'challengeClaims', (select count(*) from public.challenge_claims where claimed_at >= v_since),
      'reversals', (select count(*) from public.xp_events where event_code = 'admin_reversal' and created_at >= v_since),
      'activeStreaks', (select count(*) from public.user_streaks where current_streak > 0),
      'longestStreak', (select coalesce(max(longest_streak), 0) from public.user_streaks)
    ) into v_metrics;

    select jsonb_build_object(
      'topAppreciators', coalesce((
        select jsonb_agg(row_to_json(t)) from (
          select p.user_id, u.email, p.level, p.total_xp as xp,
                 coalesce((select s.current_streak from public.user_streaks s where s.user_id = p.user_id and s.track = 'appreciation'), 0) as streak
          from public.user_track_progress p
          join auth.users u on u.id = p.user_id
          where p.track = 'appreciation'
          order by p.total_xp desc, p.level desc
          limit v_limit
        ) t
      ), '[]'::jsonb),
      'topKindness', coalesce((
        select jsonb_agg(row_to_json(t)) from (
          select p.user_id, u.email, p.level, p.total_xp as xp,
                 coalesce((select s.current_streak from public.user_streaks s where s.user_id = p.user_id and s.track = 'kindness'), 0) as streak
          from public.user_track_progress p
          join auth.users u on u.id = p.user_id
          where p.track = 'kindness'
          order by p.total_xp desc, p.level desc
          limit v_limit
        ) t
      ), '[]'::jsonb),
      'topCommunity', coalesce((
        select jsonb_agg(row_to_json(t)) from (
          select p.user_id, u.email, p.level, p.total_xp as xp
          from public.user_track_progress p
          join auth.users u on u.id = p.user_id
          where p.track = 'community'
          order by p.total_xp desc, p.level desc
          limit v_limit
        ) t
      ), '[]'::jsonb),
      'longestStreaks', coalesce((
        select jsonb_agg(row_to_json(t)) from (
          select s.user_id, u.email, s.track, s.current_streak as current, s.longest_streak as longest
          from public.user_streaks s
          join auth.users u on u.id = s.user_id
          order by s.longest_streak desc, s.current_streak desc
          limit v_limit
        ) t
      ), '[]'::jsonb)
    ) into v_boards;

    select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_items from (
      select e.id, u.email, e.track, e.event_code as event, e.xp_delta as delta, e.local_date as date, e.created_at as time
      from public.xp_events e
      join auth.users u on u.id = e.user_id
      where e.created_at >= v_since
      order by e.created_at desc
      limit 30
    ) t;

    return jsonb_build_object('system', v_system, 'metrics', v_metrics, 'leaderboards', v_boards, 'recent', v_items);
  end if;

  if v_system = 'referrals' then
    select jsonb_build_object(
      'ambassadors', (select count(*) from public.ambassadors),
      'activeAmbassadors', (select count(*) from public.ambassadors where status = 'active'),
      'pausedAmbassadors', (select count(*) from public.ambassadors where status = 'paused'),
      'suspendedAmbassadors', (select count(*) from public.ambassadors where status = 'suspended'),
      'referredUsers', (select count(*) from public.referral_attributions where attributed_at >= v_since),
      'eligibleBuyers', (
        select count(distinct referred_user_id) from public.commission_ledger
        where level = 1 and entry_type = 'accrual' and status in ('pending','approved','available','paid')
          and created_at >= v_since
      ),
      'milestonesUnlocked', (select count(*) from public.referral_milestones where unlocked_at >= v_since),
      'pendingPayouts', (select count(*) from public.referral_payouts where status = 'requested'),
      'byCurrency', coalesce((
        select jsonb_agg(row_to_json(t)) from (
          select currency,
                 coalesce(sum(base_amount_minor) filter (where level = 1 and entry_type = 'accrual' and status in ('pending','approved','available','paid')), 0) as referred_sales_minor,
                 coalesce(sum(commission_minor) filter (where entry_type = 'accrual' and status = 'pending'), 0) as pending_commission_minor,
                 coalesce(sum(commission_minor) filter (where entry_type = 'accrual' and status in ('approved','available')), 0) as available_commission_minor,
                 coalesce(sum(abs(commission_minor)) filter (where entry_type = 'reversal'), 0) as reversed_commission_minor,
                 coalesce((select sum(rp.amount_minor) from public.referral_payouts rp where rp.currency = cl.currency and rp.status = 'paid'), 0) as paid_payout_minor
          from public.commission_ledger cl
          where cl.created_at >= v_since
          group by currency order by currency
        ) t
      ), '[]'::jsonb)
    ) into v_metrics;

    select jsonb_build_object(
      'highestReferrals', coalesce((
        select jsonb_agg(row_to_json(t)) from (
          select a.user_id, u.email, a.code, a.status,
                 (select count(*) from public.referral_attributions ra where ra.referrer_user_id = a.user_id and ra.attributed_at >= v_since) as referrals,
                 (select count(distinct cl.referred_user_id) from public.commission_ledger cl
                   where cl.ambassador_user_id = a.user_id and cl.level = 1 and cl.entry_type = 'accrual'
                     and cl.status in ('pending','approved','available','paid') and cl.created_at >= v_since) as buyers
          from public.ambassadors a
          join auth.users u on u.id = a.user_id
          order by referrals desc, buyers desc
          limit v_limit
        ) t
      ), '[]'::jsonb),
      'highestReferralSales', coalesce((
        select jsonb_agg(row_to_json(t)) from (
          select a.user_id, u.email, a.code, cl.currency,
                 sum(cl.base_amount_minor) as referred_sales_minor,
                 sum(cl.commission_minor) as commission_minor,
                 count(distinct cl.referred_user_id) as buyers
          from public.commission_ledger cl
          join public.ambassadors a on a.user_id = cl.ambassador_user_id
          join auth.users u on u.id = a.user_id
          where cl.level = 1 and cl.entry_type = 'accrual'
            and cl.status in ('pending','approved','available','paid')
            and cl.created_at >= v_since
          group by a.user_id, u.email, a.code, cl.currency
          order by referred_sales_minor desc
          limit v_limit
        ) t
      ), '[]'::jsonb),
      'highestRecruiters', coalesce((
        select jsonb_agg(row_to_json(t)) from (
          select r.user_id, u.email, r.code, count(sub.user_id) as recruited
          from public.ambassadors r
          join auth.users u on u.id = r.user_id
          left join public.ambassadors sub on sub.recruited_by = r.user_id
          group by r.user_id, u.email, r.code
          having count(sub.user_id) > 0
          order by recruited desc
          limit v_limit
        ) t
      ), '[]'::jsonb)
    ) into v_boards;

    return jsonb_build_object('system', v_system, 'metrics', v_metrics, 'leaderboards', v_boards);
  end if;

  if v_system = 'commerce' then
    select jsonb_build_object(
      'paidOrders', (select count(*) from public.purchases where status = 'paid' and paid_at >= v_since),
      'uniqueBuyers', (select count(distinct owner_key) from public.purchases where status = 'paid' and paid_at >= v_since),
      'refundedOrders', (select count(*) from public.purchases where status in ('refunded','reversed','disputed') and updated_at >= v_since),
      'publishedLetters', (select count(*) from public.letters where published_at >= v_since),
      'privateResponses', (select count(*) from public.letter_responses where created_at >= v_since),
      'revenueByCurrency', coalesce((
        select jsonb_agg(row_to_json(t)) from (
          select currency, count(*) as orders, sum(amount_minor) as gross_minor, coalesce(sum(credits), 0) as points_sold
          from public.purchases
          where status = 'paid' and paid_at >= v_since
          group by currency order by gross_minor desc
        ) t
      ), '[]'::jsonb)
    ) into v_metrics;

    select jsonb_build_object(
      'topBuyersBySpend', coalesce((
        select jsonb_agg(row_to_json(t)) from (
          select coalesce(u.email, 'Guest ' || left(md5(p.owner_key), 10)) as member,
                 p.currency,
                 count(*) as orders,
                 sum(p.amount_minor) as total_minor,
                 coalesce(sum(p.credits), 0) as points_bought
          from public.purchases p
          left join auth.users u on u.id = public.app_owner_user_v4(p.owner_key)
          where p.status = 'paid' and p.paid_at >= v_since
          group by member, p.currency
          order by total_minor desc
          limit v_limit
        ) t
      ), '[]'::jsonb),
      'topCreators', coalesce((
        select jsonb_agg(row_to_json(t)) from (
          select coalesce(u.email, 'Guest ' || left(md5(l.creator_guest_id), 10)) as member,
                 count(*) filter (where l.published_at is not null) as published,
                 count(*) as total_letters,
                 (select count(*) from public.reactions rx join public.letters lx on lx.id = rx.letter_id
                   where (l.creator_user_id is not null and lx.creator_user_id = l.creator_user_id)
                      or (l.creator_user_id is null and lx.creator_guest_id = l.creator_guest_id)) as reactions_received
          from public.letters l
          left join auth.users u on u.id = l.creator_user_id
          where l.created_at >= v_since
          group by member, l.creator_user_id, l.creator_guest_id
          order by published desc, reactions_received desc
          limit v_limit
        ) t
      ), '[]'::jsonb),
      'topResponders', coalesce((
        select jsonb_agg(row_to_json(t)) from (
          select u.email as member, count(*) as responses_sent
          from public.letter_responses r
          join auth.users u on u.id = r.author
          where r.created_at >= v_since
          group by u.email
          order by responses_sent desc
          limit v_limit
        ) t
      ), '[]'::jsonb)
    ) into v_boards;

    return jsonb_build_object('system', v_system, 'metrics', v_metrics, 'leaderboards', v_boards);
  end if;

  if v_system = 'addons' then
    select jsonb_build_object(
      'catalogueActive', (select count(*) from public.addon_catalogue where active),
      'attachedActive', (select count(*) from public.letter_addons where status = 'active' and created_at >= v_since),
      'revoked', (select count(*) from public.letter_addons where status = 'revoked' and updated_at >= v_since),
      'pointsSpent', (select coalesce(sum(credits_spent), 0) from public.letter_addons where created_at >= v_since)
    ) into v_metrics;

    select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_items from (
      select c.code, c.name, c.category, c.credit_cost as credit_cost,
             c.illustrative_usd_cents as usd_cents, c.active,
             c.requires_media_storage as requires_media,
             count(la.id) filter (where la.status = 'active' and la.created_at >= v_since) as active_uses,
             coalesce(sum(la.credits_spent) filter (where la.created_at >= v_since), 0) as points_spent
      from public.addon_catalogue c
      left join public.letter_addons la on la.addon_code = c.code
      group by c.code, c.name, c.category, c.credit_cost, c.illustrative_usd_cents, c.active, c.requires_media_storage, c.sort_order
      order by active_uses desc, c.sort_order
    ) t;

    return jsonb_build_object('system', v_system, 'metrics', v_metrics, 'catalogue', v_items);
  end if;

  return '{"error":"invalid_action"}';
end $$;

revoke execute on function public.app_admin_systems_v22(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.app_admin_systems_v22(uuid, jsonb) to service_role;
notify pgrst, 'reload schema';
