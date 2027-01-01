-- NGN terms. Existing paid orders retain immutable snapshots.
alter table public.membership_offers drop constraint membership_offers_months_check,
 add constraint membership_offers_months_check check(months in (1,3,12));
alter table public.membership_offers alter column usd drop not null;
insert into public.membership_offers values
('plan-basic-quarter','Basic',3,5,0,400000,null),
('plan-standard-quarter','Standard',3,15,3,1890000,null),
('plan-premium-quarter','Premium',3,25,6,3510000,null);
update public.membership_offers set ngn=case title when 'Basic' then 1440000 when 'Standard' then 6720000 else 12480000 end where months=12;
insert into public.products(code,template_key,amount_minor,currency,active,credits)
select code,'wax-seal',ngn,'NGN',true,1 from public.membership_offers where months=3;
update public.products p set amount_minor=o.ngn from public.membership_offers o where o.code=p.code and o.months=12 and p.currency='NGN';
update public.price_versions v set enabled=false from public.price_books b,public.membership_offers o
where b.id=v.price_book_id and o.code=v.product_code and b.market='NG' and b.currency='NGN' and o.months=12 and v.enabled;
insert into public.price_versions(price_book_id,product_code,amount_minor,duration_days,enabled,effective_from)
select b.id,o.code,o.ngn,case o.months when 12 then 365 when 3 then 90 else 30 end,true,now()
from public.price_books b cross join public.membership_offers o where b.market='NG' and b.currency='NGN' and b.active
and not exists(select 1 from public.price_versions v where v.price_book_id=b.id and v.product_code=o.code and v.enabled);
alter table public.ambassadors add column accepted_terms_at timestamptz;
alter table public.referral_attributions add column commission_start timestamptz, add column months_used integer not null default 0 check(months_used between 0 and 3);
update public.referral_attributions a set commission_start=t.started,months_used=t.used from
(select l.referred_user_id,min(p.paid_at) started,least(3,sum(o.months)) used from public.commission_ledger l join public.purchases p on p.id=l.purchase_id join public.membership_offers o on o.code=p.product_code where l.level=1 and l.entry_type='accrual' group by l.referred_user_id)t where a.referred_user_id=t.referred_user_id;
update public.referral_settings set min_payout_minor=500000 where id=1;
create function public.ambassador_state_v42(u uuid) returns text language sql stable security definer
set search_path=pg_catalog,public,pg_temp set timezone='UTC' as $$
select case when ends>now() then 'active' when ends+interval '14 days'>now() then 'grace'
when ends+interval '90 days'>now() then 'paused' when ends is null then 'free' else 'inactive' end
from (select max(p.paid_at+make_interval(months=>o.months)) ends from public.purchases p join public.membership_offers o on o.code=p.product_code
 where p.owner_key='user:'||u and p.status='paid' and p.letter_id is null and p.paid_at<=now()) terms
$$;
create function public.ambassador_rate_v42(n bigint) returns int language sql immutable as $$
 select case when n>=250 then 2000 when n>=100 then 1700 when n>=60 then 1500 when n>=30 then 1300 when n>=15 then 1200 when n>=5 then 1100 else 1000 end
$$;
revoke all on function public.ambassador_state_v42(uuid),public.ambassador_rate_v42(bigint) from public,anon,authenticated;

create or replace function public.app_access_v28(p_owner text) returns jsonb language sql stable security definer
set search_path=pg_catalog,public,pg_temp set timezone='UTC' as $$
with term as (
 select p.id,o.title,o.letters,o.extras,p.paid_at+make_interval(months=>i) as started,
 p.paid_at+make_interval(months=>i+1) as refresh,p.paid_at+make_interval(months=>o.months) as ends
 from public.purchases p join public.membership_offers o on o.code=p.product_code
 cross join lateral generate_series(0,o.months-1) i
 where p.owner_key=p_owner and p.status='paid' and p.letter_id is null
 and p.paid_at+make_interval(months=>i)<=now() and p.paid_at+make_interval(months=>i+1)>now()
 order by p.paid_at desc limit 1)
