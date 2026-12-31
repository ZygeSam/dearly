-- Phase 2A: server-issued opaque account sessions and explicit guest claim.
-- Run in a transaction after migration 003. Existing share links remain intact.
create table public.account_sessions (
 session_hash text primary key check(session_hash ~ '^[a-f0-9]{64}$'),
 user_id uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default now(),
 expires_at timestamptz not null
);
create index account_sessions_expiry_idx on public.account_sessions(expires_at);
create index account_sessions_user_idx on public.account_sessions(user_id);
create table public.guest_claims (
 guest_key text primary key check(guest_key ~ '^[a-f0-9]{64}$'),
 user_id uuid not null references auth.users(id) on delete cascade,
 claimed_at timestamptz not null default now(),
 letter_count integer not null check(letter_count>=0)
);
create index letters_account_cursor_idx on public.letters(creator_user_id,created_at desc,id desc) where creator_user_id is not null;
alter table public.account_sessions enable row level security;
alter table public.guest_claims enable row level security;
revoke all on public.account_sessions,public.guest_claims from public,anon,authenticated;
grant select,insert,update,delete on public.account_sessions,public.guest_claims to service_role;

-- The narrowly scoped account status check needs the Auth schema, which is not
-- exposed to normal PostgREST clients. Explicit references; no dynamic SQL.
create function public.app_active_account_v4(p_user uuid) returns boolean
language sql stable security definer set search_path=pg_catalog,public,pg_temp as $$
 select exists(select 1 from auth.users u where u.id=p_user
  and u.email_confirmed_at is not null and u.deleted_at is null
  and (u.banned_until is null or u.banned_until<=now()))
$$;

create function public.app_account_session_v4(p_action text,p_hash text,p_user uuid,p_previous_hash text)
returns jsonb language plpgsql set search_path=public,pg_temp as $$
declare uid uuid;
begin
 if p_hash is null or p_hash !~ '^[a-f0-9]{64}$' then return jsonb_build_object('error','invalid_input'); end if;
 if p_action='open' then
  if not app_active_account_v4(p_user) then return jsonb_build_object('error','invalid_code'); end if;
  -- Generate a fresh session on every sign-in, never reuse a browser token.
  insert into account_sessions(session_hash,user_id,expires_at) values(p_hash,p_user,now()+interval '30 days');
  if p_previous_hash is not null and p_previous_hash<>p_hash then
   delete from account_sessions where session_hash=p_previous_hash;
  end if;
  return jsonb_build_object('ok',true);
 elsif p_action='read' then
  select user_id into uid from account_sessions where session_hash=p_hash and expires_at>now();
  if not found or not app_active_account_v4(uid) then return jsonb_build_object('userId',null); end if;
  return jsonb_build_object('userId',uid);
 elsif p_action='revoke' then
  delete from account_sessions where session_hash=p_hash;
  return jsonb_build_object('ok',true);
 end if;
 return jsonb_build_object('error','invalid_action');
end $$;

create function public.app_owner_user_v4(p_owner text) returns uuid
language sql immutable set search_path=pg_catalog,pg_temp as $$
 select case when p_owner ~ '^user:[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$'
 then substring(p_owner from 6)::uuid else null end
$$;
-- Serialize guest mutations and claims for a single guest, not the whole table.
create function public.app_lock_guest_v4(p_guest text) returns void language sql set search_path=pg_catalog,pg_temp as $$
 select pg_advisory_xact_lock(hashtextextended('dearly-guest:'||p_guest,0))
$$;

