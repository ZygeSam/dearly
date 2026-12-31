-- Manual staging install only, after 009. Skip if using migration tooling.
-- Apply once instead of running 010 through 013 separately.
begin;

-- 202612240010_wallet.sql
-- A wallet order has no draft. The provider binds it to the order id and
-- the literal 'wallet'. Existing letter purchases retain their original IDs.
alter table public.purchases alter column letter_id drop not null,
 add constraint wallet_order check (letter_id is not null or
   (owner_key like 'user:%' and credits > 0 and template_key='wax-seal' and duration_days is not null));
create unique index pending_topup on public.purchases(owner_key)
 where letter_id is null and status='pending';

create function public.app_payment_v10(p_action text,p_owner text,p_payload jsonb)
returns jsonb language plpgsql set search_path=pg_catalog,public,pg_temp as $$
declare p public.purchases%rowtype; item jsonb; result jsonb;
begin
 if p_action='initialize' then
   if p_payload->>'letterId' is distinct from 'wallet' then
     if exists(select 1 from public.purchases where owner_key=p_owner and letter_id is null
       and idempotency_key=(p_payload->>'idempotencyKey')::uuid) then
       return jsonb_build_object('error','idempotency_conflict');
     end if;
     return public.app_payment_v9(p_action,p_owner,p_payload);
   end if;
   if public.app_owner_user_v4(p_owner) is null then return jsonb_build_object('error','sign_in_required'); end if;
   perform pg_advisory_xact_lock(hashtextextended(p_owner,10));
   select * into p from public.purchases where owner_key=p_owner
     and idempotency_key=(p_payload->>'idempotencyKey')::uuid;
   if found then
     if p.letter_id is not null or p.product_code is distinct from p_payload->>'product'
       or p.price_version_id::text is distinct from p_payload->>'priceVersionId' then
       return jsonb_build_object('error','idempotency_conflict');
     end if;
   else
     select value into item from jsonb_array_elements(public.app_catalogue_v9(p_payload->>'market'))
       where value->>'code'=p_payload->>'product' and value->>'currency'=p_payload->>'currency'
       and value->>'priceVersionId'=p_payload->>'priceVersionId' and (value->>'credits')::int>0;
     if not found then return jsonb_build_object('error','price_changed_conflict'); end if;
     select * into p from public.purchases where owner_key=p_owner and letter_id is null and status='pending' for update;
     if found then
       if p.price_version_id::text is distinct from item->>'priceVersionId' then
         return jsonb_build_object('error','pending_purchase_conflict');
       end if;
     else
       insert into public.purchases(owner_key,product_code,template_key,amount_minor,currency,
         paystack_reference,idempotency_key,price_version_id,purchase_market,duration_days,credits,entitlement_snapshot)
       values(p_owner,item->>'code','wax-seal',(item->>'amountMinor')::bigint,item->>'currency',
         p_payload->>'reference',(p_payload->>'idempotencyKey')::uuid,(item->>'priceVersionId')::uuid,
         p_payload->>'market',(item->>'durationDays')::int,(item->>'credits')::int,item)
       returning * into p;
     end if;
   end if;
   return (to_jsonb(p)-'owner_key')||jsonb_build_object('letter_id','wallet');
 end if;
 if p_action='fulfill' then
   select * into p from public.purchases where paystack_reference=p_payload->>'reference'
     and letter_id is null and (p_owner is null or owner_key=p_owner) for update;
   if found then
     if p_payload->>'amount' is distinct from p.amount_minor::text or p_payload->>'currency' is distinct from p.currency
       or p_payload->>'orderId' is distinct from p.id::text or p_payload->>'letterId' is distinct from 'wallet'
       or coalesce(p_payload->>'transactionId','')='' or (p.transaction_id is not null
       and p.transaction_id is distinct from p_payload->>'transactionId') then
       return jsonb_build_object('error','verification_mismatch');
     end if;
     if p.status in ('paid','refunded','reversed','disputed') then return jsonb_build_object('status',p.status); end if;
     if p_payload->>'status'='success' then
       update public.purchases set status='paid',transaction_id=p_payload->>'transactionId',paid_at=now(),updated_at=now()
         where id=p.id;
       insert into public.domain_outbox(event_type,source_key,aggregate_id)
         values('payment_verified',p.id::text,p.id) on conflict(source_key) do nothing;
       return jsonb_build_object('status','paid');
     elsif p_payload->>'status' in ('failed','abandoned') then
       update public.purchases set status=p_payload->>'status',updated_at=now() where id=p.id returning status into p.status;
     end if;
     return jsonb_build_object('status',p.status);
   end if;
 end if;
 result:=public.app_payment_v9(p_action,p_owner,p_payload);
 if p_action='read' and result->'letter_id'='null'::jsonb then
   return result||jsonb_build_object('letter_id','wallet');
 end if;
 return result;
