-- Privacy-minimized fraud, anomaly detection and device-farming checks.
-- Stores only HMAC-SHA256 digests (no raw IPs, emails, user-agents or cookies).

create table public.risk_signals (
  id uuid primary key default gen_random_uuid(),
  event_type text not null check (event_type in (
    'guest_create','account_register','account_login','account_claim',
    'letter_publish','trial_exhausted','payment_init','reaction','report',
    'referral_click','referral_attribute','reward_claim'
  )),
  actor_key text not null,
  device_hash text,
  ip_hash text,
  subnet_hash text,
  ua_hash text,
  email_hash text,
  target_key text,
  created_at timestamptz not null default now()
);
create index risk_signals_device_time on public.risk_signals(device_hash, created_at desc) where device_hash is not null;
create index risk_signals_ip_time on public.risk_signals(ip_hash, created_at desc) where ip_hash is not null;
create index risk_signals_subnet_ua_time on public.risk_signals(subnet_hash, ua_hash, created_at desc) where subnet_hash is not null and ua_hash is not null;
create index risk_signals_actor_time on public.risk_signals(actor_key, event_type, created_at desc);
create index risk_signals_email_time on public.risk_signals(email_hash, created_at desc) where email_hash is not null;
create index risk_signals_time on public.risk_signals(created_at desc);

create table public.risk_events (
  id uuid primary key default gen_random_uuid(),
  rule_code text not null,
  severity text not null check (severity in ('low','medium','high','critical')),
  decision text not null check (decision in ('allow','flag','challenge','block')),
  event_type text not null,
  actor_key text not null,
  device_hash text,
  ip_hash text,
  status text not null default 'open' check (status in ('open','resolved','dismissed')),
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id) on delete set null
);
create index risk_events_status_time on public.risk_events(status, created_at desc);
create index risk_events_actor_time on public.risk_events(actor_key, created_at desc);
create index risk_events_rule_time on public.risk_events(rule_code, created_at desc);

-- Tracks referral links solely for collusion / reciprocal-ring / burst checks.
-- Safe to populate when referral attribution is enabled; holds no payouts or PII.
create table public.risk_referral_links (
  referred_actor text primary key,
  referrer_actor text not null,
  device_hash text,
  ip_hash text,
  email_hash text,
  created_at timestamptz not null default now(),
  check (referred_actor <> referrer_actor)
);
create index risk_referral_referrer on public.risk_referral_links(referrer_actor, created_at desc);
create index risk_referral_pair on public.risk_referral_links(referrer_actor, referred_actor);

alter table public.risk_signals enable row level security;
alter table public.risk_events enable row level security;
alter table public.risk_referral_links enable row level security;
revoke all on public.risk_signals, public.risk_events, public.risk_referral_links from public, anon, authenticated;
grant select, insert, update, delete on public.risk_signals, public.risk_events, public.risk_referral_links to service_role;