create function public.app_claim_guest_v4(p_guest text,p_user uuid,p_action text)
returns jsonb language plpgsql set search_path=public,pg_temp as $$
declare prior guest_claims%rowtype; total integer; account_key text:='user:'||p_user::text;
begin
 if p_guest is null or p_guest !~ '^[a-f0-9]{64}$' then return jsonb_build_object('available',false,'claimed',0); end if;
 if not app_active_account_v4(p_user) then return jsonb_build_object('error','sign_in_required'); end if;
 if p_action='available' then
  return jsonb_build_object('available',
   not exists(select 1 from guest_claims where guest_key=p_guest) and
   exists(select 1 from letters where creator_guest_id=p_guest and status<>'deleted'));
 end if;
 if p_action<>'claim' then return jsonb_build_object('error','invalid_action'); end if;
 perform app_lock_guest_v4(p_guest);
 select * into prior from guest_claims where guest_key=p_guest;
 if found then
  if prior.user_id=p_user then return jsonb_build_object('claimed',prior.letter_count,'alreadyClaimed',true); end if;
  return jsonb_build_object('error','claim_conflict');
 end if;
 -- Paid and settled receipts migrate with the letters. An unresolved purchase
 -- or colliding idempotency key must be reconciled before claiming, never lost.
 perform 1 from purchases where owner_key=p_guest for update;
 if exists(select 1 from purchases where owner_key=p_guest and status='pending') then
  return jsonb_build_object('error','claim_pending_purchase');
 end if;
 if exists(select 1 from purchases g join purchases a on a.owner_key=account_key and a.idempotency_key=g.idempotency_key where g.owner_key=p_guest) then
  return jsonb_build_object('error','claim_conflict');
 end if;
 select count(*) into total from letters where creator_guest_id=p_guest and status<>'deleted';
 -- One atomic transfer; do not change timestamps, recipient tokens or expiry.
 update purchases set owner_key=account_key where owner_key=p_guest
  and letter_id in (select id from letters where creator_guest_id=p_guest);
 update entitlements set owner_key=account_key where owner_key=p_guest
  and letter_id in (select id from letters where creator_guest_id=p_guest);
 update letters set creator_user_id=p_user,creator_guest_id=null where creator_guest_id=p_guest;
 insert into guest_claims(guest_key,user_id,letter_count) values(p_guest,p_user,total);
 return jsonb_build_object('claimed',total,'alreadyClaimed',false);
end $$;

create function public.app_policy_v4() returns jsonb language sql stable set search_path=public,pg_temp as $$
 select app_policy_v3()
$$;
create function public.app_run_jobs_v4(p_limit integer) returns jsonb language plpgsql set search_path=public,pg_temp as $$
declare result jsonb; removed integer;
begin
 result:=app_run_jobs_v2(p_limit);
 delete from account_sessions where session_hash in (select session_hash from account_sessions where expires_at<=now() order by expires_at limit greatest(1,least(500,p_limit)) for update skip locked);
 get diagnostics removed=row_count;
 return result||jsonb_build_object('accountSessionsRemoved',removed);
end $$;
revoke execute on function public.app_active_account_v4(uuid),public.app_account_session_v4(text,text,uuid,text),public.app_owner_user_v4(text),public.app_lock_guest_v4(text),public.app_claim_guest_v4(text,uuid,text),public.app_policy_v4(),public.app_run_jobs_v4(integer) from public,anon,authenticated;
grant execute on function public.app_active_account_v4(uuid),public.app_account_session_v4(text,text,uuid,text),public.app_owner_user_v4(text),public.app_lock_guest_v4(text),public.app_claim_guest_v4(text,uuid,text),public.app_policy_v4(),public.app_run_jobs_v4(integer) to service_role;

-- Existing service RPC signatures remain stable. Replace the implementation to
-- support one typed owner (guest or account); old tokens and guest rows survive.
create or replace function public.app_letter_v2(p_action text,p_owner text,p_id uuid,p_payload jsonb)
returns jsonb language plpgsql set search_path=public,pg_temp as $$
declare l letters%rowtype; policy letter_policy_versions%rowtype; days integer; expires timestamptz;
  account_id uuid; cursor_id uuid; cursor_at timestamptz; lim integer; entries jsonb; cursor_next text;