end $$;

create function public.app_wallet_v10(p_owner text) returns jsonb
language sql stable set search_path=pg_catalog,public,pg_temp as $$
 with packs as (
   select p.id,p.credits,p.status,p.paid_at,p.updated_at,p.duration_days,
     (select count(*) from public.credit_spend where purchase_id=p.id) spent
   from public.purchases p where owner_key=p_owner and p.credits>0 and p.paid_at is not null
     and public.app_owner_user_v4(p_owner) is not null
 ), activity as (
   select paid_at as stamp,'purchase' as kind,credits as delta from packs
   union all select c.used_at,'letter',-1 from public.credit_spend c join packs p on p.id=c.purchase_id
   union all select updated_at,status,spent-credits from packs where status in ('refunded','disputed','reversed')
   order by stamp desc limit 30
 )
 select jsonb_build_object('points',coalesce((select sum(credits-spent) from packs where status='paid'),0),
   'history',coalesce((select jsonb_agg(jsonb_build_object('date',stamp,'kind',kind,'delta',delta) order by stamp desc) from activity),'[]'),
   'pending',(select jsonb_build_object('reference',paystack_reference,'points',credits,'price',price_version_id)
      from public.purchases where owner_key=p_owner and letter_id is null and status='pending'))
$$;
revoke execute on function public.app_payment_v10(text,text,jsonb),public.app_wallet_v10(text) from public,anon,authenticated;
grant execute on function public.app_payment_v10(text,text,jsonb),public.app_wallet_v10(text) to service_role;
notify pgrst,'reload schema';


-- 202612240011_private_responses.sql
-- One response per account and letter. Only the creator gets an inbox.
create table public.letter_responses (
 id uuid primary key default gen_random_uuid(),
 letter_id uuid not null references public.letters(id) on delete cascade,
 author_id uuid not null references auth.users(id) on delete cascade,
 body text not null check(length(trim(body)) between 1 and 1000),
 created_at timestamptz not null default now(),
 hidden boolean not null default false, reported boolean not null default false,
 unique(letter_id,author_id)
);
create table public.response_blocks (
 creator uuid references auth.users(id) on delete cascade,
 author uuid references auth.users(id) on delete cascade,
 primary key(creator,author)
);
create table public.response_preferences (
 creator uuid primary key references auth.users(id) on delete cascade,
 enabled boolean not null default true, email boolean not null default false
);
alter table public.letter_responses enable row level security;
alter table public.response_blocks enable row level security;
alter table public.response_preferences enable row level security;
revoke all on public.letter_responses,public.response_blocks,public.response_preferences from public,anon,authenticated;
grant select,insert,update,delete on public.letter_responses,public.response_blocks,public.response_preferences to service_role;
alter table public.mail_outbox drop constraint mail_outbox_kind_check,
 add constraint mail_outbox_kind_check check(kind in ('welcome','paid','refunded','response'));

create function public.purge_letter_responses() returns trigger language plpgsql security definer
set search_path=pg_catalog,public,pg_temp as $$
begin
 delete from public.letter_responses where letter_id=new.id;
 return new;
