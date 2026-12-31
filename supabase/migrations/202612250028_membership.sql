-- Purchases are immutable snapshots. Existing balances keep their original units.
create table public.membership_offers(
 code text primary key, title text not null, months int not null check(months in (1,12)),
 letters int not null, extras int not null, ngn bigint not null, usd bigint not null
);
insert into public.membership_offers values
('plan-basic-month','Basic',1,5,0,150000,100),
('plan-basic-year','Basic',12,5,0,1500000,600),
('plan-standard-month','Standard',1,15,3,700000,500),
('plan-standard-year','Standard',12,15,3,6000000,3600),
('plan-premium-month','Premium',1,25,6,1300000,1000),
('plan-premium-year','Premium',12,25,6,12000000,6400);
-- One non-spendable wallet order unit. Excluded from app credit sources below.
insert into public.products(code,template_key,amount_minor,currency,active,credits)
select code,'wax-seal',ngn,'NGN',true,1 from public.membership_offers;
insert into public.price_versions(price_book_id,product_code,amount_minor,duration_days,enabled,effective_from)
select b.id,o.code,case b.currency when 'NGN' then o.ngn else o.usd end,
 case o.months when 12 then 365 else 30 end,true,now()
from public.price_books b cross join public.membership_offers o
where b.active and ((b.market='NG' and b.currency='NGN') or b.currency='USD');
-- Only change the future pack sizes of Dearly's known one/five/fifteen-letter products.
update public.products set credits=credits*10 where (code,credits) in (('wax-single',1),('wax-five',5),('wax-fifteen',15));
create table public.membership_uses(
 purchase_id uuid not null references public.purchases(id),period_start timestamptz not null,
 letter_id uuid not null references public.letters(id),addon_id uuid unique references public.letter_addons(id),
 used_at timestamptz not null default now()
);
create unique index membership_letter on public.membership_uses(letter_id) where addon_id is null;
create index membership_period on public.membership_uses(purchase_id,period_start);
create table public.letter_debits(
 id uuid primary key default gen_random_uuid(),letter_id uuid not null references public.letters(id),
 purchase_id uuid references public.purchases(id),award_id uuid references public.point_awards(id),
 units integer not null check(units between 1 and 10),used_at timestamptz not null default now(),
 check(num_nonnulls(purchase_id,award_id)=1)
);
create index letter_debits_purchase on public.letter_debits(purchase_id);
create index letter_debits_award on public.letter_debits(award_id);
alter table public.membership_offers enable row level security;
alter table public.membership_uses enable row level security;
alter table public.letter_debits enable row level security;
revoke all on public.membership_offers,public.membership_uses,public.letter_debits from public,anon,authenticated;
grant select on public.membership_offers,public.membership_uses,public.letter_debits to service_role;
alter table public.letter_addons drop constraint letter_addons_credits_spent_check,
 add constraint letter_addons_credits_spent_check check(credits_spent>=0);
create function public.app_access_v28(p_owner text) returns jsonb language sql stable security definer
set search_path=pg_catalog,public,pg_temp set timezone='UTC' as $$
with term as (
 select p.id,o.title,o.letters,o.extras,p.paid_at+make_interval(months=>i) as started,
 p.paid_at+make_interval(months=>i+1) as refresh,p.paid_at+make_interval(months=>o.months) as ends
 from public.purchases p join public.membership_offers o on o.code=p.product_code
 cross join lateral generate_series(0,o.months-1) i
 where p.owner_key=p_owner and p.status='paid' and p.funding_source='external' and p.letter_id is null
 and p.paid_at+make_interval(months=>i)<=now() and p.paid_at+make_interval(months=>i+1)>now()
 order by p.paid_at desc limit 1)
