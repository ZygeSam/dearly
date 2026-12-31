-- Dearly v2 Phase 0/1: additive, forward-only. No production prices or automatic purge.
-- Existing links and purchase snapshots remain valid. Apply first in staging.
alter table public.letters alter column message_text type varchar(20000);
alter table public.letters drop constraint letters_status_check;
alter table public.letters add constraint letters_status_check check(status in ('draft','published','disabled','deleted','expired','revoked'));
alter table public.letters add constraint letters_one_owner check ((creator_user_id is null) <> (creator_guest_id is null)) not valid;
create index letters_guest_cursor_idx on public.letters(creator_guest_id,created_at desc,id desc);
create index letters_expiry_idx on public.letters(expires_at,id) where status='published' and expires_at is not null;
create index rate_limits_expiry_idx on public.rate_limits(expires_at);
create table public.letter_policy_versions (
 id uuid primary key default gen_random_uuid(), version integer not null unique check(version>0),
 max_chars integer not null check(max_chars between 1 and 20000),
 free_duration_days integer check(free_duration_days between 1 and 3650),
 effective_from timestamptz not null, created_at timestamptz not null default now()
);
insert into public.letter_policy_versions(version,max_chars,free_duration_days,effective_from)
values(1,3000,null,'2026-01-01T00:00:00Z');
alter table public.letters add column policy_version_id uuid references public.letter_policy_versions(id);
create table public.price_books (
 id uuid primary key default gen_random_uuid(), market text not null check(market ~ '^[A-Z]{2}$'),
 currency text not null check(currency ~ '^[A-Z]{3}$'), active boolean not null default false,
 unique(market,currency)
);
-- Market/currency is explicitly configured by the operator; no default price book.
create table public.price_versions (
 id uuid primary key default gen_random_uuid(), price_book_id uuid not null references public.price_books(id),
 product_code text not null references public.products(code), amount_minor bigint not null check(amount_minor between 1 and 1000000000),
 duration_days integer check(duration_days between 1 and 3650),
 enabled boolean not null default false, effective_from timestamptz not null, created_at timestamptz not null default now(),
 unique(price_book_id,product_code,effective_from)
);
-- Existing purchases retain amount/currency snapshots. Existing products must be mapped to an approved market before checkout.
alter table public.purchases add column price_version_id uuid references public.price_versions(id);
alter table public.purchases add column purchase_market text;
alter table public.purchases add column duration_days integer check(duration_days between 1 and 3650);
alter table public.purchases add column entitlement_snapshot jsonb;
create table public.letter_status_history (
 id uuid primary key default gen_random_uuid(), letter_id uuid not null references public.letters(id) on delete cascade,
 status text not null check(status in ('draft','published','revoked','expired','deleted','disabled')),
 created_at timestamptz not null default now()
);
create index letter_status_history_letter_idx on public.letter_status_history(letter_id,created_at desc);
create table public.reactions (
 id uuid primary key default gen_random_uuid(), letter_id uuid not null references public.letters(id) on delete cascade,
 actor_hash text not null check(length(actor_hash)=64),
 reaction text not null check(reaction in ('made_my_day','feel_appreciated','unexpected','grateful','say_something_back')),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(letter_id,actor_hash)
);
create index reactions_letter_idx on public.reactions(letter_id);
create table public.domain_outbox (
 id uuid primary key default gen_random_uuid(), event_type text not null check(event_type in
 ('letter_created','letter_published','letter_revoked','letter_deleted','letter_expired','letter_disabled','reaction_submitted','payment_verified')),
 source_key text not null unique, aggregate_id uuid not null, occurred_at timestamptz not null default now(),
 processed_at timestamptz
);
create index outbox_pending_idx on public.domain_outbox(occurred_at,id) where processed_at is null;
create table public.daily_metrics (
 day date not null, event_type text not null, total bigint not null check(total>=0), primary key (day,event_type)
);
create table public.admin_roles (
 user_id uuid not null references auth.users(id) on delete cascade,
 role text not null check(role in ('super_admin','moderator','finance','pricing_admin','analyst','support')),
 primary key(user_id,role)
);
-- All private data/service RPCs remain inaccessible to browser database roles.
do $$ declare tab text; begin
 foreach tab in array array['letter_policy_versions','price_books','price_versions','letter_status_history','reactions','domain_outbox','daily_metrics','admin_roles'] loop
  execute format('alter table public.%I enable row level security',tab);
  execute format('revoke all on public.%I from public,anon,authenticated',tab);
  execute format('grant select,insert,update,delete on public.%I to service_role',tab);
 end loop;
end $$;
create function public.app_policy_v2() returns jsonb language sql stable set search_path=public,pg_temp as $$
 select jsonb_build_object('maxChars',max_chars,'freeDurationDays',free_duration_days)
 from letter_policy_versions where effective_from<=now() order by effective_from desc,version desc limit 1