end $$;
revoke all on function public.purge_letter_responses() from public,anon,authenticated;
create trigger purge_responses after update of status on public.letters for each row
 when(new.status='deleted') execute function public.purge_letter_responses();

create function public.app_response_v11(p_action text,p_owner text,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare uid uuid:=public.app_owner_user_v4(p_owner); lid uuid; sender uuid; rid uuid; author uuid; v jsonb;
begin
 if p_action in ('available','send') then
   select l.id,l.creator_user_id into lid,sender from public.letters l join public.letter_access_tokens t on t.letter_id=l.id
     where t.token_hash=p_payload->>'hash' and t.revoked_at is null and l.status='published'
     and (l.expires_at is null or l.expires_at>now()) for share of l,t;
   if sender is null or exists(select 1 from public.response_preferences where creator=sender and not enabled) then
     return case when p_action='available' then '{"available":false}'::jsonb else '{"error":"not_found"}'::jsonb end;
   end if;
   if p_action='available' then return '{"available":true}'; end if;
 end if;
 if uid is null or not public.app_active_account_v4(uid) then return '{"error":"sign_in_required"}'; end if;
 if p_action='send' then
   if uid=sender or exists(select 1 from public.response_blocks b where b.creator=sender and b.author=uid) then
     return '{"error":"not_found"}';
   end if;
   insert into public.letter_responses(letter_id,author_id,body) values(lid,uid,trim(p_payload->>'body'))
     on conflict(letter_id,author_id) do nothing returning id into rid;
   if rid is null then return '{"alreadySent":true}'; end if;
   insert into public.mail_outbox(user_id,kind,event_key)
     select sender,'response','response:'||rid from public.mail_settings where enabled_since<=now()
       and exists(select 1 from public.response_preferences where creator=sender and email);
 elsif p_action='list' then
   select jsonb_build_object('enabled',enabled,'email',email) into v from public.response_preferences where creator=uid;
   return coalesce(v,'{"enabled":true,"email":false}'::jsonb)||jsonb_build_object('items',coalesce((
     select jsonb_agg(x order by x."createdAt" desc) from (
       select r.id,r.body,r.created_at as "createdAt",l.recipient_name as recipient
       from public.letter_responses r join public.letters l on l.id=r.letter_id
       where l.creator_user_id=uid and l.status<>'deleted' and not r.hidden
       order by r.created_at desc limit 50
     ) x),'[]'::jsonb));
 elsif p_action='settings' then
   insert into public.response_preferences(creator,enabled,email) values(uid,(p_payload->>'enabled')::boolean,(p_payload->>'email')::boolean)
   on conflict(creator) do update set enabled=excluded.enabled,email=excluded.email;
 elsif p_action in ('hide','report','block') then
   update public.letter_responses r set hidden=true,reported=(p_action='report')
     from public.letters l where r.letter_id=l.id and l.creator_user_id=uid and not r.hidden
     and r.id=(p_payload->>'id')::uuid returning r.author_id into author;
   if not found then return '{"error":"not_found"}'; end if;
   if p_action='block' then
     insert into public.response_blocks values(uid,author) on conflict do nothing;
     update public.letter_responses r set hidden=true from public.letters l
       where l.id=r.letter_id and l.creator_user_id=uid and r.author_id=author;
   end if;
 else return '{"error":"invalid_action"}';
 end if;
 return '{"ok":true}';
end $$;

create function public.app_admin_v11(p_action text,p_admin uuid,p_payload jsonb)
returns jsonb language plpgsql set search_path=pg_catalog,public,pg_temp as $$
declare v jsonb;
begin
 if p_action='resolve_response' then
   if not exists(select 1 from public.admin_roles where user_id=p_admin and role in ('super_admin','moderator')) then
     return '{"error":"admin_required"}'; end if;
   update public.letter_responses set reported=false where id=(p_payload->>'id')::uuid and reported;
   if not found then return '{"error":"not_found"}'; end if;
   insert into public.admin_audit_logs(admin_user_id,action,target_type,target_id)
     values(p_admin,p_action,'response',(p_payload->>'id')::uuid);
   return '{"ok":true}';
 end if;
 v:=public.app_admin_v2(p_action,p_admin,p_payload);
 if p_action='list' and not(v ? 'error') and exists(select 1 from public.admin_roles where user_id=p_admin and role in ('super_admin','moderator')) then
   v:=v||jsonb_build_object('responses',coalesce((select jsonb_agg(x) from
     (select id,body from public.letter_responses where reported order by created_at limit 50) x),'[]'::jsonb));
 end if;
 return v;
end $$;
revoke all on function public.app_response_v11(text,text,jsonb),public.app_admin_v11(text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.app_response_v11(text,text,jsonb),public.app_admin_v11(text,uuid,jsonb) to service_role;
notify pgrst,'reload schema';


-- 202612240012_regional_pricing.sql
-- Append-only price changes. Existing orders retain their snapshots.
create function public.app_admin_v12(p_action text,p_admin uuid,p_payload jsonb)
returns jsonb language plpgsql set search_path=pg_catalog,public,pg_temp as $$
declare v jsonb; book uuid; version_id uuid; product text:=p_payload->>'product';
begin
 if p_action not in ('list','price') or not exists(select 1 from public.admin_roles
     where user_id=p_admin and role in ('super_admin','pricing_admin')) then
   if p_action='price' then return '{"error":"admin_required"}'; end if;
   return public.app_admin_v11(p_action,p_admin,p_payload);
 end if;
 if p_action='list' then
   if exists(select 1 from public.admin_roles where user_id=p_admin and role in ('super_admin','moderator','finance')) then
     v:=public.app_admin_v11('list',p_admin,p_payload);
   else v:='{"letters":[],"reports":[],"purchases":[]}'; end if;
   return v||jsonb_build_object('canAward',exists(select 1 from public.admin_roles where user_id=p_admin and role='super_admin'),'products',coalesce((select jsonb_agg(code order by code) from public.products where active),'[]'),
     'prices',coalesce((select jsonb_agg(x) from (
       select b.market,b.currency,p.product_code as product,p.amount_minor as amount,p.duration_days as days,
         p.enabled,p.effective_from as effective
       from public.price_versions p join public.price_books b on b.id=p.price_book_id
       where b.active order by p.effective_from desc limit 100) x),'[]'));
 end if;
 if p_payload ? 'newPoints' then
   if product !~ '^[a-z0-9-]{1,60}$' or (p_payload->>'newPoints')::int not between 1 and 1000 then return '{"error":"invalid_input"}'; end if;
   insert into public.products(code,template_key,credits,amount_minor,currency,active)
     values(product,'wax-seal',(p_payload->>'newPoints')::int,(p_payload->>'amount')::bigint,p_payload->>'currency',true)
     on conflict(code) do nothing;
   if not found then return '{"error":"idempotency_conflict"}'; end if;
 end if;
 if not exists(select 1 from public.products where code=product and active)
    or (p_payload->>'days')::integer is null or (p_payload->>'enabled')::boolean is null then
   return '{"error":"product_unavailable"}';
 end if;
 insert into public.price_books(market,currency,active) values(p_payload->>'market',p_payload->>'currency',true)
   on conflict(market,currency) do nothing;
 select id into book from public.price_books where market=p_payload->>'market' and currency=p_payload->>'currency' and active for update;
 if not found then return '{"error":"product_unavailable"}'; end if;
 insert into public.price_versions(price_book_id,product_code,amount_minor,duration_days,enabled,effective_from)
   values(book,product,(p_payload->>'amount')::bigint,(p_payload->>'days')::integer,(p_payload->>'enabled')::boolean,
   coalesce((p_payload->>'effective')::timestamptz,now())) returning id into version_id;
 insert into public.admin_audit_logs(admin_user_id,action,target_type,target_id,metadata)
   values(p_admin,'price','price_version',version_id,p_payload);
 return jsonb_build_object('id',version_id);
end $$;
revoke execute on function public.app_admin_v12(text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.app_admin_v12(text,uuid,jsonb) to service_role;
notify pgrst,'reload schema';


-- 202612240013_point_redemptions.sql
-- Optional, one-time extension per active Wax-Sealed Letter.
create table public.point_awards (
 id uuid primary key, owner_key text not null, points integer not null check(points between 1 and 1000),
 created_at timestamptz not null default now(), expires_at timestamptz not null check(expires_at>created_at)
);
create index award_owner on public.point_awards(owner_key,expires_at);
create table public.point_uses (
 letter_id uuid references public.letters(id), kind text check(kind in ('letter','extension')),
 purchase_id uuid references public.purchases(id), award_id uuid references public.point_awards(id),
 used_at timestamptz not null default now(), previous_expiry timestamptz,
 primary key(letter_id,kind),check(num_nonnulls(purchase_id,award_id)=1),
 check(purchase_id is null or kind='extension')
);
create index award_uses on public.point_uses(award_id);
create index extension_uses on public.point_uses(purchase_id);
alter table public.point_awards enable row level security;
alter table public.point_uses enable row level security;
revoke all on public.point_awards,public.point_uses from public,anon,authenticated;
grant select,insert on public.point_awards,public.point_uses to service_role;

create function public.point_sources(p_owner text)
returns table(pack uuid,award uuid,balance bigint,expiry timestamptz,paid timestamptz,days int)
language sql stable security definer set search_path=pg_catalog,public,pg_temp as $$
 select null::uuid,a.id,a.points-(select count(*) from public.point_uses where award_id=a.id),a.expires_at,null::timestamptz,7
 from public.point_awards a where a.owner_key=p_owner and a.expires_at>now()
 union all
 select p.id,null::uuid,p.credits-(select count(*) from public.credit_spend where purchase_id=p.id)
 -(select count(*) from public.point_uses where purchase_id=p.id),null::timestamptz,p.paid_at,p.duration_days
 from public.purchases p where p.owner_key=p_owner and p.status='paid' and p.credits>0
$$;

create function public.app_wallet_v13(p_owner text) returns jsonb
language sql stable security definer set search_path=pg_catalog,public,pg_temp as $$
 with sources as (select * from public.point_sources(p_owner) where balance>0),
 packs as (select id,credits,paid_at,status,updated_at from public.purchases where owner_key=p_owner and credits>0 and paid_at is not null),
 awards as (select * from public.point_awards where owner_key=p_owner),
 uses as (select used_at as stamp,kind,purchase_id,award_id from public.point_uses where purchase_id in(select id from packs) or award_id in(select id from awards)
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
-- Keep existing callers on the same authoritative balance, including older app instances.
create or replace function public.app_wallet_v10(p_owner text) returns jsonb language sql stable
set search_path=pg_catalog,public,pg_temp as $$ select public.app_wallet_v13(p_owner) $$;
create or replace function public.app_credit_usage_v9(p_owner text,p_limit integer,p_trial_owner text)
returns jsonb language plpgsql stable set search_path=pg_catalog,public,pg_temp as $$
declare v jsonb; n bigint;
begin
 v:=public.app_trial_usage_v7(p_owner,p_limit,p_trial_owner);
 if v ? 'error' or p_owner is null then return v; end if;
 select sum(balance) into n from public.point_sources(p_owner);
 return case when n>0 then v||jsonb_build_object('credits',n) else v end;
end $$;

create or replace function public.app_publish_letter_v9(p_owner text,p_id uuid,p_hash text,p_free_duration_seconds integer,p_trial_limit integer,p_trial_owner text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare v jsonb; src record;
begin
 v:=public.app_publish_letter_v7(p_owner,p_id,p_hash,p_free_duration_seconds,p_trial_limit,p_trial_owner);
 if v->>'error' is distinct from 'trial_limit_reached' then return v; end if;
 select * into src from public.point_sources(p_owner) where balance>0 order by expiry nulls last,paid,pack,award limit 1;
 if not found then return v; end if;
 if src.pack is not null then
   perform 1 from public.purchases where id=src.pack and status='paid' for update;
   if not found then return v; end if;
 end if;
 v:=public.app_publish_letter_v3(p_owner,p_id,p_hash,src.days*86400);
 if not(v ? 'error') then
   delete from public.free_trial_publications where letter_id=p_id;
   if src.pack is null then
     insert into public.point_uses(letter_id,award_id,kind) values(p_id,src.award,'letter');
   else insert into public.credit_spend(letter_id,purchase_id) values(p_id,src.pack); end if;
 end if;
 return v;
end $$;

create function public.app_extend_v13(p_owner text,p_id uuid,p_days integer)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare uid uuid:=public.app_owner_user_v4(p_owner); prior timestamptz; src record;
begin
 if uid is null or not public.app_active_account_v4(uid) or p_days is null or p_days not between 1 and 365 then return '{"error":"invalid_action"}'; end if;
 perform public.app_lock_guest_v4(p_owner);
 select expires_at into prior from public.letters where id=p_id and creator_user_id=uid and template_key='wax-seal'
   and status='published' and expires_at>now() for update;
 if not found then return '{"error":"not_found"}'; end if;
 if exists(select 1 from public.point_uses where letter_id=p_id and kind='extension') then return '{"error":"already_entitled"}'; end if;
 select * into src from public.point_sources(p_owner) where balance>0 order by expiry nulls last,paid,pack,award limit 1;
 if not found then return '{"error":"trial_limit_reached"}'; end if;
 if src.pack is not null then
   perform 1 from public.purchases where id=src.pack and status='paid' for update;
   if not found then return '{"error":"trial_limit_reached"}'; end if;
 end if;
 insert into public.point_uses(letter_id,kind,purchase_id,award_id,previous_expiry) values(p_id,'extension',src.pack,src.award,prior);
 update public.letters set expires_at=prior+make_interval(days=>p_days),updated_at=now() where id=p_id;
 return '{"ok":true}';
end $$;
create function public.reverse_extensions() returns trigger language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
begin
 update public.letters l set expires_at=u.previous_expiry,updated_at=now() from public.point_uses u
   where u.purchase_id=new.id and u.letter_id=l.id and l.status='published' and u.kind='extension';
 return new;
end $$;
create trigger reverse_extensions after update of status on public.purchases for each row
 when(old.status='paid' and new.status in ('refunded','disputed','reversed')) execute function public.reverse_extensions();

create function public.app_award_v13(p_admin uuid,p_payload jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare target uuid:=(p_payload->>'user')::uuid; award uuid:=(p_payload->>'id')::uuid;
begin
 if not exists(select 1 from public.admin_roles where user_id=p_admin and role='super_admin') then return '{"error":"admin_required"}'; end if;
 if not public.app_active_account_v4(target) then return '{"error":"not_found"}'; end if;
 insert into public.point_awards(id,owner_key,points,expires_at)
 values(award,'user:'||target,(p_payload->>'points')::int,(p_payload->>'expiry')::timestamptz) on conflict do nothing;
 if not found then return '{"error":"idempotency_conflict"}'; end if;
 insert into public.admin_audit_logs(admin_user_id,action,target_type,target_id,metadata)
 values(p_admin,'award','point_award',award,p_payload);
 return '{"ok":true}';
end $$;
revoke all on function public.reverse_extensions(),public.point_sources(text),public.app_wallet_v13(text),public.app_extend_v13(text,uuid,integer),public.app_award_v13(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.point_sources(text),public.app_wallet_v13(text),public.app_extend_v13(text,uuid,integer),public.app_award_v13(uuid,jsonb) to service_role;
notify pgrst,'reload schema';

commit;