select jsonb_build_object('purchased',exists(select 1 from public.purchases where owner_key=p_owner and status='paid'),
'plan',coalesce((select title from term),''),'purchase',(select id from term),'started',(select started from term),
'refresh',(select refresh from term),'ends',(select ends from term),
'letters',coalesce((select greatest(0,t.letters-count(*) filter(where u.letter_id is not null and u.addon_id is null)) from term t left join public.membership_uses u on u.purchase_id=t.id and u.period_start=t.started group by t.letters),0),
'extras',coalesce((select greatest(0,t.extras-count(u.addon_id)) from term t left join public.membership_uses u on u.purchase_id=t.id and u.period_start=t.started group by t.extras),0))
$$;
create or replace function public.trg_referral_purchase_commission()
returns trigger language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare
 term public.membership_offers%rowtype; buyers bigint; portion int; basis bigint;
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

    if new.funding_source<>'external' or new.letter_id is not null or new.paid_at is null then return new; end if;
    select * into term from public.membership_offers where code=new.product_code;
    if not found then return new; end if;
    select * into v_attr from public.referral_attributions where referred_user_id=v_uid for update;
    if not found or v_attr.months_used>=3 or
       (v_attr.commission_start is null and new.paid_at>v_attr.expires_at) or
       new.paid_at>=v_attr.commission_start+interval '3 months' then return new; end if;
    select * into v_amb from public.ambassadors where user_id=v_attr.referrer_user_id and status='active' for update;
    if not found or v_amb.user_id=v_uid or public.ambassador_state_v42(v_amb.user_id) not in ('active','grace') then return new; end if;
    if exists(select 1 from public.commission_ledger where event_key='direct:'||new.id) then return new; end if;
    select count(distinct referred_user_id) into buyers from public.commission_ledger
    where ambassador_user_id=v_amb.user_id and level=1 and entry_type='accrual' and status in ('pending','approved','available','paid') and referred_user_id<>v_uid;
    v_cfg.direct_bps:=case when term.title='Basic' then 1000 else public.ambassador_rate_v42(buyers+1) end;
    portion:=least(term.months,3-v_attr.months_used);
    basis:=new.amount_minor*portion/term.months;
    update public.referral_attributions set first_purchase_id=coalesce(first_purchase_id,new.id),
      commission_start=coalesce(commission_start,new.paid_at),months_used=months_used+portion where referred_user_id=v_uid;
    v_comm := (basis * v_cfg.direct_bps) / 10000;
    if v_comm > 0 then
      insert into public.commission_ledger(
        event_key, ambassador_user_id, referred_user_id, purchase_id,
        level, rate_bps, base_amount_minor, commission_minor, currency,
        entry_type, status, eligible_at
      ) values (
        'direct:' || new.id, v_amb.user_id, v_uid, new.id,
        1, v_cfg.direct_bps, basis, v_comm, new.currency,
        'accrual', 'pending', coalesce(new.paid_at, now()) + make_interval(days => v_cfg.hold_days)
      ) on conflict (event_key) do nothing;
    end if;

    -- Optional second-level override (disabled by default: override_bps = 0).
    if v_cfg.override_bps > 0 and v_amb.recruited_by is not null and v_amb.recruited_by <> v_uid then
      select * into v_recruiter from public.ambassadors
      where user_id = v_amb.recruited_by and status = 'active';
      if found and public.ambassador_state_v42(v_recruiter.user_id) in ('active','grace') then
        v_override := (basis * v_cfg.override_bps) / 10000;
        if v_override > 0 then
          insert into public.commission_ledger(
            event_key, ambassador_user_id, referred_user_id, purchase_id,
            level, rate_bps, base_amount_minor, commission_minor, currency,
            entry_type, status, eligible_at
          ) values (
            'override:' || new.id, v_recruiter.user_id, v_uid, new.id,
            2, v_cfg.override_bps, basis, v_override, new.currency,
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
create or replace function public.app_exchange_v23(p_user uuid,p_payload jsonb)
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
   where value->>'priceVersionId'=p_payload->>'price' and value->>'currency'=c and ((value->>'credits')::int>0 or value->>'code' like 'plan-%');
   if not found then return '{"error":"price_changed_conflict"}'; end if;
   perform 1 from public.commission_ledger where ambassador_user_id=p_user and currency=c and status in ('approved','available') for update;
   select coalesce(sum(commission_minor),0) - coalesce((select sum(amount_minor) from public.referral_payouts
     where ambassador_user_id=p_user and currency=c and status in ('requested','approved','paid')),0)
   into available from public.commission_ledger where ambassador_user_id=p_user and currency=c
   and entry_type in ('accrual','adjustment') and status in ('approved','available');
   if available<(item->>'amountMinor')::bigint then return '{"error":"insufficient_commission_balance"}'; end if;
   if item->>'code' like 'plan-%' then
    if public.ambassador_state_v42(p_user) in ('active','inactive') then return '{"error":"forbidden"}';end if;
    item:=item||jsonb_build_object('credits',1);
   elsif c='NGN' then
    item:=item||jsonb_build_object('credits',floor((item->>'credits')::numeric*1.2)::int,'bonusPercent',20);
   end if;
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
-- Convert the cleared, unreserved balance using the largest affordable live pack's unit price.
-- The expiry sweep rounds fractional credits up so even small balances retain value.
create function public.convert_expired_v42(u uuid) returns void language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare bal bigint; item jsonb; units bigint; pid uuid;
begin
 perform pg_advisory_xact_lock(hashtextextended('user:'||u,10));
 perform pg_advisory_xact_lock(hashtextextended('payout:'||u||':NGN',19));
 if public.ambassador_state_v42(u)<>'inactive' or not exists(select 1 from public.ambassadors where user_id=u and status='active' and accepted_terms_at is not null) then return; end if;
 perform 1 from public.commission_ledger where ambassador_user_id=u and currency='NGN' and status in ('approved','available') for update;
 select coalesce(sum(commission_minor),0)-coalesce((select sum(amount_minor) from public.referral_payouts where ambassador_user_id=u and currency='NGN' and status in ('requested','approved','paid')),0)
 into bal from public.commission_ledger where ambassador_user_id=u and currency='NGN' and entry_type in ('accrual','adjustment') and status in ('approved','available');
 if bal<=0 then return; end if;
 select value into item from jsonb_array_elements(public.app_catalogue_v9('NG')) where value->>'currency'='NGN'
 and value->>'code' not like 'plan-%' and (value->>'credits')::int>0 and (value->>'amountMinor')::bigint>0
 order by ((value->>'amountMinor')::bigint<=bal) desc,abs(bal-(value->>'amountMinor')::bigint) limit 1;
 if not found then return; end if;
 units:=ceil(bal::numeric*(item->>'credits')::int*1.2/(item->>'amountMinor')::bigint);
 insert into public.purchases(owner_key,product_code,template_key,amount_minor,currency,paystack_reference,idempotency_key,price_version_id,purchase_market,duration_days,credits,entitlement_snapshot,funding_source,status,paid_at)
 values('user:'||u,item->>'code','wax-seal',bal,'NGN','earnings-'||gen_random_uuid(),gen_random_uuid(),(item->>'priceVersionId')::uuid,'NG',(item->>'durationDays')::int,units,item||jsonb_build_object('credits',units,'amountMinor',bal,'expiryConversion',true),'earnings','paid',now()) returning id into pid;
 insert into public.commission_ledger(event_key,ambassador_user_id,purchase_id,commission_minor,currency,entry_type,status)
 values('expiry:'||pid,u,pid,-bal,'NGN','adjustment','available');
end $$;
revoke all on function public.convert_expired_v42(uuid) from public,anon,authenticated;
alter table public.purchases drop constraint purchases_credits_check,add constraint purchases_credits_check check(credits>=0 and (credits<=1000 or funding_source='earnings'));
alter function public.app_referrals_v19(text,jsonb) rename to referrals_before_v42;
revoke all on function public.referrals_before_v42(text,jsonb) from public,anon,authenticated,service_role;
create function public.app_referrals_v19(p_action text,p_payload jsonb) returns jsonb language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare u uuid; r jsonb; state text; t timestamptz;
begin
 if p_action='registered' then return jsonb_build_object('fresh',exists(select 1 from auth.users where id=(p_payload->>'userId')::uuid and created_at>=to_timestamp((p_payload->>'registrationStart')::bigint/1000.0) and created_at>now()-interval '1 hour')); end if;
 if p_action in ('enroll','summary','request_payout') then u:=(p_payload->>'userId')::uuid;state:=public.ambassador_state_v42(u);end if;
 if p_action='enroll' then
  if state<>'active' or p_payload->>'accepted' is distinct from 'true' then return '{"error":"forbidden"}';end if;
 elsif p_action='attribute' then
  u:=(p_payload->>'referredUserId')::uuid;
  t:=to_timestamp((p_payload->>'registrationStart')::bigint/1000.0);
  if t is null or t<now()-interval '1 hour' or not exists(select 1 from auth.users where id=u and created_at>=t and created_at<=now()) then return '{"error":"forbidden"}';end if;
  if not exists(select 1 from public.ambassadors where code=lower(trim(p_payload->>'code')) and public.ambassador_state_v42(user_id) in ('active','grace')) then return '{"error":"not_found"}';end if;
 elsif p_action='request_payout' then
  if state<>'active' then return '{"error":"forbidden"}';end if;
  if p_payload->>'currency'='NGN' and (p_payload->>'amountMinor')::bigint<500000 then return '{"error":"invalid_input"}';end if;
 elsif p_action='process_payout' and p_payload->>'status' in ('approved','paid') then
  select ambassador_user_id into u from public.referral_payouts where id=(p_payload->>'id')::uuid for update;
  if u is not null and public.ambassador_state_v42(u)<>'active' then return '{"error":"forbidden"}';end if;
 end if;
 r:=public.referrals_before_v42(p_action,p_payload);
 if r?'error' then return r;end if;
 if p_action='lookup_code' and public.ambassador_state_v42((r->>'userId')::uuid) not in ('active','grace') then return '{"error":"not_found"}';end if;
 if p_action='enroll' then update public.ambassadors set accepted_terms_at=coalesce(accepted_terms_at,now()) where user_id=u;
 elsif p_action='summary' then
  r:=r||jsonb_build_object('subscriptionState',state,'rateBps',public.ambassador_rate_v42(coalesce((r->>'eligibleBuyers')::bigint,0)),
  'acceptedTerms',exists(select 1 from public.ambassadors where user_id=u and accepted_terms_at is not null),
  'planEnd',(select max(p.paid_at+make_interval(months=>o.months)) from public.purchases p join public.membership_offers o on o.code=p.product_code where p.owner_key='user:'||u and p.status='paid' and p.letter_id is null));
 elsif p_action='mature' then
  for u in select a.user_id from public.ambassadors a where a.status='active' and a.accepted_terms_at is not null and public.ambassador_state_v42(a.user_id)='inactive' order by a.user_id loop
   perform public.convert_expired_v42(u);
  end loop;
 end if;
 return r;
end $$;
revoke all on function public.app_referrals_v19(text,jsonb) from public,anon,authenticated;
grant execute on function public.app_referrals_v19(text,jsonb) to service_role;
