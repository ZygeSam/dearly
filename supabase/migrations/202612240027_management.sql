-- Audited controls and dated management reports.
create table public.reward_rules(
 event_code text primary key, points integer not null check(points between 0 and 1000),
 daily_limit integer not null check(daily_limit between 1 and 1000)
);
insert into public.reward_rules values
 ('complete_profile',10,1),('create_first_letter',20,1),('publish_letter',15,5),
 ('receive_verified_response',20,10),('submit_thoughtful_response',15,10),
 ('challenge_7d',50,1),('challenge_30d',200,1),('group_appreciation',40,1000),
 ('refer_activated',25,1000),('refer_paying',50,1000);
create table public.monthly_budgets(
 currency text check(currency ~ '^[A-Z]{3}$'), period date check(extract(day from period)=1),
 amount_minor bigint not null check(amount_minor between 0 and 1000000000000), primary key(currency,period)
);
create table public.asset_terms(
 expense_id uuid primary key references public.finance_expenses(id),
 months int not null check(months between 1 and 600)
);
alter table public.reward_rules enable row level security;
alter table public.monthly_budgets enable row level security;
alter table public.asset_terms enable row level security;
revoke all on public.reward_rules,public.monthly_budgets,public.asset_terms from public,anon,authenticated;
grant select on public.reward_rules,public.monthly_budgets,public.asset_terms to service_role;
create function public.app_management_v27(p_admin uuid,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare
 op text:=coalesce(p_payload->>'op','report'); c text:=p_payload->>'currency';
 first_day date:=(p_payload->>'from')::date;last_day date:=(p_payload->>'to')::date;
 root boolean;finance boolean;analyst boolean; target uuid; report jsonb; prior jsonb;
begin
 perform set_config('TimeZone','UTC',true);
 select coalesce(bool_or(role='super_admin'),false),coalesce(bool_or(role in ('super_admin','finance')),false),
 coalesce(bool_or(role in ('super_admin','analyst')),false) into root,finance,analyst from public.admin_roles where user_id=p_admin;
 if not (case when op='insights' then analyst when op in ('budget','asset','report','reconcile') then finance else root end) then return '{"error":"admin_required"}';end if;
 if first_day is null or last_day is null or last_day<first_day or last_day-first_day>366 or c is null or c !~ '^[A-Z]{3}$' then return '{"error":"invalid_input"}';end if;
 if op='rule' then
   select to_jsonb(r) into prior from public.reward_rules r where event_code=p_payload->>'event' for update;
   if prior is null then return '{"error":"invalid_input"}';end if;
   update public.reward_rules set points=(p_payload->>'points')::int,daily_limit=(p_payload->>'limit')::int where event_code=p_payload->>'event';
   if p_payload->>'event' in ('challenge_7d','challenge_30d') then
     update public.challenges set xp_reward=(p_payload->>'points')::int where (goal_days>=30)=(p_payload->>'event'='challenge_30d');
   end if;
 elsif op='challenge' then
   select to_jsonb(ch) into prior from public.challenges ch where code=p_payload->>'code' for update;
   if prior is null then return '{"error":"invalid_input"}';end if;
   update public.challenges set promo_points_reward=(p_payload->>'points')::int,active=(p_payload->>'active')::boolean where code=p_payload->>'code';
 elsif op='commission' then
   select to_jsonb(r) into prior from public.referral_settings r where id=1 for update;
   update public.referral_settings set direct_bps=(p_payload->>'bps')::int,hold_days=(p_payload->>'hold')::int,
   attribution_days=(p_payload->>'days')::int,updated_at=now() where id=1;
 elsif op='asset' then
   target:=(p_payload->>'expense')::uuid;
   if not exists(select from public.finance_expenses where id=target and kind='capex' and currency=c) then return '{"error":"invalid_input"}';end if;
   select to_jsonb(a) into prior from public.asset_terms a where expense_id=target;
   insert into public.asset_terms values(target,(p_payload->>'months')::int)
    on conflict(expense_id) do update set months=excluded.months;
 elsif op='budget' then
   select to_jsonb(b) into prior from public.monthly_budgets b where currency=c and period=date_trunc('month',first_day)::date;
   insert into public.monthly_budgets values(c,date_trunc('month',first_day)::date,(p_payload->>'amount')::bigint)
    on conflict(currency,period) do update set amount_minor=excluded.amount_minor;
 elsif op='insights' then
   return jsonb_build_object('events',coalesce((select jsonb_agg(t) from (select event_name,count(*) as events from public.analytics_events where created_at>=first_day and created_at<last_day+1 group by event_name order by events desc)t),'[]'),
   'customers',coalesce((select jsonb_agg(t) from (select left(md5(owner_key),12) as member,count(*) orders,sum(amount_minor) sales_minor,
    max(paid_at)::date last_purchase,sum(credits) credits from public.purchases where funding_source='external' and status='paid' and currency=c
    and paid_at>=first_day and paid_at<last_day+1 group by owner_key order by orders desc,sales_minor desc limit 50)t),'[]'));
 elsif op='reconcile' then
   return jsonb_build_object('orders',coalesce((select jsonb_agg(t) from (select paystack_reference as reference,amount_minor,currency,status,transaction_id,credits,id
   from public.purchases where funding_source='external' and currency=c and paystack_reference like 'dearly-%' and paystack_reference not like 'dearly-flutterwave-%' and created_at>=first_day and created_at<last_day+1 order by created_at desc,id limit 1001)t),'[]'));
 elsif op not in ('controls','report') then return '{"error":"invalid_action"}';
 end if;
 if op in ('rule','commission','asset','budget','challenge') then
   insert into public.admin_audit_logs(admin_user_id,action,target_type,target_id,metadata)
   values(p_admin,'change_'||op,op,coalesce(target,p_admin),jsonb_build_object('before',prior,'after',p_payload));
 end if;
 if op in ('rule','commission','controls','challenge') then
 return jsonb_build_object('rules',(select jsonb_agg(r order by event_code) from public.reward_rules r),
 'challenges',(select jsonb_agg(ch order by code) from public.challenges ch), 'rates',(select to_jsonb(r) from public.referral_settings r where id=1),
 'audit',coalesce((select jsonb_agg(t) from (select created_at,admin_user_id as actor,action,target_type,target_id as target from public.admin_audit_logs where created_at>=first_day and created_at<last_day+1 order by created_at desc limit 100)t),'[]'));
 end if;
 with expenses as (
 select coalesce(sum(amount_minor) filter(where kind='opex'),0) opex,coalesce(sum(amount_minor) filter(where kind='cost'),0) direct,coalesce(sum(amount_minor) filter(where kind='capex'),0) capex from public.finance_expenses where currency=c and incurred between first_day and last_day
 ), orders as (
 select count(*) as paid_orders,coalesce(sum(amount_minor),0) sales,coalesce(sum(amount_minor) filter(where credits=0),0) direct_sales
 from public.purchases where currency=c and funding_source='external' and status='paid' and paid_at>=first_day and paid_at<last_day+1
 ), uses as (
 select purchase_id,used_at,1 units from public.credit_spend union all select purchase_id,used_at,1 from public.point_uses
 union all select purchase_id,used_at,1 from public.addon_uses union all select purchase_id,unlocked_at,credits_spent from public.reveal_unlocks
 ), packs as (
 select p.id,p.amount_minor,p.credits,coalesce(sum(u.units),0) as used,coalesce(sum(u.units) filter(where u.used_at<first_day),0) as prev
 from public.purchases p join uses u on u.purchase_id=p.id where p.currency=c and p.credits>0 and p.status='paid' and u.used_at<last_day+1 group by p.id
 ), rev as (
 select coalesce(sum(floor(amount_minor::numeric*least(used,credits)/credits)-floor(amount_minor::numeric*least(prev,credits)/credits)),0) redeemed from packs
 ), plan as (
 select coalesce(sum(b.amount_minor::numeric*(least(last_day+1,(period+interval '1 month')::date)-greatest(period,first_day))/((period+interval '1 month')::date-period)),0) planned from public.monthly_budgets b where currency=c and period<=last_day and (period+interval '1 month')::date>first_day
 ), assets as (
 select e.id as expense,e.description,e.incurred,e.amount_minor,a.months,
 (extract(year from age(date_trunc('month',last_day),date_trunc('month',e.incurred)))*12+extract(month from age(date_trunc('month',last_day),date_trunc('month',e.incurred)))+1) elapsed,
 (extract(year from age(date_trunc('month',first_day),date_trunc('month',e.incurred)))*12+extract(month from age(date_trunc('month',first_day),date_trunc('month',e.incurred)))) previous
 from public.finance_expenses e left join public.asset_terms a on a.expense_id=e.id where kind='capex' and currency=c and incurred<=last_day
 ), schedule as (
 select expense,description,incurred,months,amount_minor,
 case when months is not null then amount_minor-floor(amount_minor*least(elapsed,months)/months) end book_minor,
 case when months is not null then floor(amount_minor*least(elapsed,months)/months)-floor(amount_minor*greatest(0,least(previous,months))/months) end charge_minor from assets
 ), totals as (
 select *,direct_sales+redeemed revenue,
 (select coalesce(sum(charge_minor),0) from schedule) depreciation,
 (select coalesce(sum(commission_minor),0) from public.commission_ledger where currency=c and entry_type='accrual' and status in ('pending','approved','available','paid') and created_at>=first_day and created_at<last_day+1) commissions,
 (select coalesce(sum(amount_minor),0) from public.referral_payouts where currency=c and status='paid' and processed_at>=first_day and processed_at<last_day+1) payouts
 from expenses cross join orders cross join rev cross join plan
 )
 select jsonb_build_object('metrics',jsonb_build_object('orders',paid_orders,'sales_minor',sales,'revenue_minor',revenue,'opex_minor',opex,'direct_minor',direct,'capex_minor',capex,'depreciation_minor',depreciation,'commissions_minor',commissions,'payouts_minor',payouts,'operatingProfit_minor',revenue-direct-opex-depreciation-commissions,'cashMovementEstimate_minor',sales-opex-direct-capex-payouts,'opexBudget_minor',round(planned),'budgetRemaining_minor',round(planned)-opex,'salesForecast30Days_minor',round(sales*30.0/(last_day-first_day+1))),
 'assets',coalesce((select jsonb_agg(t order by incurred desc) from schedule t),'[]')) into report from totals;
 return report;
end $$;
revoke execute on function public.app_management_v27(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.app_management_v27(uuid,jsonb) to service_role;

create or replace function public.app_gamification_v21(p_action text, p_payload jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare
  v_uid uuid;
  v_admin uuid;
  v_track text;
  v_event text;
  v_idem text;
  v_xp int;
  v_tz text := 'UTC';
  v_today date;
  v_daily_count int := 0; v_limit int;
  v_total bigint := 0;
  v_level int := 1;
  v_event_id uuid;
  v_orig public.xp_events%rowtype;
  v_streak public.user_streaks%rowtype;
  v_new_streak int;
  v_grace date;
  v_ch public.challenges%rowtype;
  v_award_id uuid;
  v_tracks jsonb;
  v_badges jsonb;
  v_challenges jsonb;
  v_streaks jsonb;
  v_recent jsonb;
  v_days_done int := 0;
begin
  if p_action = 'set_timezone' then
    v_uid := (p_payload->>'userId')::uuid;
    v_tz := coalesce(nullif(trim(p_payload->>'timezone'),''), 'UTC');
    if v_uid is null or not public.app_active_account_v4(v_uid) then
      return '{"error":"sign_in_required"}';
    end if;
    if not exists(select 1 from pg_timezone_names where name = v_tz) then
      return '{"error":"invalid_input"}';
    end if;
    -- Limit timezone changes to once every 24h so users cannot manufacture extra streak days.
    if exists(
      select 1 from public.user_gamification_settings
      where user_id = v_uid and last_tz_change_at > now() - interval '24 hours'
    ) then
      return '{"error":"rate_limited"}';
    end if;
    insert into public.user_gamification_settings(user_id, timezone, last_tz_change_at, updated_at)
    values (v_uid, v_tz, now(), now())
    on conflict (user_id) do update set
      timezone = excluded.timezone,
      last_tz_change_at = now(),
      updated_at = now();
    return jsonb_build_object('ok', true, 'timezone', v_tz);
  end if;

  if p_action = 'award_xp' then
    v_uid := (p_payload->>'userId')::uuid;
    v_event := coalesce(p_payload->>'eventCode','');
    v_idem := left(trim(coalesce(p_payload->>'idempotencyKey','')), 160);
    if v_uid is null or v_idem = '' or not public.app_active_account_v4(v_uid) then
      return '{"error":"invalid_input"}';
    end if;

    -- Authoritative server-side mapping: track + XP per event code.
    -- Referral events ONLY credit 'community' (never 'kindness' or 'appreciation').
    case v_event
      when 'complete_profile' then v_track := 'appreciation'; v_xp := 10;
      when 'create_first_letter' then v_track := 'appreciation'; v_xp := 20;
      when 'publish_letter' then v_track := 'appreciation'; v_xp := 15;
      when 'receive_verified_response' then v_track := 'appreciation'; v_xp := 20;
      when 'submit_thoughtful_response' then v_track := 'kindness'; v_xp := 15;
      when 'challenge_7d' then v_track := 'appreciation'; v_xp := 50;
      when 'challenge_30d' then v_track := 'appreciation'; v_xp := 200;
      when 'group_appreciation' then v_track := 'appreciation'; v_xp := 40;
      when 'refer_activated' then v_track := 'community'; v_xp := 25;
      when 'refer_paying' then v_track := 'community'; v_xp := 50;
      else return '{"error":"invalid_input"}';
    end case;

    perform pg_advisory_xact_lock(hashtextextended('xp:' || v_uid::text || ':' || v_track, 21));

    select timezone into v_tz from public.user_gamification_settings where user_id = v_uid;
    v_tz := coalesce(v_tz, 'UTC');
    v_today := (now() at time zone v_tz)::date;

    select points,daily_limit into strict v_xp,v_limit from public.reward_rules where event_code=v_event;
    if v_xp=0 then return '{"awarded":false,"reason":"disabled"}';end if;
    -- Anti-gaming caps (PRD §12.3 & §12.5).
    if v_event in ('complete_profile','create_first_letter') then
      if exists(select 1 from public.xp_events where user_id = v_uid and event_code = v_event and xp_delta > 0) then
        return jsonb_build_object('awarded', false, 'reason', 'once_per_account');
      end if;
    else
      select count(*) into v_daily_count from public.xp_events where user_id=v_uid and event_code=v_event and local_date=v_today and xp_delta>0;
      if v_daily_count>=v_limit then return '{"awarded":false,"reason":"daily_cap"}';end if;
    end if;

    insert into public.xp_events(idempotency_key, user_id, track, event_code, xp_delta, local_date, metadata)
    values (v_idem, v_uid, v_track, v_event, v_xp, v_today, coalesce(p_payload->'metadata', '{}'::jsonb))
    on conflict (idempotency_key) do nothing
    returning id into v_event_id;
    if v_event_id is null then
      return jsonb_build_object('awarded', false, 'reason', 'duplicate');
    end if;

    select greatest(0, coalesce(sum(xp_delta), 0)) into v_total
    from public.xp_events where user_id = v_uid and track = v_track;
    v_level := public.level_for_xp(v_total);

    insert into public.user_track_progress(user_id, track, total_xp, level, updated_at)
    values (v_uid, v_track, v_total, v_level, now())
    on conflict (user_id, track) do update set
      total_xp = excluded.total_xp,
      level = excluded.level,
      updated_at = now();

    -- Update streak with 1 grace day per 7 days (never erases lifetime XP or badges).
    if v_track in ('appreciation','kindness') then
      select * into v_streak from public.user_streaks where user_id = v_uid and track = v_track;
      if not found then
        insert into public.user_streaks(user_id, track, current_streak, longest_streak, last_active_date, updated_at)
        values (v_uid, v_track, 1, 1, v_today, now());
        v_new_streak := 1;
      elsif v_streak.last_active_date = v_today then
        v_new_streak := v_streak.current_streak;
      elsif v_streak.last_active_date = v_today - 1 then
        v_new_streak := v_streak.current_streak + 1;
        update public.user_streaks
        set current_streak = v_new_streak,
            longest_streak = greatest(longest_streak, v_new_streak),
            last_active_date = v_today,
            updated_at = now()
        where user_id = v_uid and track = v_track;
      elsif v_streak.last_active_date = v_today - 2
        and (v_streak.grace_used_on is null or v_streak.grace_used_on <= v_today - 7) then
        -- Apply grace protection for a single missed day.
        v_grace := v_today - 1;
        v_new_streak := v_streak.current_streak + 1;
        update public.user_streaks
        set current_streak = v_new_streak,
            longest_streak = greatest(longest_streak, v_new_streak),
            last_active_date = v_today,
            grace_used_on = v_grace,
            updated_at = now()
        where user_id = v_uid and track = v_track;
      else
        v_new_streak := 1;
        update public.user_streaks
        set current_streak = 1,
            last_active_date = v_today,
            updated_at = now()
        where user_id = v_uid and track = v_track;
      end if;

      if v_track = 'appreciation' and v_new_streak >= 7 then
        insert into public.user_badges(user_id, badge_code) values (v_uid, 'storyteller') on conflict do nothing;
      end if;
    end if;

    -- Automatic badge unlocks (idempotent).
    if v_event = 'publish_letter' then
      insert into public.user_badges(user_id, badge_code) values (v_uid, 'first_words') on conflict do nothing;
    elsif v_event = 'submit_thoughtful_response' then
      insert into public.user_badges(user_id, badge_code) values (v_uid, 'thoughtful_one') on conflict do nothing;
    end if;
    if v_track = 'appreciation' and v_level >= 151 then
      insert into public.user_badges(user_id, badge_code) values (v_uid, 'heart_giver') on conflict do nothing;
    end if;
    if v_track = 'appreciation' and v_level >= 451 then
      insert into public.user_badges(user_id, badge_code) values (v_uid, 'memory_maker') on conflict do nothing;
    end if;
    if v_track = 'kindness' and v_level >= 351 then
      insert into public.user_badges(user_id, badge_code) values (v_uid, 'gratitude_champion') on conflict do nothing;
    end if;
    if v_track = 'community' and v_level >= 151 then
      insert into public.user_badges(user_id, badge_code) values (v_uid, 'community_builder') on conflict do nothing;
    end if;

    return jsonb_build_object(
      'awarded', true,
      'eventId', v_event_id,
      'track', v_track,
      'xpDelta', v_xp,
      'totalXp', v_total,
      'level', v_level
    );
  end if;

  if p_action = 'claim_challenge' then
    v_uid := (p_payload->>'userId')::uuid;
    if v_uid is null or not public.app_active_account_v4(v_uid) then
      return '{"error":"sign_in_required"}';
    end if;
    perform pg_advisory_xact_lock(hashtextextended('challenge:'||v_uid::text,27));
    select * into v_ch from public.challenges where code = p_payload->>'code' and active;
    if not found then return '{"error":"not_found"}'; end if;
    if exists(select 1 from public.challenge_claims where user_id = v_uid and challenge_code = v_ch.code) then
      return '{"error":"already_entitled"}';
    end if;
    select count(distinct local_date) into v_days_done
    from public.xp_events
    where user_id = v_uid and track = v_ch.track and xp_delta > 0;
    if v_days_done < v_ch.goal_days then
      return jsonb_build_object('error', 'challenge_incomplete', 'progress', v_days_done, 'goal', v_ch.goal_days);
    end if;
    v_award_id := null;
    if v_ch.promo_points_reward > 0 then
      v_award_id := gen_random_uuid();
      insert into public.point_awards(id, owner_key, points, expires_at)
      values (v_award_id, 'user:' || v_uid, v_ch.promo_points_reward, now() + interval '30 days');
    end if;
    insert into public.challenge_claims(user_id, challenge_code, award_id)
    values (v_uid, v_ch.code, v_award_id);

    -- Credit XP atomically for challenge completion.
    insert into public.xp_events(idempotency_key, user_id, track, event_code, xp_delta, local_date)
    values (
      'challenge:' || v_uid || ':' || v_ch.code,
      v_uid, v_ch.track,
      case when v_ch.goal_days >= 30 then 'challenge_30d' else 'challenge_7d' end,
      v_ch.xp_reward, current_date
    ) on conflict (idempotency_key) do nothing;

    select greatest(0, coalesce(sum(xp_delta), 0)) into v_total
    from public.xp_events where user_id = v_uid and track = v_ch.track;
    insert into public.user_track_progress(user_id, track, total_xp, level, updated_at)
    values (v_uid, v_ch.track, v_total, public.level_for_xp(v_total), now())
    on conflict (user_id, track) do update set total_xp = excluded.total_xp, level = excluded.level, updated_at = now();

    return jsonb_build_object('claimed', true, 'xpReward', v_ch.xp_reward, 'promoPoints', v_ch.promo_points_reward);
  end if;

  if p_action = 'summary' then
    v_uid := (p_payload->>'userId')::uuid;
    if v_uid is null or not public.app_active_account_v4(v_uid) then
      return '{"error":"sign_in_required"}';
    end if;
    select coalesce(timezone, 'UTC') into v_tz from public.user_gamification_settings where user_id = v_uid;
    v_tz := coalesce(v_tz, 'UTC');

    select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_tracks from (
      select
        tr.track,
        coalesce(p.total_xp, 0) as "totalXp",
        coalesce(p.level, 1) as level,
        public.xp_for_level(coalesce(p.level, 1)) as "currentLevelXp",
        public.xp_for_level(least(coalesce(p.level, 1) + 1, 1000)) as "nextLevelXp"
      from (values ('appreciation'), ('kindness'), ('community')) as tr(track)
      left join public.user_track_progress p on p.user_id = v_uid and p.track = tr.track
    ) t;

    select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_streaks from (
      select track, current_streak as "currentStreak", longest_streak as "longestStreak",
             last_active_date as "lastActiveDate", grace_used_on as "graceUsedOn"
      from public.user_streaks where user_id = v_uid
    ) t;

    select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_badges from (
      select b.code, b.name, b.description, b.track, ub.unlocked_at as "unlockedAt"
      from public.badge_catalogue b
      left join public.user_badges ub on ub.badge_code = b.code and ub.user_id = v_uid
      where b.active
      order by ub.unlocked_at is null, b.code
    ) t;

    select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_challenges from (
      select
        c.code, c.name, c.description, c.track, c.goal_days as "goalDays",
        c.xp_reward as "xpReward", c.promo_points_reward as "promoPointsReward",
        (select count(distinct e.local_date) from public.xp_events e
          where e.user_id = v_uid and e.track = c.track and e.xp_delta > 0) as progress,
        (cc.user_id is not null) as claimed
      from public.challenges c
      left join public.challenge_claims cc on cc.challenge_code = c.code and cc.user_id = v_uid
      where c.active
      order by c.goal_days
    ) t;

    select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_recent from (
      select id, track, event_code as "eventCode", xp_delta as "xpDelta", local_date as "localDate", created_at as "createdAt"
      from public.xp_events
      where user_id = v_uid
      order by created_at desc
      limit 25
    ) t;

    return jsonb_build_object(
      'timezone', v_tz,
      'tracks', v_tracks,
      'streaks', v_streaks,
      'badges', v_badges,
      'challenges', v_challenges,
      'recentXp', v_recent
    );
  end if;

  if p_action = 'admin_reverse' then
    v_admin := (p_payload->>'admin')::uuid;
    if v_admin is null or not exists(
      select 1 from public.admin_roles where user_id = v_admin and role in ('super_admin','moderator')
    ) then
      return '{"error":"admin_required"}';
    end if;
    select * into v_orig from public.xp_events where id = (p_payload->>'eventId')::uuid and xp_delta > 0;
    if not found then return '{"error":"not_found"}'; end if;
    insert into public.xp_events(idempotency_key, user_id, track, event_code, xp_delta, reversal_of, local_date, metadata)
    values (
      'rev:' || v_orig.id, v_orig.user_id, v_orig.track, 'admin_reversal',
      -v_orig.xp_delta, v_orig.id, current_date,
      jsonb_build_object('reason', left(coalesce(p_payload->>'reason',''), 120))
    ) on conflict (idempotency_key) do nothing
    returning id into v_event_id;
    if v_event_id is null then return '{"error":"already_entitled"}'; end if;

    select greatest(0, coalesce(sum(xp_delta), 0)) into v_total
    from public.xp_events where user_id = v_orig.user_id and track = v_orig.track;
    update public.user_track_progress
    set total_xp = v_total, level = public.level_for_xp(v_total), updated_at = now()
    where user_id = v_orig.user_id and track = v_orig.track;

    insert into public.admin_audit_logs(admin_user_id, action, target_type, target_id, metadata)
    values (v_admin, 'xp_reversed', 'xp_event', v_orig.id, jsonb_build_object('xpDelta', -v_orig.xp_delta));
    return jsonb_build_object('ok', true, 'reversalId', v_event_id, 'newTotalXp', v_total);
  end if;

  return '{"error":"invalid_action"}';
end $$;
create or replace function public.app_reveals_v25(p_action text, p_payload jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare
  v_owner text := coalesce(p_payload->>'owner','');
  v_uid uuid := public.app_owner_user_v4(v_owner);
  v_letter_id uuid;
  v_key text := lower(trim(coalesce(p_payload->>'revealKey','')));
  v_cfg jsonb := coalesce(p_payload->'revealConfig', '{}'::jsonb);
  v_rev public.reveal_catalogue%rowtype;
  v_total_bal bigint := 0;
  v_src record;
  v_rows jsonb;
  v_admin uuid;
begin
  if p_action = 'catalogue' then
    select coalesce(jsonb_agg(row_to_json(t) order by number), '[]'::jsonb)
    into v_rows
    from (
      select key, number, name, direction, tier, credit_cost as "creditCost",
             is_flagship as "isFlagship", tagline, interaction_label as "interactionLabel"
      from public.reveal_catalogue
      where active
    ) t;
    return jsonb_build_object('items', v_rows);
  end if;

  if p_action = 'set_letter_reveal' then
    v_letter_id := (p_payload->>'letterId')::uuid;
    select * into v_rev from public.reveal_catalogue where key = v_key and active;
    if not found then return '{"error":"product_unavailable"}'; end if;

    if not exists(
      select 1 from public.letters
      where id = v_letter_id
        and status <> 'deleted'
        and ((v_uid is not null and creator_user_id = v_uid)
          or (v_uid is null and creator_guest_id = v_owner))
    ) then
      return '{"error":"not_found"}';
    end if;

    if v_rev.credit_cost > 0 and not exists(
      select 1 from public.reveal_unlocks where letter_id = v_letter_id and reveal_key = v_key
    ) then
      if v_uid is null or not public.app_active_account_v4(v_uid) then
        return '{"error":"sign_in_required"}';
      end if;
      perform public.app_lock_guest_v4(v_owner);
      select coalesce(sum(balance), 0) into v_total_bal
      from public.point_sources(v_owner) where balance > 0;
      if v_total_bal < v_rev.credit_cost then
        return '{"error":"trial_limit_reached"}';
      end if;

      select * into v_src from public.point_sources(v_owner)
      where balance >= v_rev.credit_cost
      order by expiry nulls last, paid, pack, award
      limit 1;
      if not found then
        -- A single-source unlock must never overdraw a smaller pack.
        return '{"error":"insufficient_pack_balance"}';
      end if;
      if v_src.pack is not null then
        perform 1 from public.purchases where id = v_src.pack and status = 'paid' for update;
        if not found then return '{"error":"trial_limit_reached"}'; end if;
      end if;

      insert into public.reveal_unlocks(letter_id, reveal_key, owner_key, credits_spent, purchase_id, award_id)
      values (v_letter_id, v_key, v_owner, v_rev.credit_cost, v_src.pack, v_src.award)
      on conflict (letter_id, reveal_key) do nothing;
    end if;

    update public.letters
    set reveal_key = v_key, reveal_config = v_cfg, updated_at = now()
    where id = v_letter_id;

    return jsonb_build_object('ok', true, 'revealKey', v_key, 'creditCost', v_rev.credit_cost);
  end if;

  if p_action = 'get_by_token_hash' then
    select l.reveal_key as "revealKey", l.reveal_config as "revealConfig"
    into v_src
    from public.letter_access_tokens t
    join public.letters l on l.id = t.letter_id
    where t.token_hash = p_payload->>'hash' and t.revoked_at is null;
    if not found then return '{}'::jsonb; end if;
    return jsonb_build_object('revealKey', v_src."revealKey", 'revealConfig', v_src."revealConfig");
  end if;

  if p_action = 'admin_summary' then
    v_admin := (p_payload->>'admin')::uuid;
    if v_admin is null or not exists(
      select 1 from public.admin_roles where user_id = v_admin and role in ('super_admin','moderator','finance')
    ) then
      return '{"error":"admin_required"}';
    end if;
    return jsonb_build_object(
      'totalReveals', (select count(*) from public.reveal_catalogue where active),
      'flagshipCount', (select count(*) from public.reveal_catalogue where active and is_flagship),
      'unlockedLetters', (select count(*) from public.reveal_unlocks),
      'pointsSpent', (select coalesce(sum(credits_spent), 0) from public.reveal_unlocks),
      'byDirection', coalesce((
        select jsonb_agg(row_to_json(t)) from (
          select rc.direction, count(distinct rc.key) as catalogue_count, count(l.id) as letter_uses
          from public.reveal_catalogue rc
          left join public.letters l on l.reveal_key = rc.key
          group by rc.direction order by letter_uses desc, rc.direction
        ) t
      ), '[]'::jsonb),
      'topReveals', coalesce((
        select jsonb_agg(row_to_json(t)) from (
          select rc.key, rc.name, rc.direction, rc.tier, rc.credit_cost,
                 count(l.id) as uses
          from public.reveal_catalogue rc
          left join public.letters l on l.reveal_key = rc.key
          group by rc.key, rc.name, rc.direction, rc.tier, rc.credit_cost
          order by uses desc, rc.number asc
          limit 10
        ) t
      ), '[]'::jsonb)
    );
  end if;

  return '{"error":"invalid_action"}';
end $$;
create or replace function public.app_finance_v23(p_admin uuid,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare c text:=p_payload->>'currency'; e uuid; result jsonb;
begin
 if not exists(select 1 from public.admin_roles where user_id=p_admin and role in ('super_admin','finance'))
 then return '{"error":"admin_required"}'; end if;
 if c is null or c !~ '^[A-Z]{3}$' then return '{"error":"invalid_input"}'; end if;
 if p_payload ? 'kind' then
   e:=(p_payload->>'id')::uuid;
   if (p_payload->>'date')::date>current_date then return '{"error":"invalid_input"}'; end if;
   insert into public.finance_expenses(id,recorded_by,incurred,kind,currency,amount_minor,description)
   values(e,p_admin,(p_payload->>'date')::date,p_payload->>'kind',c,(p_payload->>'amount')::bigint,p_payload->>'description')
   on conflict(id) do nothing;
   if found then
     insert into public.admin_audit_logs(admin_user_id,action,target_type,target_id,metadata)
     values(p_admin,'expense_recorded','finance_expense',e,p_payload-'description');
   elsif not exists(select 1 from public.finance_expenses where id=e and recorded_by=p_admin and currency=c
    and kind=p_payload->>'kind' and amount_minor=(p_payload->>'amount')::bigint and incurred=(p_payload->>'date')::date
    and description=p_payload->>'description') then return '{"error":"idempotency_conflict"}'; end if;
 end if;
 with sales as (
   select p.*, case when credits=0 then amount_minor else
     floor(amount_minor::numeric*least(credits,
      (select count(*) from public.credit_spend where purchase_id=p.id)+
      (select count(*) from public.point_uses where purchase_id=p.id)+
      (select count(*) from public.addon_uses where purchase_id=p.id)+(select coalesce(sum(credits_spent),0) from public.reveal_unlocks where purchase_id=p.id))/credits) end earned
   from public.purchases p where currency=c and status='paid'
 ), totals as (
   select count(*) filter(where funding_source='external') orders,
   coalesce(sum(amount_minor) filter(where funding_source='external'),0) sales,
   coalesce(sum(amount_minor) filter(where funding_source='earnings'),0) exchanges,
   coalesce(sum(earned),0) revenue,coalesce(sum(amount_minor-earned),0) unused from sales
 ), costs as (
   select coalesce(sum(amount_minor) filter(where kind='opex'),0) opex,
   coalesce(sum(amount_minor) filter(where kind='capex'),0) capex,
   coalesce(sum(amount_minor) filter(where kind='cost'),0) direct from public.finance_expenses where currency=c
 ), rewards as (
   select coalesce(sum(commission_minor),0) commissions from public.commission_ledger where currency=c
   and entry_type='accrual' and status in ('pending','approved','available','paid')
 )
 select to_jsonb(t)||to_jsonb(x)||to_jsonb(r)||jsonb_build_object('currency',c,'gross',revenue-direct,
 'profit',revenue-direct-opex-commissions,
 'refunds',(select coalesce(sum(amount_minor),0) from public.purchases where currency=c and status='refunded' and funding_source='external'),
 'expenses',coalesce((select jsonb_agg(z) from (select incurred,kind,description,amount_minor from public.finance_expenses
 where currency=c order by incurred desc,created_at desc limit 30) z),'[]'))
 into result from totals t cross join costs x cross join rewards r;
 return result;
end $$;
notify pgrst,'reload schema';
create or replace function public.app_referrals_v19(p_action text, p_payload jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare
  v_cfg public.referral_settings%rowtype;
  v_uid uuid;
  v_admin uuid;
  v_code text;
  v_recruiter_code text;
  v_recruiter_id uuid;
  v_amb public.ambassadors%rowtype;
  v_ref_amb public.ambassadors%rowtype;
  v_currency text;
  v_amount bigint;
  v_available bigint;
  v_payout_id uuid;
  v_payout public.referral_payouts%rowtype;
  v_matured int := 0;
  v_unlocked int := 0;
  v_rec record;
  v_buyers bigint := 0;
  v_award_id uuid;
  v_balances jsonb;
  v_history jsonb;
  v_milestones jsonb;
  v_payouts jsonb;
  v_rows jsonb;
  v_threshold int;
  v_mkey text;
  v_promo int;
  v_days int;
  v_bps int;
begin
  select * into v_cfg from public.referral_settings where id = 1;

  if p_action = 'lookup_code' then
    v_code := lower(trim(coalesce(p_payload->>'code','')));
    select * into v_amb from public.ambassadors where code = v_code and status = 'active';
    if not found then return '{"error":"not_found"}'; end if;
    return jsonb_build_object('userId', v_amb.user_id, 'code', v_amb.code);
  end if;

  if p_action = 'enroll' then
    v_uid := (p_payload->>'userId')::uuid;
    v_code := lower(trim(coalesce(p_payload->>'code','')));
    v_recruiter_code := nullif(lower(trim(coalesce(p_payload->>'recruiterCode',''))), '');
    if v_uid is null or not public.app_active_account_v4(v_uid) then
      return '{"error":"sign_in_required"}';
    end if;
    if v_code !~ '^[a-z0-9][a-z0-9-]{4,23}$' then
      return '{"error":"invalid_input"}';
    end if;
    select * into v_amb from public.ambassadors where user_id = v_uid;
    if found then
      return jsonb_build_object('code', v_amb.code, 'status', v_amb.status, 'existing', true);
    end if;
    if v_recruiter_code is not null then
      select * into v_ref_amb from public.ambassadors
      where code = v_recruiter_code and status = 'active';
      if found and v_ref_amb.user_id <> v_uid then
        perform pg_advisory_xact_lock(hashtextextended('recruit:' || v_ref_amb.user_id::text, 19));
        if (select count(*) from public.ambassadors where recruited_by = v_ref_amb.user_id) < v_cfg.max_recruited then
          v_recruiter_id := v_ref_amb.user_id;
        end if;
      end if;
    end if;
    insert into public.ambassadors(user_id, code, recruited_by)
    values (v_uid, v_code, v_recruiter_id)
    on conflict (code) do nothing
    returning * into v_amb;
    if not found then return '{"error":"referral_code_taken"}'; end if;
    return jsonb_build_object('code', v_amb.code, 'status', v_amb.status, 'existing', false);
  end if;

  if p_action = 'attribute' then
    v_uid := (p_payload->>'referredUserId')::uuid;
    v_code := lower(trim(coalesce(p_payload->>'code','')));
    if v_uid is null or not public.app_active_account_v4(v_uid) then
      return '{"error":"sign_in_required"}';
    end if;
    select * into v_ref_amb from public.ambassadors where code = v_code and status = 'active';
    if not found then return '{"error":"not_found"}'; end if;
    if v_ref_amb.user_id = v_uid then return '{"error":"fraud_blocked"}'; end if;
    if exists(select 1 from public.referral_attributions where referred_user_id = v_uid) then
      return '{"error":"already_attributed"}';
    end if;
    -- Prevent reciprocal attribution rings (A referred B and B tries to refer A).
    if exists(
      select 1 from public.referral_attributions
      where referred_user_id = v_ref_amb.user_id and referrer_user_id = v_uid
    ) then
      return '{"error":"fraud_blocked"}';
    end if;
    insert into public.referral_attributions(referred_user_id, referrer_user_id, code, source_channel, expires_at)
    values (
      v_uid, v_ref_amb.user_id, v_ref_amb.code,
      case when p_payload->>'channel' = 'code' then 'code' else 'link' end,
      now() + make_interval(days => v_cfg.attribution_days)
    );
    return jsonb_build_object('attributed', true, 'code', v_ref_amb.code);
  end if;

  if p_action = 'summary' then
    v_uid := (p_payload->>'userId')::uuid;
    if v_uid is null or not public.app_active_account_v4(v_uid) then
      return '{"error":"sign_in_required"}';
    end if;
    select * into v_amb from public.ambassadors where user_id = v_uid;
    if not found then
      return jsonb_build_object('enrolled', false, 'settings', jsonb_build_object(
        'directBps', v_cfg.direct_bps,
        'overrideBps', v_cfg.override_bps,
        'attributionDays', v_cfg.attribution_days,
        'holdDays', v_cfg.hold_days,
        'minPayoutMinor', v_cfg.min_payout_minor
      ));
    end if;

    select count(distinct referred_user_id) into v_buyers
    from public.commission_ledger
    where ambassador_user_id = v_uid and level = 1 and entry_type = 'accrual'
      and status in ('pending','approved','available','paid');

    select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_balances from (
      select
        currency,
        coalesce(sum(base_amount_minor) filter (where entry_type = 'accrual' and level = 1 and status in ('pending','approved','available','paid')), 0) as eligible_sales_minor,
        coalesce(sum(commission_minor) filter (where entry_type = 'accrual' and status = 'pending'), 0) as pending_minor,
        coalesce(sum(commission_minor) filter (where entry_type in ('accrual','adjustment') and status in ('approved','available')), 0)
          - coalesce((
            select sum(rp.amount_minor) from public.referral_payouts rp
            where rp.ambassador_user_id = v_uid and rp.currency = cl.currency and rp.status in ('requested','approved','paid')
          ), 0) as available_minor,
        coalesce((
          select sum(rp.amount_minor) from public.referral_payouts rp
          where rp.ambassador_user_id = v_uid and rp.currency = cl.currency and rp.status = 'paid'
        ), 0) as paid_minor,
        coalesce(sum(abs(commission_minor)) filter (where entry_type = 'reversal'), 0) as reversed_minor
      from public.commission_ledger cl
      where cl.ambassador_user_id = v_uid
      group by cl.currency
      order by cl.currency
    ) t;

    -- Zero PII: expose only opaque masked purchase ref, level, amounts, status and timestamps.
    select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_history from (
      select
        id,
        case when purchase_id is null then null else left(md5(purchase_id::text), 8) end as order_ref,
        level,
        entry_type as type,
        status,
        rate_bps as rate_bps,
        commission_minor as amount_minor,
        currency,
        eligible_at,
        created_at
      from public.commission_ledger
      where ambassador_user_id = v_uid
      order by created_at desc, id desc
      limit 30
    ) t;

    select coalesce(jsonb_agg(row_to_json(t) order by threshold), '[]'::jsonb) into v_milestones from (
      select threshold, milestone_key as key, promo_points as promo_points, unlocked_at
      from public.referral_milestones
      where ambassador_user_id = v_uid
    ) t;

    select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_payouts from (
      select id, amount_minor, currency, status, requested_at, processed_at
      from public.referral_payouts
      where ambassador_user_id = v_uid
      order by requested_at desc
      limit 20
    ) t;

    return jsonb_build_object(
      'enrolled', true,
      'code', v_amb.code,
      'status', v_amb.status,
      'recruited', (select count(*) from public.ambassadors where recruited_by = v_uid),
      'maxRecruited', v_cfg.max_recruited,
      'referredUsers', (select count(*) from public.referral_attributions where referrer_user_id = v_uid),
      'eligibleBuyers', v_buyers,
      'settings', jsonb_build_object(
        'directBps', v_cfg.direct_bps,
        'overrideBps', v_cfg.override_bps,
        'attributionDays', v_cfg.attribution_days,
        'holdDays', v_cfg.hold_days,
        'minPayoutMinor', v_cfg.min_payout_minor
      ),
      'balances', v_balances,
      'history', v_history,
      'milestones', v_milestones,
      'payouts', v_payouts
    );
  end if;

  if p_action = 'mature' then
    -- Move eligible pending accruals past the refund/fraud hold to 'available'.
    -- Skip any accrual tied to a disputed/refunded purchase or open high/critical risk event.
    with matured as (
      update public.commission_ledger cl
      set status = 'available'
      where cl.entry_type = 'accrual'
        and cl.status = 'pending'
        and cl.eligible_at <= now()
        and (cl.purchase_id is null or exists(
          select 1 from public.purchases p where p.id = cl.purchase_id and p.status = 'paid'
        ))
        and not exists(
          select 1 from public.risk_events re
          where re.status = 'open'
            and re.severity in ('high','critical')
            and re.actor_key = 'user:' || cl.referred_user_id::text
        )
      returning cl.id
    )
    select count(*) into v_matured from matured;

    -- Check and grant ambassador milestones (idempotent via primary key).
    for v_rec in
      select ambassador_user_id, count(distinct referred_user_id) as buyers
      from public.commission_ledger
      where level = 1 and entry_type = 'accrual'
        and status in ('available','paid')
      group by ambassador_user_id
    loop
      for v_threshold, v_mkey, v_promo, v_days in
        select * from (values
          (1, 'first_sale', 0, 0),
          (5, 'promo_5', 2, 30),
          (10, 'ambassador_10', 0, 0),
          (25, 'promo_25', 10, 60),
          (50, 'growth_partner_50', 0, 0),
          (100, 'strategic_review_100', 0, 0),
          (250, 'partnership_review_250', 0, 0),
          (500, 'partnership_review_500', 0, 0)
        ) as m(t, k, p, d)
        where m.t <= v_rec.buyers
      loop
        if not exists(
          select 1 from public.referral_milestones
          where ambassador_user_id = v_rec.ambassador_user_id and threshold = v_threshold
        ) then
          v_award_id := null;
          if v_promo > 0 then
            v_award_id := gen_random_uuid();
            insert into public.point_awards(id, owner_key, points, expires_at)
            values (v_award_id, 'user:' || v_rec.ambassador_user_id, v_promo, now() + make_interval(days => v_days));
          end if;
          insert into public.referral_milestones(ambassador_user_id, threshold, milestone_key, promo_points, award_id)
          values (v_rec.ambassador_user_id, v_threshold, v_mkey, v_promo, v_award_id)
          on conflict do nothing;
          v_unlocked := v_unlocked + 1;
        end if;
      end loop;
    end loop;

    return jsonb_build_object('matured', v_matured, 'milestonesUnlocked', v_unlocked);
  end if;

  if p_action = 'request_payout' then
    v_uid := (p_payload->>'userId')::uuid;
    v_currency := upper(trim(coalesce(p_payload->>'currency','')));
    v_amount := (p_payload->>'amountMinor')::bigint;
    if v_uid is null or not public.app_active_account_v4(v_uid) then
      return '{"error":"sign_in_required"}';
    end if;
    if v_currency !~ '^[A-Z]{3}$' or v_amount is null or v_amount < v_cfg.min_payout_minor then
      return '{"error":"invalid_input"}';
    end if;
    perform pg_advisory_xact_lock(hashtextextended('payout:' || v_uid::text || ':' || v_currency, 19));
    select * into v_amb from public.ambassadors where user_id = v_uid and status = 'active';
    if not found then return '{"error":"forbidden"}'; end if;

    select coalesce(sum(commission_minor) filter (where entry_type in ('accrual','adjustment') and status in ('approved','available')), 0)
      - coalesce((
        select sum(amount_minor) from public.referral_payouts
        where ambassador_user_id = v_uid and currency = v_currency and status in ('requested','approved','paid')
      ), 0)
    into v_available
    from public.commission_ledger
    where ambassador_user_id = v_uid and currency = v_currency;

    if v_available < v_amount then
      return '{"error":"insufficient_commission_balance"}';
    end if;

    insert into public.referral_payouts(ambassador_user_id, amount_minor, currency, status)
    values (v_uid, v_amount, v_currency, 'requested')
    returning id into v_payout_id;
    return jsonb_build_object('id', v_payout_id, 'status', 'requested', 'amountMinor', v_amount, 'currency', v_currency);
  end if;

  if p_action = 'admin_list' then
    v_admin := (p_payload->>'admin')::uuid;
    if v_admin is null or not exists(
      select 1 from public.admin_roles where user_id = v_admin and role in ('super_admin','finance')
    ) then
      return '{"error":"admin_required"}';
    end if;
    select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_rows from (
      select
        a.user_id, a.code, a.status, a.recruited_by, a.created_at,
        (select count(*) from public.referral_attributions ra where ra.referrer_user_id = a.user_id) as referred_users,
        (select count(distinct cl.referred_user_id) from public.commission_ledger cl
          where cl.ambassador_user_id = a.user_id and cl.level = 1 and cl.entry_type = 'accrual'
            and cl.status in ('pending','approved','available','paid')) as eligible_buyers
      from public.ambassadors a
      order by a.created_at desc
      limit 100
    ) t;
    select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_payouts from (
      select id, ambassador_user_id, amount_minor, currency, status, reference, requested_at, processed_at
      from public.referral_payouts
      order by case when status = 'requested' then 0 when status = 'approved' then 1 else 2 end, requested_at desc
      limit 100
    ) t;
    return jsonb_build_object(
      'settings', jsonb_build_object(
        'directBps', v_cfg.direct_bps,
        'overrideBps', v_cfg.override_bps,
        'maxRecruited', v_cfg.max_recruited,
        'attributionDays', v_cfg.attribution_days,
        'holdDays', v_cfg.hold_days,
        'minPayoutMinor', v_cfg.min_payout_minor
      ),
      'ambassadors', v_rows,
      'payouts', v_payouts
    );
  end if;

  if p_action = 'process_payout' then
    v_admin := (p_payload->>'admin')::uuid;
    if v_admin is null or not exists(
      select 1 from public.admin_roles where user_id = v_admin and role in ('super_admin','finance')
    ) then
      return '{"error":"admin_required"}';
    end if;
    v_payout_id := (p_payload->>'id')::uuid;
    if coalesce(p_payload->>'status','') not in ('approved','paid','rejected') then
      return '{"error":"invalid_input"}';
    end if;
    select * into v_payout from public.referral_payouts where id = v_payout_id for update;
    if not found then return '{"error":"not_found"}'; end if;
    if v_payout.status in ('paid','rejected') then return '{"error":"invalid_state"}'; end if;

    if p_payload->>'status'='paid' then
      if v_payout.status<>'approved' or length(trim(coalesce(p_payload->>'reference','')))<3 then return '{"error":"invalid_state"}';end if;
      perform pg_advisory_xact_lock(hashtextextended('payout-proof:'||trim(p_payload->>'reference'),27));
      if exists(select from public.referral_payouts where status='paid' and reference=trim(p_payload->>'reference')) then return '{"error":"idempotency_conflict"}';end if;
    elsif p_payload->>'status'='approved' and v_payout.status<>'requested' then return '{"error":"invalid_state"}';end if;
    update public.referral_payouts
    set status = p_payload->>'status',
        reference = coalesce(nullif(left(trim(coalesce(p_payload->>'reference','')), 120), ''), reference),
        processed_at = case when p_payload->>'status' in ('paid','rejected') then now() else processed_at end,
        processed_by = v_admin
    where id = v_payout_id;

    if p_payload->>'status' = 'paid' then
      insert into public.commission_ledger(
        event_key, ambassador_user_id, payout_id, level, rate_bps,
        base_amount_minor, commission_minor, currency, entry_type, status
      ) values (
        'payout:' || v_payout_id, v_payout.ambassador_user_id, v_payout_id, 1, 0,
        0, -v_payout.amount_minor, v_payout.currency, 'payout', 'paid'
      ) on conflict (event_key) do nothing;
      -- Mark matching available accruals as paid (oldest first) up to the payout amount is tracked via payout row.
    end if;

    insert into public.admin_audit_logs(admin_user_id, action, target_type, target_id, metadata)
    values (v_admin, 'payout_' || (p_payload->>'status'), 'referral_payout', v_payout_id,
      jsonb_build_object('status', p_payload->>'status', 'amountMinor', v_payout.amount_minor, 'currency', v_payout.currency));
    return jsonb_build_object('ok', true, 'id', v_payout_id, 'status', p_payload->>'status');
  end if;

  if p_action = 'admin_status' then
    v_admin := (p_payload->>'admin')::uuid;
    if v_admin is null or not exists(
      select 1 from public.admin_roles where user_id = v_admin and role = 'super_admin'
    ) then
      return '{"error":"admin_required"}';
    end if;
    if coalesce(p_payload->>'status','') not in ('active','paused','suspended') then
      return '{"error":"invalid_input"}';
    end if;
    update public.ambassadors
    set status = p_payload->>'status', updated_at = now()
    where user_id = (p_payload->>'userId')::uuid
    returning user_id into v_uid;
    if v_uid is null then return '{"error":"not_found"}'; end if;
    insert into public.admin_audit_logs(admin_user_id, action, target_type, target_id, metadata)
    values (v_admin, 'ambassador_' || (p_payload->>'status'), 'ambassador', v_uid,
      jsonb_build_object('status', p_payload->>'status'));
    return jsonb_build_object('ok', true, 'status', p_payload->>'status');
  end if;

  if p_action = 'admin_set_override' then
    v_admin := (p_payload->>'admin')::uuid;
    if v_admin is null or not exists(
      select 1 from public.admin_roles where user_id = v_admin and role = 'super_admin'
    ) then
      return '{"error":"admin_required"}';
    end if;
    v_bps := (p_payload->>'overrideBps')::int;
    if v_bps is null or v_bps not in (0, 20, 50) then
      return '{"error":"invalid_input"}';
    end if;
    update public.referral_settings set override_bps = v_bps, updated_at = now() where id = 1;
    insert into public.admin_audit_logs(admin_user_id, action, target_type, target_id, metadata)
    values (v_admin, 'referral_override_set', 'referral_settings', v_admin,
      jsonb_build_object('overrideBps', v_bps));
    return jsonb_build_object('ok', true, 'overrideBps', v_bps);
  end if;

  return '{"error":"invalid_action"}';
end $$;
