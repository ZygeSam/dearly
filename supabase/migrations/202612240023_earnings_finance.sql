-- Separate internal settlement from externally collected sales.
alter table public.purchases add column funding_source text not null default 'external'
 check(funding_source in ('external','earnings'));

create function public.app_exchange_v23(p_user uuid,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare
 c text:=p_payload->>'currency';
 k uuid:=(p_payload->>'key')::uuid;
 o text:='user:'||p_user;
 item jsonb;
 p public.purchases%rowtype;
 available bigint;
begin
 if not public.app_active_account_v4(p_user) or p_user is null then return '{"error":"sign_in_required"}'; end if;
 if k is null or c is null or c !~ '^[A-Z]{3}$' then return '{"error":"invalid_input"}'; end if;
 -- Same locks as external pack checkout and cash payout reservations.
 perform pg_advisory_xact_lock(hashtextextended(o,10));
 perform pg_advisory_xact_lock(hashtextextended('payout:'||p_user::text||':'||c,19));
 perform 1 from public.ambassadors where user_id=p_user and status='active' for update;
 if not found then return '{"error":"forbidden"}'; end if;
 select * into p from public.purchases where owner_key=o and idempotency_key=k;
 if found then
   if p.funding_source<>'earnings' or p.currency<>c or p.price_version_id::text is distinct from p_payload->>'price'
   then return '{"error":"idempotency_conflict"}'; end if;
 else
   select value into item from jsonb_array_elements(public.app_catalogue_v9(p_payload->>'market'))
   where value->>'priceVersionId'=p_payload->>'price' and value->>'currency'=c and (value->>'credits')::int>0;
   if not found then return '{"error":"price_changed_conflict"}'; end if;
   perform 1 from public.commission_ledger where ambassador_user_id=p_user and currency=c and status in ('approved','available') for update;
   select coalesce(sum(commission_minor),0) - coalesce((select sum(amount_minor) from public.referral_payouts
     where ambassador_user_id=p_user and currency=c and status in ('requested','approved','paid')),0)
   into available from public.commission_ledger where ambassador_user_id=p_user and currency=c
   and entry_type in ('accrual','adjustment') and status in ('approved','available');
   if available<(item->>'amountMinor')::bigint then return '{"error":"insufficient_commission_balance"}'; end if;
   -- Insert settled directly. Provider status transitions would award recursive commissions.
   insert into public.purchases(owner_key,product_code,template_key,amount_minor,currency,paystack_reference,
    idempotency_key,price_version_id,purchase_market,duration_days,credits,entitlement_snapshot,funding_source,status,paid_at)
   values(o,item->>'code','wax-seal',(item->>'amountMinor')::bigint,c,'earnings-'||gen_random_uuid(),
    k,(item->>'priceVersionId')::uuid,p_payload->>'market',(item->>'durationDays')::int,
    (item->>'credits')::int,item,'earnings','paid',now()) returning * into p;
   insert into public.commission_ledger(event_key,ambassador_user_id,purchase_id,commission_minor,currency,entry_type,status)
   values('credits:'||p.id,p_user,p.id,-p.amount_minor,c,'adjustment','available');
 end if;
 return jsonb_build_object('credits',p.credits,'id',p.id);
end $$;

create table public.finance_expenses(
 id uuid primary key, recorded_by uuid not null references auth.users(id), incurred date not null,
 kind text not null check(kind in ('opex','capex','cost')), currency text not null check(currency ~ '^[A-Z]{3}$'),
 amount_minor bigint not null check(amount_minor between 1 and 1000000000000),
 description text not null check(length(trim(description)) between 1 and 160),
 created_at timestamptz not null default now()
);
alter table public.finance_expenses enable row level security;
revoke all on public.finance_expenses from public,anon,authenticated;
grant select,insert on public.finance_expenses to service_role;

create function public.app_finance_v23(p_admin uuid,p_payload jsonb)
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
      (select count(*) from public.addon_uses where purchase_id=p.id))/credits) end earned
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
revoke execute on function public.app_exchange_v23(uuid,jsonb),public.app_finance_v23(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.app_exchange_v23(uuid,jsonb),public.app_finance_v23(uuid,jsonb) to service_role;
notify pgrst,'reload schema';

-- Admin Management Systems & Leaderboards (Gamification, Referrals, Commerce/Buyers, Add-ons, Appreciation).
-- Read-only aggregate + leaderboard RPC strictly gated to super_admin.
-- Never exposes private letter body text, bearer links, tokens, or private response bodies.

create or replace function public.app_admin_systems_v22(p_admin uuid, p_payload jsonb)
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
                 coalesce(sum(commission_minor) filter (where entry_type = 'accrual' and status in ('approved','available')), 0) as cleared_accruals_minor,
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
      'paidOrders', (select count(*) from public.purchases where funding_source='external' and status = 'paid' and paid_at >= v_since),
      'uniqueBuyers', (select count(distinct owner_key) from public.purchases where funding_source='external' and status = 'paid' and paid_at >= v_since),
      'refundedOrders', (select count(*) from public.purchases where status in ('refunded','reversed','disputed') and updated_at >= v_since),
      'publishedLetters', (select count(*) from public.letters where published_at >= v_since),
      'privateResponses', (select count(*) from public.letter_responses where created_at >= v_since),
      'externalSalesByCurrency', coalesce((
        select jsonb_agg(row_to_json(t)) from (
          select currency, count(*) as orders, sum(amount_minor) as gross_minor, coalesce(sum(credits), 0) as points_sold
          from public.purchases
          where funding_source='external' and status = 'paid' and paid_at >= v_since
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
          where p.funding_source='external' and p.status = 'paid' and p.paid_at >= v_since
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
          join auth.users u on u.id = r.author_id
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