select jsonb_build_object('purchased',exists(select 1 from public.purchases where owner_key=p_owner and status='paid'),
'plan',coalesce((select title from term),''),'purchase',(select id from term),'started',(select started from term),
'refresh',(select refresh from term),'ends',(select ends from term),
'letters',coalesce((select greatest(0,t.letters-count(*) filter(where u.letter_id is not null and u.addon_id is null)) from term t left join public.membership_uses u on u.purchase_id=t.id and u.period_start=t.started group by t.letters),0),
'extras',coalesce((select greatest(0,t.extras-count(u.addon_id)) from term t left join public.membership_uses u on u.purchase_id=t.id and u.period_start=t.started group by t.extras),0))
$$;
create function public.app_publish_v28(p_owner text,p_id uuid,p_hash text,p_free_duration_seconds integer,p_trial_limit integer,p_trial_owner text,p_paid_only boolean,p_allow_debit boolean)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare v jsonb; a jsonb; l public.letters%rowtype; uid uuid:=public.app_owner_user_v4(p_owner);
 pol public.letter_policy_versions%rowtype; src record; needed int:=10; take int; expiry timestamptz; use_plan boolean; total int;
begin
 if p_owner is null or p_hash is null or p_hash!~'^[a-f0-9]{64}$' then return '{"error":"invalid_input"}';end if;
 if p_paid_only and uid is null then return '{"error":"sign_in_required"}';end if;
 -- v7 authenticates ownership, binds the guest quota and locks the letter.
 v:=public.app_publish_letter_v7(p_owner,p_id,p_hash,259200,case when p_paid_only then 0 else least(p_trial_limit,case when uid is null then 2 else 1 end) end,p_trial_owner);
 if not(v?'error') then
   if uid is null then update public.letters set expires_at=now()+interval '72 hours' where id=p_id;return jsonb_build_object('expiresAt',now()+interval '72 hours');end if;
   return v;
 end if;
 if v->>'error' not in ('trial_limit_reached','premium_required') then return v;end if;
 select * into l from public.letters where id=p_id and status='draft' and (creator_user_id=uid or (uid is null and creator_guest_id=p_owner)) for update;
 if not found then return '{"error":"invalid_state"}';end if;
 select * into pol from public.letter_policy_versions where effective_from<=now() order by effective_from desc,version desc limit 1;
 if not found or length(l.message_text)>pol.max_chars then return '{"error":"message_too_long"}';end if;
 a:=public.app_access_v28(p_owner);
 use_plan:=not p_paid_only and (a->>'letters')::int>0;
 if use_plan then
   perform 1 from public.purchases where id=(a->>'purchase')::uuid and status='paid' for update;
   if not found then return '{"error":"trial_limit_reached"}';end if;
   insert into public.membership_uses(purchase_id,period_start,letter_id) values((a->>'purchase')::uuid,(a->>'started')::timestamptz,p_id);
 else
   if p_allow_debit is not true then return '{"error":"trial_limit_reached"}';end if;
   perform 1 from public.purchases where owner_key=p_owner and status='paid' order by id for update;
   select coalesce(sum(balance),0) into total from public.point_sources(p_owner) where balance>0 and (not p_paid_only or pack is not null);
   if total<10 then return '{"error":"trial_limit_reached"}';end if;
   for src in select * from public.point_sources(p_owner) where balance>0 and (not p_paid_only or pack is not null) order by expiry nulls last,paid,pack,award loop
    take:=least(needed,src.balance);
    insert into public.letter_debits(letter_id,purchase_id,award_id,units) values(p_id,src.pack,src.award,take);
    needed:=needed-take;exit when needed=0;
   end loop;
   if needed<>0 then raise exception 'concurrent credit change';end if;
 end if;
 expiry:=case when uid is null then now()+interval '72 hours' else null end;
 insert into public.letter_access_tokens(letter_id,token_hash) values(p_id,p_hash);
 update public.letters set status='published',published_at=now(),expires_at=expiry,policy_version_id=pol.id,updated_at=now(),
 free_link_duration_seconds=case when uid is null and l.template_key='wax-seal' then 259200 else null end where id=p_id;
 delete from public.free_trial_publications where letter_id=p_id;
 perform public.app_record_letter_status_v2(p_id,'published');
 return jsonb_build_object('expiresAt',expiry);