begin
 if p_action='public' then
  select * into l from letters where id=app_valid_letter_v2(p_payload->>'hash');
  if not found then return jsonb_build_object('error','not_found'); end if;
  return jsonb_build_object('occasion',l.occasion,'template',l.template_key,'senderDisplayName',l.sender_name,
   'recipientDisplayName',l.recipient_name,'message',l.message_text,'signoff',l.signoff,'publishedAt',l.published_at,'expiresAt',l.expires_at);
 end if;
 if p_owner is null or length(p_owner)=0 then return jsonb_build_object('error','not_found'); end if;
 account_id:=app_owner_user_v4(p_owner);
 if p_owner like 'user:%' and account_id is null then return jsonb_build_object('error','invalid_input'); end if;
 if account_id is null then
  if p_action not in ('read','list') then perform app_lock_guest_v4(p_owner); end if;
  if exists(select 1 from guest_claims where guest_key=p_owner) then return jsonb_build_object('error','ownership_required'); end if;
 end if;

 if p_action='list' then
  lim:=greatest(1,least(50,coalesce((p_payload->>'limit')::integer,25)));
  cursor_id:=nullif(p_payload->>'cursor','')::uuid;
  if cursor_id is not null then
   select created_at into cursor_at from letters where id=cursor_id and ((account_id is null and creator_guest_id=p_owner) or creator_user_id=account_id);
   if not found then return jsonb_build_object('error','invalid_input'); end if;
  end if;
  with selected as (
   select id,case when status='published' and expires_at<=now() then 'expired' else status end as status,
    occasion,template_key,recipient_name,created_at,updated_at,expires_at
   from letters where ((account_id is null and creator_guest_id=p_owner) or creator_user_id=account_id) and status<>'deleted'
    and (cursor_id is null or (created_at,id)<(cursor_at,cursor_id))
   order by created_at desc,id desc limit lim+1
  ), numbered as (select *,row_number() over(order by created_at desc,id desc) as rn from selected)
  select coalesce(jsonb_agg(to_jsonb(numbered)-'rn' order by rn) filter(where rn<=lim),'[]'),
   case when count(*)>lim then max(id::text) filter(where rn=lim) else null end
  into entries,cursor_next from numbered;
  return jsonb_build_object('items',entries,'nextCursor',cursor_next);
 end if;
 if p_action in ('create','update','publish') then
  select * into policy from letter_policy_versions where effective_from<=now() order by effective_from desc,version desc limit 1;
  if not found then return jsonb_build_object('error','not_configured'); end if;
  if p_action in ('create','update') and (length(p_payload->>'message')>policy.max_chars) then
   return jsonb_build_object('error','message_too_long');
  end if;
 end if;
 if p_action='create' then
  insert into letters(creator_guest_id,creator_user_id,occasion,template_key,sender_name,recipient_name,message_text,signoff)
  values(case when account_id is null then p_owner else null end,account_id,p_payload->>'occasion',p_payload->>'template',p_payload->>'senderDisplayName',p_payload->>'recipientDisplayName',p_payload->>'message',coalesce(p_payload->>'signoff','')) returning * into l;
  perform app_record_letter_status_v2(l.id,'draft');
  return to_jsonb(l)-'creator_guest_id'-'creator_user_id';
 end if;
 if p_action='read' then
  select * into l from letters where id=p_id and ((account_id is null and creator_guest_id=p_owner) or creator_user_id=account_id);
 else
  select * into l from letters where id=p_id and ((account_id is null and creator_guest_id=p_owner) or creator_user_id=account_id) for update;
 end if;
 if not found then return jsonb_build_object('error','not_found'); end if;
 if p_action='read' then
  if l.status='published' and l.expires_at<=now() then l.status:='expired'; end if;
  return to_jsonb(l)-'creator_guest_id'-'creator_user_id';
 elsif p_action='update' then
  if l.status<>'draft' then return jsonb_build_object('error','not_draft'); end if;
  update letters set occasion=p_payload->>'occasion',template_key=p_payload->>'template',sender_name=p_payload->>'senderDisplayName',
   recipient_name=p_payload->>'recipientDisplayName',message_text=p_payload->>'message',signoff=coalesce(p_payload->>'signoff',''),updated_at=now()
   where id=l.id returning * into l;
  return to_jsonb(l)-'creator_guest_id'-'creator_user_id';
 elsif p_action='publish' then
  if l.status='published' then return jsonb_build_object('error','already_published'); end if;
  if l.status<>'draft' then return jsonb_build_object('error','invalid_state'); end if;
  if length(l.message_text)>policy.max_chars then return jsonb_build_object('error','message_too_long'); end if;
  if l.template_key='wax-seal' then days:=policy.free_duration_days;
  else
   select p.duration_days into days from entitlements e join purchases p on p.id=e.purchase_id
    where e.letter_id=l.id and e.owner_key=p_owner and e.entitlement_code=l.template_key and e.revoked_at is null
    and (e.ends_at is null or e.ends_at>now()) and p.status='paid' order by p.paid_at desc nulls last limit 1;
   if not found then return jsonb_build_object('error','premium_required'); end if;
  end if;
  expires:=case when days is null then null else now()+make_interval(days=>days) end;
  insert into letter_access_tokens(letter_id,token_hash) values(l.id,p_payload->>'hash');
  update letters set status='published',published_at=now(),expires_at=expires,policy_version_id=policy.id,updated_at=now() where id=l.id;
  perform app_record_letter_status_v2(l.id,'published');
  return jsonb_build_object('expiresAt',expires);
 elsif p_action='rotate' then
  if l.status<>'published' or (l.expires_at is not null and l.expires_at<=now()) then return jsonb_build_object('error','invalid_state'); end if;
  update letter_access_tokens set token_hash=p_payload->>'hash',created_at=now(),last_accessed_at=null where letter_id=l.id and revoked_at is null;
  if not found then return jsonb_build_object('error','not_found'); end if;
  insert into admin_audit_logs(action,target_type,target_id) values('creator_rotate','letter',l.id);
  return jsonb_build_object('expiresAt',l.expires_at);
 elsif p_action='revoke' then
  if l.status='revoked' then return jsonb_build_object('ok',true); end if;
  if l.status<>'published' then return jsonb_build_object('error','invalid_state'); end if;
  update letter_access_tokens set revoked_at=now() where letter_id=l.id;
  update letters set status='revoked',updated_at=now() where id=l.id;
  perform app_record_letter_status_v2(l.id,'revoked'); return jsonb_build_object('ok',true);
 elsif p_action='delete' then
  if l.status='deleted' then return jsonb_build_object('ok',true); end if;
  update letter_access_tokens set revoked_at=now() where letter_id=l.id;
  update letters set status='deleted',sender_name='Deleted',recipient_name='Deleted',message_text='Deleted',signoff='',updated_at=now() where id=l.id;
  update abuse_reports set details=null where letter_id=l.id;
  delete from reactions where letter_id=l.id;
  insert into admin_audit_logs(action,target_type,target_id) values('creator_delete','letter',l.id);
  perform app_record_letter_status_v2(l.id,'deleted'); return jsonb_build_object('ok',true);
 end if;
 return jsonb_build_object('error','invalid_action');