create function public.app_risk_v18(p_action text, p_payload jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare
  v_event text := p_payload->>'eventType';
  v_actor text := left(coalesce(p_payload->>'actorKey',''), 128);
  v_device text := nullif(left(coalesce(p_payload->>'deviceHash',''), 64), '');
  v_ip text := nullif(left(coalesce(p_payload->>'ipHash',''), 64), '');
  v_subnet text := nullif(left(coalesce(p_payload->>'subnetHash',''), 64), '');
  v_ua text := nullif(left(coalesce(p_payload->>'uaHash',''), 64), '');
  v_email text := nullif(left(coalesce(p_payload->>'emailHash',''), 64), '');
  v_target text := nullif(left(coalesce(p_payload->>'targetKey',''), 128), '');
  v_enforce boolean := coalesce((p_payload->>'enforce')::boolean, true);
  v_decision text := 'allow';
  v_severity text := 'low';
  v_rules text[] := array[]::text[];
  v_counts jsonb := '{}'::jsonb;
  v_dev_actors int := 0;
  v_ip_actors int := 0;
  v_sub_actors int := 0;
  v_ip_churn int := 0;
  v_email_actors int := 0;
  v_trial_exhaust int := 0;
  v_pay_actors int := 0;
  v_ref_burst int := 0;
  v_risk_id uuid;
  v_admin uuid;
  v_days int;
  v_since timestamptz;
  v_rows jsonb;
begin
  if p_action = 'evaluate' then
    if v_actor = '' or v_event is null or v_event not in (
      'guest_create','account_register','account_login','account_claim',
      'letter_publish','trial_exhausted','payment_init','reaction','report',
      'referral_click','referral_attribute','reward_claim'
    ) then
      return '{"error":"invalid_input"}';
    end if;

    insert into public.risk_signals(
      event_type, actor_key, device_hash, ip_hash, subnet_hash, ua_hash, email_hash, target_key
    ) values (
      v_event, v_actor, v_device, v_ip, v_subnet, v_ua, v_email, v_target
    );

    -- 1. Device farming: distinct actors sharing the same signed device cookie in 24h.
    if v_device is not null then
      select count(distinct actor_key) into v_dev_actors
      from public.risk_signals
      where device_hash = v_device
        and created_at > now() - interval '24 hours';
      v_counts := v_counts || jsonb_build_object('deviceActors24h', v_dev_actors);
      if v_dev_actors >= 6 then
        v_rules := array_append(v_rules, 'device_farm_block');
        v_severity := 'high';
        v_decision := 'block';
      elsif v_dev_actors >= 4 then
        v_rules := array_append(v_rules, 'device_multi_account');
        if v_severity = 'low' then v_severity := 'medium'; end if;
        if v_decision = 'allow' then v_decision := 'challenge'; end if;
      end if;
    end if;

    -- 2. IP farming: distinct actors sharing the same trusted IP in 24h.
    if v_ip is not null then
      select count(distinct actor_key) into v_ip_actors
      from public.risk_signals
      where ip_hash = v_ip
        and event_type in ('guest_create','account_register','letter_publish','trial_exhausted','reward_claim')
        and created_at > now() - interval '24 hours';
      v_counts := v_counts || jsonb_build_object('ipActors24h', v_ip_actors);
      if v_ip_actors >= 15 then
        v_rules := array_append(v_rules, 'ip_farm_block');
        v_severity := 'high';
        v_decision := 'block';
      elsif v_ip_actors >= 8 then
        v_rules := array_append(v_rules, 'ip_multi_account');
        if v_severity = 'low' then v_severity := 'medium'; end if;
        if v_decision = 'allow' then v_decision := 'challenge'; end if;
      end if;
    end if;

    -- 3. Cookie-wipe / incognito farming: distinct actors on same subnet+UA in 1h.
    if v_subnet is not null and v_ua is not null then
      select count(distinct actor_key) into v_sub_actors
      from public.risk_signals
      where subnet_hash = v_subnet
        and ua_hash = v_ua
        and event_type in ('guest_create','account_register','letter_publish','trial_exhausted','reward_claim')
        and created_at > now() - interval '1 hour';
      v_counts := v_counts || jsonb_build_object('subnetUaActors1h', v_sub_actors);
      if v_sub_actors >= 10 then
        v_rules := array_append(v_rules, 'cookie_wipe_farm');
        v_severity := 'high';
        v_decision := 'block';
      elsif v_sub_actors >= 5 then
        v_rules := array_append(v_rules, 'subnet_ua_burst');
        if v_severity = 'low' then v_severity := 'medium'; end if;
        if v_decision = 'allow' then v_decision := 'flag'; end if;
      end if;
    end if;

    -- 4. Guest identity churn: creating too many fresh guests on one IP in 10m.
    if v_event = 'guest_create' and v_ip is not null then
      select count(distinct actor_key) into v_ip_churn
      from public.risk_signals
      where event_type = 'guest_create'
        and ip_hash = v_ip
        and created_at > now() - interval '10 minutes';
      v_counts := v_counts || jsonb_build_object('guestChurn10m', v_ip_churn);
      if v_ip_churn >= 8 then
        v_rules := array_append(v_rules, 'guest_churn_block');
        v_severity := 'high';
        v_decision := 'block';
      elsif v_ip_churn >= 4 then
        v_rules := array_append(v_rules, 'guest_churn_burst');
        if v_severity = 'low' then v_severity := 'medium'; end if;
        if v_decision = 'allow' then v_decision := 'challenge'; end if;
      end if;
    end if;

    -- 5. Email alias farming: distinct accounts registering with same canonical email hash.
    if v_email is not null and v_event in ('account_register','referral_attribute','reward_claim') then
      select count(distinct actor_key) into v_email_actors
      from public.risk_signals
      where email_hash = v_email
        and event_type in ('account_register','referral_attribute','reward_claim')
        and created_at > now() - interval '30 days';
      v_counts := v_counts || jsonb_build_object('emailAliasActors30d', v_email_actors);
      if v_email_actors >= 2 then
        v_rules := array_append(v_rules, 'email_alias_duplicate');
        v_severity := 'high';
        if v_event in ('referral_attribute','reward_claim') then
          v_decision := 'block';
        elsif v_decision = 'allow' then
          v_decision := 'flag';
        end if;
      end if;
    end if;

    -- 6. Repeated free-trial exhaustions from the same device in 24h.
    if v_event = 'trial_exhausted' and v_device is not null then
      select count(distinct actor_key) into v_trial_exhaust
      from public.risk_signals
      where event_type = 'trial_exhausted'
        and device_hash = v_device
        and created_at > now() - interval '24 hours';
      v_counts := v_counts || jsonb_build_object('trialExhaustionsDevice24h', v_trial_exhaust);
      if v_trial_exhaust >= 3 then
        v_rules := array_append(v_rules, 'trial_farm_device');
        v_severity := 'high';
        v_decision := 'block';
      end if;
    end if;

    -- 7. Payment init fan-out across distinct accounts on the same device or IP in 1h.
    if v_event = 'payment_init' then
      if v_device is not null then
        select count(distinct actor_key) into v_pay_actors
        from public.risk_signals
        where event_type = 'payment_init'
          and device_hash = v_device
          and created_at > now() - interval '1 hour';
      elsif v_ip is not null then
        select count(distinct actor_key) into v_pay_actors
        from public.risk_signals
        where event_type = 'payment_init'
          and ip_hash = v_ip
          and created_at > now() - interval '1 hour';
      end if;
      v_counts := v_counts || jsonb_build_object('paymentActors1h', v_pay_actors);
      if v_pay_actors >= 5 then
        v_rules := array_append(v_rules, 'payment_velocity_accounts');
        v_severity := 'high';
        v_decision := 'challenge';
      elsif v_pay_actors >= 3 then
        v_rules := array_append(v_rules, 'payment_multi_account');
        if v_severity = 'low' then v_severity := 'medium'; end if;
        if v_decision = 'allow' then v_decision := 'flag'; end if;
      end if;
    end if;

    -- 8. Referral self-referral, shared-device/IP/email, reciprocal ring & burst checks.
    if v_event = 'referral_attribute' and v_target is not null then
      if v_target = v_actor then
        v_rules := array_append(v_rules, 'self_referral_actor');
        v_severity := 'critical';
        v_decision := 'block';
      end if;

      if v_device is not null and exists(
        select 1 from public.risk_signals
        where actor_key = v_target and device_hash = v_device
          and created_at > now() - interval '30 days'
      ) then
        v_rules := array_append(v_rules, 'self_referral_shared_device');
        v_severity := 'high';
        v_decision := 'block';
      end if;

      if v_ip is not null and exists(
        select 1 from public.risk_signals
        where actor_key = v_target and ip_hash = v_ip
          and created_at > now() - interval '7 days'
      ) then
        v_rules := array_append(v_rules, 'referral_shared_ip');
        if v_severity in ('low','medium') then v_severity := 'high'; end if;
        if v_decision <> 'block' then v_decision := 'flag'; end if;
      end if;

      if v_email is not null and exists(
        select 1 from public.risk_signals
        where actor_key = v_target and email_hash = v_email
      ) then
        v_rules := array_append(v_rules, 'self_referral_email_alias');
        v_severity := 'critical';
        v_decision := 'block';
      end if;

      if exists(
        select 1 from public.risk_referral_links
        where referred_actor = v_target and referrer_actor = v_actor
      ) then
        v_rules := array_append(v_rules, 'referral_reciprocal_ring');
        v_severity := 'high';
        v_decision := 'block';
      end if;

      select count(*) into v_ref_burst
      from public.risk_referral_links
      where referrer_actor = v_target
        and created_at > now() - interval '1 hour';
      v_counts := v_counts || jsonb_build_object('referrerBurst1h', v_ref_burst);
      if v_ref_burst >= 20 then
        v_rules := array_append(v_rules, 'referral_signup_burst');
        if v_severity = 'low' then v_severity := 'medium'; end if;
        if v_decision = 'allow' then v_decision := 'flag'; end if;
      end if;

      if v_decision <> 'block' and v_target <> v_actor then
        insert into public.risk_referral_links(referred_actor, referrer_actor, device_hash, ip_hash, email_hash)
        values (v_actor, v_target, v_device, v_ip, v_email)
        on conflict (referred_actor) do nothing;
      end if;
    end if;

    if array_length(v_rules, 1) > 0 then
      insert into public.risk_events(
        rule_code, severity, decision, event_type, actor_key, device_hash, ip_hash, details
      ) values (
        v_rules[1], v_severity, v_decision, v_event, v_actor, v_device, v_ip,
        jsonb_build_object('rules', to_jsonb(v_rules), 'counts', v_counts, 'enforced', v_enforce)
      ) returning id into v_risk_id;
    end if;

    return jsonb_build_object(
      'decision', case when v_enforce then v_decision else 'allow' end,
      'rawDecision', v_decision,
      'severity', v_severity,
      'rules', to_jsonb(v_rules),
      'eventId', v_risk_id
    );
  end if;

  if p_action = 'cleanup' then
    -- Retain risk signals for 30 days (sufficient for device/alias windows).
    -- Retain resolved risk events for 180 days for auditability.
    with d1 as (
      delete from public.risk_signals
      where id in (
        select id from public.risk_signals
        where created_at < now() - interval '30 days'
        order by created_at limit 2000
      ) returning 1
    ), d2 as (
      delete from public.risk_events
      where id in (
        select id from public.risk_events
        where status <> 'open' and created_at < now() - interval '180 days'
        order by created_at limit 500
      ) returning 1
    )
    select jsonb_build_object(
      'signalsDeleted', (select count(*) from d1),
      'eventsDeleted', (select count(*) from d2)
    ) into v_counts;
    return v_counts;
  end if;

  if p_action = 'summary' then
    v_admin := (p_payload->>'admin')::uuid;
    if v_admin is null or not exists(
      select 1 from public.admin_roles where user_id = v_admin and role in ('super_admin','moderator','finance')
    ) then
      return '{"error":"admin_required"}';
    end if;
    v_days := coalesce((p_payload->>'days')::int, 30);
    if v_days not in (0, 7, 30, 90) then return '{"error":"invalid_input"}'; end if;
    v_since := case when v_days = 0 then '-infinity'::timestamptz else now() - make_interval(days => v_days) end;
    select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_rows from (
      select id, rule_code as rule, severity, decision, event_type as event, status, details, created_at as time
      from public.risk_events
      where created_at >= v_since
      order by case when status = 'open' then 0 else 1 end, created_at desc
      limit 50
    ) t;
    return jsonb_build_object(
      'open', (select count(*) from public.risk_events where status = 'open'),
      'blocked', (select count(*) from public.risk_events where decision = 'block' and created_at >= v_since),
      'challenged', (select count(*) from public.risk_events where decision = 'challenge' and created_at >= v_since),
      'events', v_rows
    );
  end if;

  if p_action = 'review' then
    v_admin := (p_payload->>'admin')::uuid;
    if v_admin is null or not exists(
      select 1 from public.admin_roles where user_id = v_admin and role in ('super_admin','moderator')
    ) then
      return '{"error":"admin_required"}';
    end if;
    if coalesce(p_payload->>'status','') not in ('resolved','dismissed') then
      return '{"error":"invalid_input"}';
    end if;
    update public.risk_events
      set status = p_payload->>'status', reviewed_at = now(), reviewed_by = v_admin
      where id = (p_payload->>'id')::uuid
      returning id into v_risk_id;
    if v_risk_id is null then return '{"error":"not_found"}'; end if;
    insert into public.admin_audit_logs(admin_user_id, action, target_type, target_id, metadata)
      values (v_admin, 'risk_' || (p_payload->>'status'), 'risk_event', v_risk_id,
        jsonb_build_object('status', p_payload->>'status'));
    return jsonb_build_object('ok', true, 'id', v_risk_id);
  end if;

  return '{"error":"invalid_action"}';
end $$;

revoke execute on function public.app_risk_v18(text, jsonb) from public, anon, authenticated;
grant execute on function public.app_risk_v18(text, jsonb) to service_role;
notify pgrst, 'reload schema';