end $$;
revoke execute on function public.app_access_v28(text),public.app_publish_v28(text,uuid,text,integer,integer,text,boolean,boolean) from public,anon,authenticated;
grant execute on function public.app_access_v28(text),public.app_publish_v28(text,uuid,text,integer,integer,text,boolean,boolean) to service_role;
create or replace function public.point_sources(p_owner text)
returns table(pack uuid, award uuid, balance bigint, expiry timestamptz, paid timestamptz, days int)
language sql stable security definer set search_path=pg_catalog,public,pg_temp as $$
  select
    null::uuid,
    a.id,
    a.points - (select coalesce(sum(units),0) from public.letter_debits where award_id=a.id)
      - (select count(*) from public.point_uses where award_id = a.id)
      - (select count(*) from public.addon_uses where award_id = a.id)
      - (select coalesce(sum(credits_spent), 0) from public.reveal_unlocks where award_id = a.id),
    a.expires_at,
    null::timestamptz,
    7
  from public.point_awards a
  where a.owner_key = p_owner and a.expires_at > now()
  union all
  select
    p.id,
    null::uuid,
    p.credits - (select coalesce(sum(units),0) from public.letter_debits where purchase_id=p.id)
      - (select count(*) from public.credit_spend where purchase_id = p.id)
      - (select count(*) from public.point_uses where purchase_id = p.id)
      - (select count(*) from public.addon_uses where purchase_id = p.id)
      - (select coalesce(sum(credits_spent), 0) from public.reveal_unlocks where purchase_id = p.id),
    null::timestamptz,
    p.paid_at,
    p.duration_days
  from public.purchases p
  where p.owner_key = p_owner and p.status = 'paid' and p.credits > 0 and not exists(select 1 from public.membership_offers where code=p.product_code)
$$;

create or replace function public.app_wallet_v13(p_owner text) returns jsonb
language sql stable security definer set search_path=pg_catalog,public,pg_temp as $$
 with sources as (select * from public.point_sources(p_owner) where balance>0),
 packs as (select id,credits,paid_at,status,updated_at from public.purchases where owner_key=p_owner and credits>0 and product_code not in(select code from public.membership_offers) and paid_at is not null),
 awards as (select * from public.point_awards where owner_key=p_owner),
 uses as (select used_at as stamp,'letter' as kind,purchase_id,award_id from public.letter_debits cross join lateral generate_series(1,units) n where purchase_id in(select id from packs) or award_id in(select id from awards)
 union all select used_at,'addon',purchase_id,award_id from public.addon_uses where purchase_id in(select id from packs) or award_id in(select id from awards)
 union all select unlocked_at,'experience',purchase_id,award_id from public.reveal_unlocks cross join lateral generate_series(1,credits_spent) n where purchase_id in(select id from packs) or award_id in(select id from awards)
 union all select used_at as stamp,kind,purchase_id,award_id from public.point_uses where purchase_id in(select id from packs) or award_id in(select id from awards)
   union all select used_at,'letter',purchase_id,null::uuid from public.credit_spend where purchase_id in(select id from packs)),
 activity as (
 select paid_at as stamp,'purchase' as kind,credits as delta from packs
 union all select created_at,'bonus',points from awards
 union all select stamp,kind,-1 from uses
 union all select expires_at,'expired',(select count(*) from uses where award_id=a.id)-points from awards a where expires_at<=now()
 union all select updated_at,status,(select count(*) from uses where purchase_id=p.id)-credits from packs p
   where status in ('refunded','disputed','reversed') order by stamp desc limit 30
 )
 select jsonb_build_object('points',coalesce(sum(balance),0),'bonus',coalesce(sum(balance) filter(where award is not null),0),
   'awards',coalesce(jsonb_agg(jsonb_build_object('balance',balance,'expiry',expiry) order by expiry) filter(where award is not null),'[]'),
   'history',coalesce((select jsonb_agg(jsonb_build_object('date',stamp,'kind',kind,'delta',delta) order by stamp desc) from activity),'[]'),
   'pending',(select jsonb_build_object('reference',paystack_reference,'points',credits,'price',price_version_id)
     from public.purchases where owner_key=p_owner and letter_id is null and status='pending')) from sources
$$;

