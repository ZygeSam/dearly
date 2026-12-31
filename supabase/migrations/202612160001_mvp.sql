-- Phase 1 and 1B. Forward-only; back up before applying to an existing database.
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name varchar(60), created_at timestamptz not null default now()
);
create table public.letters (
  id uuid primary key default gen_random_uuid(),
  creator_user_id uuid references auth.users(id) on delete restrict,
  creator_guest_id text,
  occasion text not null check (occasion in ('christmas','gratitude','birthday','friendship','love','other')),
  template_key text not null check (template_key in ('wax-seal','frosted-window','christmas-tree')),
  sender_name varchar(60) not null check (length(trim(sender_name)) > 0),
  recipient_name varchar(60) not null check (length(trim(recipient_name)) > 0),
  message_text varchar(3000) not null check (length(trim(message_text)) > 0),
  signoff varchar(120) not null default '',
  status text not null default 'draft' check (status in ('draft','published','disabled','deleted','expired')),
  published_at timestamptz, expires_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (creator_user_id is not null or creator_guest_id is not null)
);
create index letters_guest_idx on letters(creator_guest_id, created_at desc);
create index letters_user_idx on letters(creator_user_id);
create index letters_status_idx on letters(status,created_at desc);
create table public.letter_access_tokens (
  id uuid primary key default gen_random_uuid(), letter_id uuid not null unique references letters(id) on delete cascade,
  token_hash text not null unique check (length(token_hash)=64), created_at timestamptz not null default now(), revoked_at timestamptz, last_accessed_at timestamptz
);
create table public.products (
  code text primary key, template_key text not null unique check (template_key in ('frosted-window','christmas-tree')),
  amount_minor bigint not null check (amount_minor > 0 and amount_minor <= 1000000000),
  currency text not null check (currency ~ '^[A-Z]{3}$'), active boolean not null default false
);
create table public.purchases (
  id uuid primary key default gen_random_uuid(), owner_key text not null, letter_id uuid not null references letters(id) on delete restrict,
  product_code text not null references products(code), template_key text not null,
  amount_minor bigint not null check (amount_minor>0), currency text not null,
  status text not null default 'pending' check (status in ('pending','paid','failed','abandoned','refunded','reversed','disputed')),
  paystack_reference text not null unique, idempotency_key uuid not null,
  checkout_url text, transaction_id text unique, paid_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique(owner_key,idempotency_key)
);
create index purchases_status_idx on purchases(status,created_at);
create index purchases_owner_idx on purchases(owner_key,letter_id);
create table public.entitlements (
  id uuid primary key default gen_random_uuid(), purchase_id uuid not null unique references purchases(id) on delete restrict,
  owner_key text not null, entitlement_code text not null, letter_id uuid not null references letters(id) on delete restrict,
  starts_at timestamptz not null default now(), ends_at timestamptz, revoked_at timestamptz
);
create index entitlement_letter_idx on entitlements(letter_id,owner_key,entitlement_code);
create table public.payment_events (
  fingerprint text primary key, event_name text not null, reference text, created_at timestamptz not null default now(), processed_at timestamptz
);
create table public.abuse_reports (
  id uuid primary key default gen_random_uuid(), letter_id uuid not null references letters(id) on delete cascade,
  reason text not null check (reason in ('harassment','spam','impersonation','unsafe','other')),
  details varchar(500), status text not null default 'open' check (status in ('open','resolved','dismissed')),
  reviewer_id uuid, reviewed_at timestamptz, created_at timestamptz not null default now()
);
create index abuse_status_idx on abuse_reports(status,created_at);
create table public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(), admin_user_id uuid, action text not null,
  target_type text not null, target_id uuid not null, metadata jsonb not null default '{}', created_at timestamptz not null default now()
);
create table public.analytics_events (
  id uuid primary key default gen_random_uuid(), event_name text not null, anonymous_session_id text,
  letter_id uuid references letters(id) on delete set null, properties jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create table public.rate_limits (
  bucket text primary key, count integer not null, expires_at timestamptz not null
);
-- No browser-accessible private tables. Service-only RPC and separate Auth are used.
do $$ declare tab text; begin
  foreach tab in array array['profiles','letters','letter_access_tokens','products','purchases','entitlements','payment_events','abuse_reports','admin_audit_logs','analytics_events','rate_limits'] loop
    execute format('alter table public.%I enable row level security',tab);
    execute format('revoke all on public.%I from anon, authenticated, PUBLIC',tab);
    execute format('grant select, insert, update, delete on public.%I to service_role',tab);
  end loop;
end $$;

create or replace function public.app_rate(p_bucket text,p_limit integer,p_window integer)
returns boolean language plpgsql set search_path = public, pg_temp as $$
declare n integer;
begin
  insert into rate_limits(bucket,count,expires_at) values(p_bucket,1,now()+make_interval(secs=>p_window))
  on conflict(bucket) do update set count=case when rate_limits.expires_at<=now() then 1 else rate_limits.count+1 end,
    expires_at=case when rate_limits.expires_at<=now() then excluded.expires_at else rate_limits.expires_at end
  returning count into n;
  return n<=p_limit;
end $$;

-- Writes and reads enforce ownership even though the RPC is service-only.
create or replace function public.app_letter(p_action text,p_owner text,p_id uuid,p_payload jsonb)
returns jsonb language plpgsql set search_path = public, pg_temp as $$
declare l letters%rowtype; t letter_access_tokens%rowtype;
begin
  if p_action='create' then
    insert into letters(creator_guest_id,occasion,template_key,sender_name,recipient_name,message_text,signoff)
    values(p_owner,p_payload->>'occasion',p_payload->>'template',p_payload->>'senderDisplayName',p_payload->>'recipientDisplayName',p_payload->>'message',coalesce(p_payload->>'signoff','')) returning * into l;
    return to_jsonb(l)-'creator_guest_id'-'creator_user_id';
  end if;
  if p_action in ('public','report') then
    select * into t from letter_access_tokens where token_hash=p_payload->>'hash' and revoked_at is null;
    if not found then return jsonb_build_object('error','not_found'); end if;
    select * into l from letters where id=t.letter_id and status='published' and (expires_at is null or expires_at>now());
    if not found then return jsonb_build_object('error','not_found'); end if;
    if p_action='report' then
      insert into abuse_reports(letter_id,reason,details) values(l.id,p_payload->>'reason',nullif(p_payload->>'details',''));
      return jsonb_build_object('ok',true);
    end if;
    return jsonb_build_object('occasion',l.occasion,'template',l.template_key,'senderDisplayName',l.sender_name,
      'recipientDisplayName',l.recipient_name,'message',l.message_text,'signoff',l.signoff,'publishedAt',l.published_at);
  end if;
  select * into l from letters where id=p_id and creator_guest_id=p_owner for update;
  if not found or l.status in ('deleted','disabled','expired') then return jsonb_build_object('error','not_found'); end if;
  if p_action='read' then return to_jsonb(l)-'creator_guest_id'-'creator_user_id'; end if;
  if p_action='update' then
    if l.status<>'draft' then return jsonb_build_object('error','not_draft'); end if;
    update letters set occasion=p_payload->>'occasion',template_key=p_payload->>'template',
      sender_name=p_payload->>'senderDisplayName',recipient_name=p_payload->>'recipientDisplayName',
      message_text=p_payload->>'message',signoff=coalesce(p_payload->>'signoff',''),updated_at=now() where id=l.id returning * into l;
    return to_jsonb(l)-'creator_guest_id'-'creator_user_id';
  elsif p_action='publish' then
    if l.status='published' then
      if exists(select 1 from letter_access_tokens where letter_id=l.id and token_hash=p_payload->>'hash' and revoked_at is null) then return jsonb_build_object('ok',true); end if;
      return jsonb_build_object('error','token_unavailable');
    end if;
    if l.template_key<>'wax-seal' and not exists(select 1 from entitlements where letter_id=l.id and owner_key=p_owner and entitlement_code=l.template_key and revoked_at is null and (ends_at is null or ends_at>now())) then
      return jsonb_build_object('error','premium_required');
    end if;
    insert into letter_access_tokens(letter_id,token_hash) values(l.id,p_payload->>'hash');
    update letters set status='published',published_at=now(),updated_at=now() where id=l.id;
    return jsonb_build_object('ok',true);
  elsif p_action='delete' then
    update letter_access_tokens set revoked_at=now() where letter_id=l.id;
    update letters set status='deleted',sender_name='Deleted',recipient_name='Deleted',message_text='Deleted',signoff='',updated_at=now() where id=l.id;
    update abuse_reports set details=null where letter_id=l.id;
    insert into admin_audit_logs(action,target_type,target_id) values('creator_delete','letter',l.id);
    return jsonb_build_object('ok',true);
  end if;
  return jsonb_build_object('error','invalid_action');
end $$;

create or replace function public.app_payment(p_action text,p_owner text,p_payload jsonb)
returns jsonb language plpgsql set search_path = public, pg_temp as $$
declare p purchases%rowtype; prod products%rowtype; l letters%rowtype; ref text; new_status text;
begin
  ref:=p_payload->>'reference';
  if p_action='catalogue' then
    return coalesce((select jsonb_agg(jsonb_build_object('code',code,'template',template_key,'amountMinor',amount_minor,'currency',currency)) from products where active),'[]');
  elsif p_action='initialize' then
    select * into l from letters where id=(p_payload->>'letterId')::uuid and creator_guest_id=p_owner and status='draft' for update;
    if not found then return jsonb_build_object('error','not_found'); end if;
    select * into prod from products where code=p_payload->>'product' and active and template_key=l.template_key;
    if not found then return jsonb_build_object('error','product_unavailable'); end if;
    if exists(select 1 from entitlements where letter_id=l.id and owner_key=p_owner and entitlement_code=l.template_key and revoked_at is null) then return jsonb_build_object('error','already_entitled'); end if;
    insert into purchases(owner_key,letter_id,product_code,template_key,amount_minor,currency,paystack_reference,idempotency_key)
    values(p_owner,l.id,prod.code,prod.template_key,prod.amount_minor,prod.currency,ref,(p_payload->>'idempotencyKey')::uuid)
    on conflict(owner_key,idempotency_key) do nothing;
    select * into p from purchases where owner_key=p_owner and idempotency_key=(p_payload->>'idempotencyKey')::uuid;
    if p.letter_id<>l.id or p.product_code<>prod.code then return jsonb_build_object('error','idempotency_conflict'); end if;
    return to_jsonb(p)-'owner_key';
  end if;
  select * into p from purchases where paystack_reference=ref and (p_owner is null or owner_key=p_owner) for update;
  if not found then return jsonb_build_object('error','not_found'); end if;
  if p_action='read' then return to_jsonb(p)-'owner_key'; end if;
  if p_action='checkout' then
    update purchases set checkout_url=p_payload->>'url',updated_at=now() where id=p.id and status='pending';
    return jsonb_build_object('ok',true);
  end if;
  if p_action='fulfill' then
    if p_payload->>'amount' is distinct from p.amount_minor::text or p_payload->>'currency' is distinct from p.currency or p_payload->>'orderId' is distinct from p.id::text or
       p_payload->>'letterId' is distinct from p.letter_id::text or coalesce(p_payload->>'transactionId','')='' then return jsonb_build_object('error','verification_mismatch'); end if;
    if p.status in ('refunded','reversed','disputed') then return jsonb_build_object('status',p.status); end if;
    new_status:=p_payload->>'status';
    if new_status='success' then
      update purchases set status='paid',transaction_id=p_payload->>'transactionId',paid_at=coalesce(paid_at,now()),updated_at=now() where id=p.id;
      insert into entitlements(purchase_id,owner_key,entitlement_code,letter_id) values(p.id,p.owner_key,p.template_key,p.letter_id) on conflict(purchase_id) do nothing;
      return jsonb_build_object('status','paid');
    elsif p.status='paid' then return jsonb_build_object('status','paid');
    elsif new_status in ('failed','abandoned') then
      update purchases set status=new_status,updated_at=now() where id=p.id;
      return jsonb_build_object('status',new_status);
    end if;
    return jsonb_build_object('status',p.status);
  elsif p_action='revoke' then
    new_status:=p_payload->>'status';
    if new_status not in ('refunded','reversed','disputed') then return jsonb_build_object('error','invalid_action'); end if;
    if p.status in ('refunded','reversed') then return jsonb_build_object('status',p.status); end if;
    update purchases set status=new_status,updated_at=now() where id=p.id;
    update entitlements set revoked_at=now() where purchase_id=p.id;
    if not exists(select 1 from entitlements where letter_id=p.letter_id and entitlement_code=p.template_key and revoked_at is null) then
      update letters set status='disabled',updated_at=now() where id=p.letter_id and template_key=p.template_key and status='published';
      update letter_access_tokens set revoked_at=now() where letter_id=p.letter_id and exists(select 1 from letters where id=p.letter_id and status='disabled');
    end if;
    return jsonb_build_object('status',new_status);
  end if;
  return jsonb_build_object('error','invalid_action');
end $$;

create or replace function public.app_event(p_action text,p_fingerprint text,p_event text,p_reference text)
returns boolean language plpgsql set search_path = public, pg_temp as $$
begin
  if p_action='record' then
    insert into payment_events(fingerprint,event_name,reference) values(p_fingerprint,p_event,p_reference) on conflict do nothing;
    return exists(select 1 from payment_events where fingerprint=p_fingerprint and processed_at is null);
  end if;
  update payment_events set processed_at=now() where fingerprint=p_fingerprint;
  return true;
end $$;

create or replace function public.app_admin(p_action text,p_admin uuid,p_payload jsonb)
returns jsonb language plpgsql set search_path = public, pg_temp as $$
declare target uuid;
begin
  if p_action='list' then return jsonb_build_object(
    'reports',coalesce((select jsonb_agg(to_jsonb(r)) from (select id,letter_id,reason,details,status,created_at from abuse_reports order by created_at desc limit 100) r),'[]'),
    'letters',coalesce((select jsonb_agg(to_jsonb(l)) from (select id,template_key,occasion,status,created_at from letters order by created_at desc limit 100) l),'[]'),
    'purchases',coalesce((select jsonb_agg(to_jsonb(p)) from (select id,letter_id,product_code,status,amount_minor,currency,paystack_reference,created_at from purchases order by created_at desc limit 100) p),'[]'));
  end if;
  target:=(p_payload->>'id')::uuid;
  if p_action='disable' then
    update letters set status='disabled',updated_at=now() where id=target and status in ('draft','published');
    if not found then return jsonb_build_object('error','not_found'); end if;
    update letter_access_tokens set revoked_at=now() where letter_id=target;
  elsif p_action='reconcile' then
    if not exists(select 1 from purchases where id=target and paystack_reference=p_payload->>'reference') then return jsonb_build_object('error','not_found'); end if;
    insert into admin_audit_logs(admin_user_id,action,target_type,target_id) values(p_admin,'reconcile','purchase',target);
    return jsonb_build_object('ok',true);
  elsif p_action in ('resolved','dismissed') then
    update abuse_reports set status=p_action,reviewer_id=p_admin,reviewed_at=now() where id=target;
    if not found then return jsonb_build_object('error','not_found'); end if;
  else return jsonb_build_object('error','invalid_action');
  end if;
  insert into admin_audit_logs(admin_user_id,action,target_type,target_id) values(p_admin,p_action,case when p_action='disable' then 'letter' else 'report' end,target);
  return jsonb_build_object('ok',true);
end $$;
create or replace function public.app_analytics(p_event text,p_properties jsonb)
returns boolean language plpgsql set search_path = public, pg_temp as $$
begin insert into analytics_events(event_name,properties) values(p_event,p_properties); return true; end $$;
revoke execute on function public.app_rate(text,integer,integer),public.app_letter(text,text,uuid,jsonb),
public.app_payment(text,text,jsonb),public.app_event(text,text,text,text),public.app_admin(text,uuid,jsonb),
public.app_analytics(text,jsonb) from public,anon,authenticated;
grant execute on function public.app_rate(text,integer,integer),public.app_letter(text,text,uuid,jsonb),
public.app_payment(text,text,jsonb),public.app_event(text,text,text,text),public.app_admin(text,uuid,jsonb),
public.app_analytics(text,jsonb) to service_role;