end $$;
create or replace function public.app_publish_letter_v3(
 p_owner text,p_id uuid,p_hash text,p_free_duration_seconds integer
) returns jsonb language plpgsql set search_path=public,pg_temp as $$
declare l letters%rowtype; policy letter_policy_versions%rowtype;
 account_id uuid; paid_days integer; expires timestamptz;
begin
 if p_owner is null or length(p_owner)=0 then
  return jsonb_build_object('error','not_found');
 end if;
 account_id:=app_owner_user_v4(p_owner);
 if p_owner like 'user:%' and account_id is null then return jsonb_build_object('error','invalid_input'); end if;
 if account_id is null then
  perform app_lock_guest_v4(p_owner);
  if exists(select 1 from guest_claims where guest_key=p_owner) then return jsonb_build_object('error','ownership_required'); end if;
 end if;
 if p_free_duration_seconds is null or p_free_duration_seconds not between 1 and 315360000 then
  return jsonb_build_object('error','not_configured');
 end if;
 if p_hash is null or p_hash !~ '^[a-f0-9]{64}$' then
  return jsonb_build_object('error','invalid_input');
 end if;
 select * into policy from letter_policy_versions where effective_from<=now()
  order by effective_from desc,version desc limit 1;
 if not found then return jsonb_build_object('error','not_configured'); end if;
 select * into l from letters where id=p_id and ((account_id is null and creator_guest_id=p_owner) or creator_user_id=account_id) for update;
 if not found then return jsonb_build_object('error','not_found'); end if;
 if l.status='published' then return jsonb_build_object('error','already_published'); end if;
 if l.status<>'draft' then return jsonb_build_object('error','invalid_state'); end if;
 if length(l.message_text)>policy.max_chars then return jsonb_build_object('error','message_too_long'); end if;
 if l.template_key='wax-seal' then
  expires:=now()+make_interval(secs=>p_free_duration_seconds);
 else
  -- Payment contract terms remain immutable. Paystack is disabled by default.
  select p.duration_days into paid_days from entitlements e join purchases p on p.id=e.purchase_id
   where e.letter_id=l.id and e.owner_key=p_owner and e.entitlement_code=l.template_key
   and e.revoked_at is null and (e.ends_at is null or e.ends_at>now()) and p.status='paid'
   order by p.paid_at desc nulls last limit 1;
  if not found then return jsonb_build_object('error','premium_required'); end if;
  expires:=case when paid_days is null then null else now()+make_interval(days=>paid_days) end;
 end if;
 insert into letter_access_tokens(letter_id,token_hash) values(l.id,p_hash);
 update letters set status='published',published_at=now(),expires_at=expires,
  policy_version_id=policy.id,updated_at=now(),
  free_link_duration_seconds=case when l.template_key='wax-seal' then p_free_duration_seconds else null end
 where id=l.id;
 perform app_record_letter_status_v2(l.id,'published');
 return jsonb_build_object('expiresAt',expires);