$$;
-- Authoritative valid-link lookup (also used by report/reaction). No read-side writes.
create function public.app_valid_letter_v2(p_hash text) returns uuid language sql stable set search_path=public,pg_temp as $$
 select l.id from letter_access_tokens t join letters l on l.id=t.letter_id
 where t.token_hash=p_hash and t.revoked_at is null and l.status='published'
 and (l.expires_at is null or l.expires_at>now())
$$;
create function public.app_record_letter_status_v2(p_id uuid,p_status text) returns void language plpgsql set search_path=public,pg_temp as $$
begin
 insert into letter_status_history(letter_id,status) values(p_id,p_status);
 insert into domain_outbox(event_type,source_key,aggregate_id)
 values(case when p_status='draft' then 'letter_created' else 'letter_'||p_status end,p_id::text||':'||p_status,p_id)
 on conflict(source_key) do nothing;
end $$;

create function public.app_letter_v2(p_action text,p_owner text,p_id uuid,p_payload jsonb)
returns jsonb language plpgsql set search_path=public,pg_temp as $$
declare l letters%rowtype; policy letter_policy_versions%rowtype; days integer; expires timestamptz;
  cursor_id uuid; cursor_at timestamptz; lim integer; entries jsonb; cursor_next text;
begin
 if p_action='public' then
  select * into l from letters where id=app_valid_letter_v2(p_payload->>'hash');
  if not found then return jsonb_build_object('error','not_found'); end if;
  return jsonb_build_object('occasion',l.occasion,'template',l.template_key,'senderDisplayName',l.sender_name,
   'recipientDisplayName',l.recipient_name,'message',l.message_text,'signoff',l.signoff,'publishedAt',l.published_at,'expiresAt',l.expires_at);
 end if;
 if p_owner is null or length(p_owner)=0 then return jsonb_build_object('error','not_found'); end if;
 if p_action='list' then
  lim:=greatest(1,least(50,coalesce((p_payload->>'limit')::integer,25)));
  cursor_id:=nullif(p_payload->>'cursor','')::uuid;
  if cursor_id is not null then
   select created_at into cursor_at from letters where id=cursor_id and creator_guest_id=p_owner;
   if not found then return jsonb_build_object('error','invalid_input'); end if;
  end if;
  with selected as (
   select id,case when status='published' and expires_at<=now() then 'expired' else status end as status,
    occasion,template_key,recipient_name,created_at,updated_at,expires_at
   from letters where creator_guest_id=p_owner and status<>'deleted'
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
  insert into letters(creator_guest_id,occasion,template_key,sender_name,recipient_name,message_text,signoff)
  values(p_owner,p_payload->>'occasion',p_payload->>'template',p_payload->>'senderDisplayName',p_payload->>'recipientDisplayName',p_payload->>'message',coalesce(p_payload->>'signoff','')) returning * into l;
  perform app_record_letter_status_v2(l.id,'draft');
  return to_jsonb(l)-'creator_guest_id'-'creator_user_id';
 end if;
 if p_action='read' then
  select * into l from letters where id=p_id and creator_guest_id=p_owner;
 else
  select * into l from letters where id=p_id and creator_guest_id=p_owner for update;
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
create function public.app_reaction_v2(p_hash text,p_actor text,p_reaction text) returns jsonb language plpgsql set search_path=public,pg_temp as $$
declare target uuid; r uuid;
begin
 target:=app_valid_letter_v2(p_hash);
 if target is null then return jsonb_build_object('error','not_found'); end if;
 -- synchronize with revoke/delete, and recheck valid link after acquiring lock
 perform 1 from letters where id=target for update;
 if app_valid_letter_v2(p_hash) is distinct from target then return jsonb_build_object('error','not_found'); end if;
 insert into reactions(letter_id,actor_hash,reaction) values(target,p_actor,p_reaction)
 on conflict(letter_id,actor_hash) do update set reaction=excluded.reaction,updated_at=now()
 returning id into r;
 insert into domain_outbox(event_type,source_key,aggregate_id) values('reaction_submitted',r::text,target) on conflict(source_key) do nothing;
 return jsonb_build_object('ok',true,'reaction',p_reaction);
end $$;
create function public.app_report_v2(p_hash text,p_reason text,p_details text) returns jsonb language plpgsql set search_path=public,pg_temp as $$
declare target uuid;
begin
 target:=app_valid_letter_v2(p_hash);
 if target is null then return jsonb_build_object('error','not_found'); end if;
 perform 1 from letters where id=target for update;
 if app_valid_letter_v2(p_hash) is distinct from target then return jsonb_build_object('error','not_found'); end if;
 insert into abuse_reports(letter_id,reason,details) values(target,p_reason,nullif(p_details,''));
 return jsonb_build_object('ok',true);
end $$;
-- Effective price version chosen at request time; later edits cannot change purchase snapshot.
create function public.app_catalogue_v2(p_market text) returns jsonb language sql stable set search_path=public,pg_temp as $$
 with latest as (
  select distinct on (p.code,b.id) p.code,p.template_key,b.currency,b.market,v.id,v.amount_minor,v.duration_days,v.enabled
  from products p join price_versions v on v.product_code=p.code join price_books b on b.id=v.price_book_id
  where b.market=p_market and b.active and p.active and v.effective_from<=now()
  order by p.code,b.id,v.effective_from desc
 ) select coalesce(jsonb_agg(jsonb_build_object('code',code,'template',template_key,'amountMinor',amount_minor,'currency',currency,
 'priceVersionId',id,'market',market,'durationDays',duration_days) order by code,currency) filter(where enabled),'[]') from latest
$$;
create function public.app_payment_v2(p_action text,p_owner text,p_payload jsonb) returns jsonb language plpgsql set search_path=public,pg_temp as $$
declare p purchases%rowtype; l letters%rowtype; v price_versions%rowtype; b price_books%rowtype; prod products%rowtype; value jsonb; prior_status text;
begin
 if p_action='initialize' then
  select * into l from letters where id=(p_payload->>'letterId')::uuid and creator_guest_id=p_owner and status='draft' for update;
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
create function public.app_run_jobs_v2(p_limit integer) returns jsonb language plpgsql set search_path=public,pg_temp as $$
declare row_id uuid; item domain_outbox%rowtype; lim integer:=greatest(1,least(500,p_limit)); expired integer:=0; processed integer:=0; cleared integer:=0;
begin
 for row_id in select id from letters where status='published' and expires_at<=now() order by expires_at,id limit lim for update skip locked loop
  update letters set status='expired',updated_at=now() where id=row_id;
  perform app_record_letter_status_v2(row_id,'expired'); expired:=expired+1;
 end loop;
 delete from rate_limits where bucket in (select bucket from rate_limits where expires_at<=now() order by expires_at limit lim);
 get diagnostics cleared=row_count;
 for item in select * from domain_outbox where processed_at is null order by occurred_at,id limit lim for update skip locked loop
  insert into daily_metrics(day,event_type,total) values((item.occurred_at at time zone 'UTC')::date,item.event_type,1)
  on conflict(day,event_type) do update set total=daily_metrics.total+1;
  update domain_outbox set processed_at=now() where id=item.id;
  processed:=processed+1;
 end loop;
 return jsonb_build_object('expired',expired,'processed',processed,'rateBucketsRemoved',cleared);
end $$;
create function public.app_admin_v2(p_action text,p_admin uuid,p_payload jsonb) returns jsonb language plpgsql set search_path=public,pg_temp as $$
declare full_access boolean; mod_access boolean; finance_access boolean; v jsonb;
begin
 select exists(select 1 from admin_roles where user_id=p_admin and role='super_admin'),
 exists(select 1 from admin_roles where user_id=p_admin and role='moderator'),
 exists(select 1 from admin_roles where user_id=p_admin and role='finance')
 into full_access,mod_access,finance_access;
 if p_action='list' then
  if not (full_access or mod_access or finance_access) then return jsonb_build_object('error','admin_required'); end if;
  v:=app_admin(p_action,p_admin,p_payload);
  if not (full_access or mod_access) then v:=v||jsonb_build_object('letters','[]'::jsonb,'reports','[]'::jsonb); end if;
  if not (full_access or finance_access) then v:=v||jsonb_build_object('purchases','[]'::jsonb); end if;
  return v;
 end if;
 if p_action='reconcile' and (full_access or finance_access) then return app_admin(p_action,p_admin,p_payload); end if;
 if p_action in ('disable','resolved','dismissed') and (full_access or mod_access) then
  v:=app_admin(p_action,p_admin,p_payload);
  if p_action='disable' and v->>'ok'='true' then perform app_record_letter_status_v2((p_payload->>'id')::uuid,'disabled'); end if;
  return v;
 end if;
 return jsonb_build_object('error','admin_required');
end $$;
revoke execute on function public.app_policy_v2(),public.app_valid_letter_v2(text),public.app_record_letter_status_v2(uuid,text),
 public.app_letter_v2(text,text,uuid,jsonb),public.app_reaction_v2(text,text,text),public.app_report_v2(text,text,text),public.app_catalogue_v2(text),
 public.app_payment_v2(text,text,jsonb),public.app_run_jobs_v2(integer),public.app_admin_v2(text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.app_policy_v2(),public.app_valid_letter_v2(text),public.app_record_letter_status_v2(uuid,text),
 public.app_letter_v2(text,text,uuid,jsonb),public.app_reaction_v2(text,text,text),public.app_report_v2(text,text,text),public.app_catalogue_v2(text),
 public.app_payment_v2(text,text,jsonb),public.app_run_jobs_v2(integer),public.app_admin_v2(text,uuid,jsonb) to service_role;
