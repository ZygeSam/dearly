-- Referrals, ambassador centre, commission ledger, milestones and payouts.
-- Built on top of migration 018 (fraud/risk checks) and integer minor units.
-- No PII is exposed to ambassadors. All tables are RLS-enabled and service-role only.

create table public.referral_settings (
  id int primary key check (id = 1),
  direct_bps int not null default 1000 check (direct_bps between 0 and 3000),
  override_bps int not null default 0 check (override_bps in (0, 20, 50)),
  max_recruited int not null default 10 check (max_recruited between 0 and 10),
  attribution_days int not null default 90 check (attribution_days between 1 and 365),
  hold_days int not null default 14 check (hold_days between 0 and 90),
  min_payout_minor bigint not null default 500000 check (min_payout_minor > 0),
  updated_at timestamptz not null default now()
);
insert into public.referral_settings(id) values (1);

create table public.ambassadors (
  user_id uuid primary key references auth.users(id) on delete cascade,
  code text not null unique check (code ~ '^[a-z0-9][a-z0-9-]{4,23}$'),
  status text not null default 'active' check (status in ('active','paused','suspended')),
  recruited_by uuid references public.ambassadors(user_id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (recruited_by is null or recruited_by <> user_id)
);
create index ambassadors_recruited_by on public.ambassadors(recruited_by) where recruited_by is not null;

create table public.referral_attributions (
  referred_user_id uuid primary key references auth.users(id) on delete cascade,
  referrer_user_id uuid not null references public.ambassadors(user_id) on delete restrict,
  code text not null,
  source_channel text not null default 'link' check (source_channel in ('link','code')),
  attributed_at timestamptz not null default now(),
  expires_at timestamptz not null,
  first_purchase_id uuid references public.purchases(id) on delete set null,
  check (referred_user_id <> referrer_user_id)
);
create index referral_attr_referrer on public.referral_attributions(referrer_user_id, attributed_at desc);

create table public.referral_payouts (
  id uuid primary key default gen_random_uuid(),
  ambassador_user_id uuid not null references public.ambassadors(user_id) on delete restrict,
  amount_minor bigint not null check (amount_minor > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  status text not null default 'requested' check (status in ('requested','approved','paid','rejected')),
  reference text,
  requested_at timestamptz not null default now(),
  processed_at timestamptz,
  processed_by uuid references auth.users(id) on delete set null
);
create index referral_payouts_ambassador on public.referral_payouts(ambassador_user_id, requested_at desc);
create index referral_payouts_status on public.referral_payouts(status, requested_at asc);

create table public.commission_ledger (
  id uuid primary key default gen_random_uuid(),
  event_key text not null unique,
  ambassador_user_id uuid not null references public.ambassadors(user_id) on delete restrict,
  referred_user_id uuid references auth.users(id) on delete set null,
  purchase_id uuid references public.purchases(id) on delete set null,
  payout_id uuid references public.referral_payouts(id) on delete set null,
  level int not null default 1 check (level in (1, 2)),
  rate_bps int not null default 0 check (rate_bps between 0 and 3000),
  base_amount_minor bigint not null default 0 check (base_amount_minor >= 0),
  commission_minor bigint not null,
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  entry_type text not null check (entry_type in ('accrual','reversal','payout','adjustment')),
  status text not null check (status in ('pending','approved','available','paid','reversed','disputed')),
  eligible_at timestamptz,
  created_at timestamptz not null default now()
);
create index commission_ambassador_curr on public.commission_ledger(ambassador_user_id, currency, created_at desc);
create index commission_purchase on public.commission_ledger(purchase_id) where purchase_id is not null;
create index commission_pending_eligible on public.commission_ledger(eligible_at) where entry_type = 'accrual' and status = 'pending';

create table public.referral_milestones (
  ambassador_user_id uuid not null references public.ambassadors(user_id) on delete cascade,
  threshold int not null check (threshold in (1, 5, 10, 25, 50, 100, 250, 500)),
  milestone_key text not null,
  promo_points int not null default 0 check (promo_points >= 0),
  award_id uuid references public.point_awards(id) on delete set null,
  unlocked_at timestamptz not null default now(),
  primary key (ambassador_user_id, threshold)
);

alter table public.referral_settings enable row level security;
alter table public.ambassadors enable row level security;
alter table public.referral_attributions enable row level security;
alter table public.referral_payouts enable row level security;
alter table public.commission_ledger enable row level security;
alter table public.referral_milestones enable row level security;

revoke all on
  public.referral_settings,
  public.ambassadors,
  public.referral_attributions,
  public.referral_payouts,
  public.commission_ledger,
  public.referral_milestones
from public, anon, authenticated;

grant select, insert, update, delete on
  public.referral_settings,
  public.ambassadors,
  public.referral_attributions,
  public.referral_payouts,
  public.commission_ledger,
  public.referral_milestones
to service_role;

-- Trigger: accrue direct & optional second-level override commissions when a purchase is verified paid,
-- and record append-only reversals on refund / reversal / dispute.
create function public.trg_referral_purchase_commission()
returns trigger language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare
  v_uid uuid;
  v_attr public.referral_attributions%rowtype;
  v_amb public.ambassadors%rowtype;
  v_recruiter public.ambassadors%rowtype;
  v_cfg public.referral_settings%rowtype;
  v_comm bigint;
  v_override bigint;
  v_orig public.commission_ledger%rowtype;
begin
  select * into v_cfg from public.referral_settings where id = 1;
  if not found then return new; end if;

  -- Accrual on first transition to paid.
  if old.status is distinct from 'paid' and new.status = 'paid' and new.amount_minor > 0 then
    v_uid := public.app_owner_user_v4(new.owner_key);
    if v_uid is null then return new; end if;

    select * into v_attr from public.referral_attributions
    where referred_user_id = v_uid
      and expires_at >= coalesce(new.paid_at, now())
    for update;
    if not found then return new; end if;

    select * into v_amb from public.ambassadors
    where user_id = v_attr.referrer_user_id and status = 'active';
    if not found or v_amb.user_id = v_uid then return new; end if;

    if v_attr.first_purchase_id is null then
      update public.referral_attributions
      set first_purchase_id = new.id
      where referred_user_id = v_uid;
    end if;

    v_comm := (new.amount_minor * v_cfg.direct_bps) / 10000;
    if v_comm > 0 then
      insert into public.commission_ledger(
        event_key, ambassador_user_id, referred_user_id, purchase_id,
        level, rate_bps, base_amount_minor, commission_minor, currency,
        entry_type, status, eligible_at
      ) values (
        'direct:' || new.id, v_amb.user_id, v_uid, new.id,
        1, v_cfg.direct_bps, new.amount_minor, v_comm, new.currency,
        'accrual', 'pending', coalesce(new.paid_at, now()) + make_interval(days => v_cfg.hold_days)
      ) on conflict (event_key) do nothing;
    end if;

    -- Optional second-level override (disabled by default: override_bps = 0).
    if v_cfg.override_bps > 0 and v_amb.recruited_by is not null and v_amb.recruited_by <> v_uid then
      select * into v_recruiter from public.ambassadors
      where user_id = v_amb.recruited_by and status = 'active';
      if found then
        v_override := (new.amount_minor * v_cfg.override_bps) / 10000;
        if v_override > 0 then
          insert into public.commission_ledger(
            event_key, ambassador_user_id, referred_user_id, purchase_id,
            level, rate_bps, base_amount_minor, commission_minor, currency,
            entry_type, status, eligible_at
          ) values (
            'override:' || new.id, v_recruiter.user_id, v_uid, new.id,
            2, v_cfg.override_bps, new.amount_minor, v_override, new.currency,
            'accrual', 'pending', coalesce(new.paid_at, now()) + make_interval(days => v_cfg.hold_days)
          ) on conflict (event_key) do nothing;
        end if;
      end if;
    end if;
  end if;

  -- Append-only reversal on refund, reversal or dispute.
  if old.status = 'paid' and new.status in ('refunded','reversed','disputed') then
    for v_orig in
      select * from public.commission_ledger
      where purchase_id = new.id and entry_type = 'accrual'
    loop
      insert into public.commission_ledger(
        event_key, ambassador_user_id, referred_user_id, purchase_id,
        level, rate_bps, base_amount_minor, commission_minor, currency,
        entry_type, status, eligible_at
      ) values (
        'rev:' || v_orig.id || ':' || new.status,
        v_orig.ambassador_user_id, v_orig.referred_user_id, new.id,
        v_orig.level, v_orig.rate_bps, v_orig.base_amount_minor, -v_orig.commission_minor, v_orig.currency,
        'reversal', case when new.status = 'disputed' then 'disputed' else 'reversed' end, null
      ) on conflict (event_key) do nothing;

      if v_orig.status in ('pending','approved','available') then
        update public.commission_ledger
        set status = case when new.status = 'disputed' then 'disputed' else 'reversed' end
        where id = v_orig.id;
      end if;
    end loop;
  end if;

  return new;
end $$;

create trigger referral_purchase_commission
after update of status on public.purchases
for each row execute function public.trg_referral_purchase_commission();

create function public.app_referrals_v19(p_action text, p_payload jsonb)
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

revoke execute on function public.trg_referral_purchase_commission(), public.app_referrals_v19(text, jsonb) from public, anon, authenticated;
grant execute on function public.app_referrals_v19(text, jsonb) to service_role;
notify pgrst, 'reload schema';