create or replace function public.app_addons_v20(p_action text, p_payload jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare
  v_owner text := coalesce(p_payload->>'owner','');
  v_uid uuid := public.app_owner_user_v4(v_owner);
  v_letter_id uuid;
  v_addon_code text := lower(trim(coalesce(p_payload->>'code','')));
  v_cat public.addon_catalogue%rowtype;
  v_meta jsonb := coalesce(p_payload->'metadata', '{}'::jsonb);
  v_active_count int := 0;
  v_total_bal bigint := 0;
  v_addon_id uuid;
  v_access jsonb; v_included boolean:=false; v_remaining int;
  v_take int;
  v_src record;
  v_i int;
  v_admin uuid;
  v_rows jsonb;
begin
  if p_action = 'catalogue' then
    select coalesce(jsonb_agg(row_to_json(t) order by sort_order, code), '[]'::jsonb)
    into v_rows
    from (
      select code, name, description, category, credit_cost as "creditCost",
             illustrative_usd_cents as "illustrativeUsdCents",
             max_per_letter as "maxPerLetter",
             requires_media_storage as "requiresMediaStorage",
             active, sort_order
      from public.addon_catalogue
      where active
    ) t;
    return jsonb_build_object('items', v_rows);
  end if;

  if p_action = 'list_for_letter' then
    if v_uid is null or not public.app_active_account_v4(v_uid) then
      return '{"error":"sign_in_required"}';
    end if;
    v_letter_id := (p_payload->>'letterId')::uuid;
    if not exists(select 1 from public.letters where id = v_letter_id and creator_user_id = v_uid) then
      return '{"error":"not_found"}';
    end if;
    select coalesce(jsonb_agg(row_to_json(t) order by "createdAt" desc), '[]'::jsonb)
    into v_rows
    from (
      select la.id, la.addon_code as code, c.name, c.category,
             la.credits_spent as "creditsSpent", la.metadata, la.status,
             la.created_at as "createdAt"
      from public.letter_addons la
      join public.addon_catalogue c on c.code = la.addon_code
      where la.letter_id = v_letter_id and la.status = 'active'
    ) t;
    return jsonb_build_object('items', v_rows);
  end if;

  if p_action in ('attach_with_points','update_payload') and v_addon_code in ('voice-note','licensed-music','video-message','extra-photo-pack') then return '{"error":"product_unavailable"}'; end if;
  if p_action = 'attach_with_points' then
    if v_uid is null or not public.app_active_account_v4(v_uid) then
      return '{"error":"sign_in_required"}';
    end if;
    v_letter_id := (p_payload->>'letterId')::uuid;
    perform public.app_lock_guest_v4(v_owner);
    if not exists(
      select 1 from public.letters
      where id = v_letter_id and creator_user_id = v_uid and status <> 'deleted'
    ) then
      return '{"error":"not_found"}';
    end if;
    select * into v_cat from public.addon_catalogue where code = v_addon_code and active;
    if not found then return '{"error":"product_unavailable"}'; end if;

    select count(*) into v_active_count
    from public.letter_addons
    where letter_id = v_letter_id and addon_code = v_addon_code and status = 'active';
    if v_active_count >= v_cat.max_per_letter then
      return '{"error":"already_entitled"}';
    end if;

    v_access:=public.app_access_v28(v_owner);
    if (v_access->>'extras')::int>0 then
      perform 1 from public.purchases where id=(v_access->>'purchase')::uuid and status='paid' for update;
      if found then v_included:=true; v_cat.credit_cost:=0;end if;
    end if;
    select coalesce(sum(balance), 0) into v_total_bal
    from public.point_sources(v_owner) where balance > 0;
    if v_total_bal < v_cat.credit_cost then
      return '{"error":"trial_limit_reached"}';
    end if;

    insert into public.letter_addons(letter_id, addon_code, owner_key, credits_spent, metadata)
    values (v_letter_id, v_addon_code, v_owner, v_cat.credit_cost, v_meta)
    returning id into v_addon_id;

    if v_included then
      insert into public.membership_uses(purchase_id,period_start,letter_id,addon_id) values((v_access->>'purchase')::uuid,(v_access->>'started')::timestamptz,v_letter_id,v_addon_id);
    end if;
    -- Spend promo points (earliest expiry) first, then oldest purchased packs (FIFO).
    v_remaining := v_cat.credit_cost;
    for v_src in
      select * from public.point_sources(v_owner)
      where balance > 0
      order by expiry nulls last, paid, pack, award
    loop
      exit when v_remaining <= 0;
      if v_src.pack is not null then
        perform 1 from public.purchases where id = v_src.pack and status = 'paid' for update;
        if not found then continue; end if;
      end if;
      v_take := least(v_remaining, v_src.balance::int);
      for v_i in 1..v_take loop
        insert into public.addon_uses(letter_addon_id, letter_id, purchase_id, award_id)
        values (v_addon_id, v_letter_id, v_src.pack, v_src.award);
      end loop;
      v_remaining := v_remaining - v_take;
    end loop;

    if v_remaining > 0 then
      raise exception 'Insufficient concurrent balance';
    end if;

    return jsonb_build_object(
      'id', v_addon_id,
      'code', v_addon_code,
      'creditsSpent', v_cat.credit_cost,
      'status', 'active'
    );
  end if;

  if p_action = 'update_payload' then
    if v_uid is null or not public.app_active_account_v4(v_uid) then
      return '{"error":"sign_in_required"}';
    end if;
    v_addon_id := (p_payload->>'id')::uuid;
    update public.letter_addons la
    set metadata = v_meta, updated_at = now()
    from public.letters l
    where la.id = v_addon_id
      and la.letter_id = l.id
      and l.creator_user_id = v_uid
      and la.status = 'active'
    returning la.id into v_addon_id;
    if v_addon_id is null then return '{"error":"not_found"}'; end if;
    return jsonb_build_object('ok', true, 'id', v_addon_id);
  end if;

  if p_action = 'revoke' then
    if v_uid is null or not public.app_active_account_v4(v_uid) then
      return '{"error":"sign_in_required"}';
    end if;
    v_addon_id := (p_payload->>'id')::uuid;
    update public.letter_addons la
    set status = 'revoked', updated_at = now()
    from public.letters l
    where la.id = v_addon_id
      and la.letter_id = l.id
      and l.creator_user_id = v_uid
      and la.status = 'active'
    returning la.id into v_addon_id;
    if v_addon_id is null then return '{"error":"not_found"}'; end if;
    return jsonb_build_object('ok', true, 'id', v_addon_id);
  end if;

  if p_action = 'admin_upsert' then
    v_admin := (p_payload->>'admin')::uuid;
    if v_admin is null or not exists(
      select 1 from public.admin_roles where user_id = v_admin and role in ('super_admin','pricing_admin')
    ) then
      return '{"error":"admin_required"}';
    end if;
    if v_addon_code !~ '^[a-z0-9][a-z0-9-]{2,40}$' then
      return '{"error":"invalid_input"}';
    end if;
    insert into public.addon_catalogue(
      code, name, description, category, credit_cost, illustrative_usd_cents,
      max_per_letter, requires_media_storage, active, updated_at
    ) values (
      v_addon_code,
      left(trim(coalesce(p_payload->>'name', v_addon_code)), 80),
      left(trim(coalesce(p_payload->>'description', '')), 240),
      coalesce(p_payload->>'category', 'presentation'),
      (p_payload->>'creditCost')::int,
      coalesce((p_payload->>'illustrativeUsdCents')::int, 100),
      coalesce((p_payload->>'maxPerLetter')::int, 1),
      coalesce((p_payload->>'requiresMediaStorage')::boolean, false),
      coalesce((p_payload->>'active')::boolean, true),
      now()
    ) on conflict (code) do update set
      credit_cost = excluded.credit_cost,
      illustrative_usd_cents = excluded.illustrative_usd_cents,
      max_per_letter = excluded.max_per_letter,
      active = excluded.active,
      updated_at = now();
    insert into public.admin_audit_logs(admin_user_id, action, target_type, target_id, metadata)
    values (v_admin, 'addon_upsert', 'addon_catalogue', v_admin,
      jsonb_build_object('code', v_addon_code, 'creditCost', (p_payload->>'creditCost')::int));
    return jsonb_build_object('ok', true, 'code', v_addon_code);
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
    if v_key='cover-only' then
      update public.letters set reveal_config=v_cfg, updated_at=now() where id=v_letter_id and status='draft'
       and (creator_user_id=v_uid or (v_uid is null and creator_guest_id=v_owner));
      if not found then return '{"error":"not_found"}'; end if;
      return '{"ok":true,"creditCost":0,"revealKey":"cover-only"}';
    end if;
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

    perform public.app_lock_guest_v4(v_owner);
    if v_rev.tier='signature' and (public.app_access_v28(v_owner)->>'letters')::int>0 then v_rev.credit_cost:=0;end if;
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

create or replace function public.app_management_v27(p_admin uuid,p_payload jsonb)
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
 if op='experience' then
   select to_jsonb(r) into prior from public.reveal_catalogue r where key=p_payload->>'key' for update;
   if prior is null then return '{"error":"invalid_input"}'; end if;
   update public.reveal_catalogue set tier=p_payload->>'tier',credit_cost=case when p_payload->>'tier'='classic' then 0 else greatest(1,(p_payload->>'cost')::int) end where key=p_payload->>'key';
 elsif op='addon' then
   select to_jsonb(r) into prior from public.addon_catalogue r where code=p_payload->>'code' for update;
   if prior is null then return '{"error":"invalid_input"}'; end if;
   update public.addon_catalogue set credit_cost=(p_payload->>'cost')::int,updated_at=now() where code=p_payload->>'code';
 elsif op='rule' then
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
 if op in ('experience','addon','rule','commission','asset','budget','challenge') then
   insert into public.admin_audit_logs(admin_user_id,action,target_type,target_id,metadata)
   values(p_admin,'change_'||op,op,coalesce(target,p_admin),jsonb_build_object('before',prior,'after',p_payload));
 end if;
 if op in ('experience','addon','rule','commission','controls','challenge') then
 return jsonb_build_object('experiences',(select jsonb_agg(t order by name) from (select key,name,tier,credit_cost from public.reveal_catalogue)t),'addons',(select jsonb_agg(t order by name) from (select code,name,credit_cost from public.addon_catalogue)t),'rules',(select jsonb_agg(r order by event_code) from public.reward_rules r),
 'challenges',(select jsonb_agg(ch order by code) from public.challenges ch), 'rates',(select to_jsonb(r) from public.referral_settings r where id=1),
 'audit',coalesce((select jsonb_agg(t) from (select created_at,admin_user_id as actor,action,target_type,target_id as target from public.admin_audit_logs where created_at>=first_day and created_at<last_day+1 order by created_at desc limit 100)t),'[]'));
 end if;
 with expenses as (
 select coalesce(sum(amount_minor) filter(where kind='opex'),0) opex,coalesce(sum(amount_minor) filter(where kind='cost'),0) direct,coalesce(sum(amount_minor) filter(where kind='capex'),0) capex from public.finance_expenses where currency=c and incurred between first_day and last_day
 ), orders as (
 select count(*) as paid_orders,coalesce(sum(amount_minor),0) sales,coalesce(sum(amount_minor) filter(where credits=0 or product_code in(select code from public.membership_offers)),0) direct_sales
 from public.purchases where currency=c and funding_source='external' and status='paid' and paid_at>=first_day and paid_at<last_day+1
 ), uses as (
 select purchase_id,used_at,units from public.letter_debits union all select purchase_id,used_at,1 from public.credit_spend union all select purchase_id,used_at,1 from public.point_uses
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
   select p.*, case when credits=0 or product_code in(select code from public.membership_offers) then amount_minor else
     floor(amount_minor::numeric*least(credits,
      (select count(*) from public.credit_spend where purchase_id=p.id)+
      (select count(*) from public.point_uses where purchase_id=p.id)+
      (select coalesce(sum(units),0) from public.letter_debits where purchase_id=p.id)+(select count(*) from public.addon_uses where purchase_id=p.id)+(select coalesce(sum(credits_spent),0) from public.reveal_unlocks where purchase_id=p.id))/credits) end earned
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

notify pgrst, 'reload schema';