end $$;
create or replace function public.app_payment_v2(p_action text,p_owner text,p_payload jsonb) returns jsonb language plpgsql set search_path=public,pg_temp as $$
declare account_id uuid; p purchases%rowtype; l letters%rowtype; v price_versions%rowtype; b price_books%rowtype; prod products%rowtype; value jsonb; prior_status text;
begin
 if p_action='initialize' then

 account_id:=app_owner_user_v4(p_owner);
 if p_owner is null or (p_owner like 'user:%' and account_id is null) then return jsonb_build_object('error','not_found'); end if;
 if account_id is null then
  perform app_lock_guest_v4(p_owner);
  if exists(select 1 from guest_claims where guest_key=p_owner) then return jsonb_build_object('error','ownership_required'); end if;
 end if;
 select * into l from letters where id=(p_payload->>'letterId')::uuid and ((account_id is null and creator_guest_id=p_owner) or creator_user_id=account_id) and status='draft' for update;
  if not found then return jsonb_build_object('error','not_found'); end if;
  select * into p from purchases where owner_key=p_owner and idempotency_key=(p_payload->>'idempotencyKey')::uuid;
  if found then
   if p.letter_id<>l.id or p.product_code<>p_payload->>'product' then return jsonb_build_object('error','idempotency_conflict'); end if;
   return to_jsonb(p)-'owner_key';
  end if;
  select * into prod from products where code=p_payload->>'product' and active and template_key=l.template_key;
  if not found then return jsonb_build_object('error','product_unavailable'); end if;
  select * into b from price_books where active and market=p_payload->>'market' and currency=p_payload->>'currency';
  if not found then return jsonb_build_object('error','product_unavailable'); end if;
  select * into v from price_versions where product_code=prod.code and price_book_id=b.id and effective_from<=now() order by effective_from desc limit 1;
  if not found or not v.enabled then return jsonb_build_object('error','product_unavailable'); end if;
  if p_payload->>'priceVersionId' is distinct from v.id::text then return jsonb_build_object('error','price_changed_conflict'); end if;
  if exists(select 1 from entitlements where letter_id=l.id and owner_key=p_owner and entitlement_code=l.template_key and revoked_at is null) then return jsonb_build_object('error','already_entitled'); end if;
  -- A single pending checkout per letter avoids duplicate charges under changed idempotency keys.
  if exists(select 1 from purchases where letter_id=l.id and status='pending') then return jsonb_build_object('error','pending_purchase_conflict'); end if;
  insert into purchases(owner_key,letter_id,product_code,template_key,amount_minor,currency,paystack_reference,idempotency_key,
   price_version_id,purchase_market,duration_days,entitlement_snapshot)
  values(p_owner,l.id,prod.code,prod.template_key,v.amount_minor,b.currency,p_payload->>'reference',(p_payload->>'idempotencyKey')::uuid,
   v.id,b.market,v.duration_days,jsonb_build_object('template',prod.template_key,'durationDays',v.duration_days,'adFree',true))
  on conflict(owner_key,idempotency_key) do nothing;
  select * into p from purchases where owner_key=p_owner and idempotency_key=(p_payload->>'idempotencyKey')::uuid;
  if p.letter_id<>l.id or p.product_code<>prod.code then return jsonb_build_object('error','idempotency_conflict'); end if;
  return to_jsonb(p)-'owner_key';
 end if;
 -- Legacy transaction/entitlement routines retain their verified, atomic core.
 if p_action='revoke' then
  select l2.status into prior_status from purchases p2 join letters l2 on l2.id=p2.letter_id
   where p2.paystack_reference=p_payload->>'reference';
 end if;
 value:=app_payment(p_action,p_owner,p_payload);
 if p_action='revoke' and prior_status='published' and value->>'status' in ('refunded','reversed','disputed') then
  select l2.id into l.id from purchases p2 join letters l2 on l2.id=p2.letter_id
   where p2.paystack_reference=p_payload->>'reference' and l2.status='disabled';
  if found and not exists(select 1 from letter_status_history where letter_id=l.id and status='disabled') then
   perform app_record_letter_status_v2(l.id,'disabled');
  end if;
 end if;
 if p_action='fulfill' and value->>'status'='paid' then
  select id into p.id from purchases where paystack_reference=p_payload->>'reference';
  insert into domain_outbox(event_type,source_key,aggregate_id) values('payment_verified',p.id::text,p.id) on conflict(source_key) do nothing;
 end if;
 return value;
end $$;
-- Bounded synchronous database job: expiry state, rate cleanup, exactly-once aggregate projection.
-- A scheduled server-side caller can run frequent batches; no raw messages or tokens in events.
