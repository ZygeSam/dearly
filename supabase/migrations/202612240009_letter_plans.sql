-- Paid Wax-Sealed Letter plans. Existing experience prices stay unchanged.
alter table public.products drop constraint products_template_key_key,
 drop constraint products_template_key_check,
 add column credits integer not null default 0,
 add constraint product_kind check (
 (template_key in ('frosted-window','christmas-tree') and credits=0) or
 (template_key='wax-seal' and credits between 1 and 1000));
create unique index premium_template on public.products(template_key) where credits=0;
alter table public.purchases add column credits integer not null default 0 check(credits between 0 and 1000);
create table public.credit_spend(
 letter_id uuid primary key references public.letters(id),
 purchase_id uuid not null references public.purchases(id),
 used_at timestamptz not null default now()
);
create index credit_source on public.credit_spend(purchase_id);
alter table public.credit_spend enable row level security;
revoke all on public.credit_spend from public,anon,authenticated;
grant select,insert on public.credit_spend to service_role;

create function public.app_catalogue_v9(p_market text) returns jsonb language sql stable set search_path=pg_catalog,public,pg_temp as $$
 select coalesce(jsonb_agg(item || jsonb_build_object('credits',p.credits) order by p.credits,p.code),'[]')
 from jsonb_array_elements(public.app_catalogue_v2(p_market)) item
 join public.products p on p.code=item->>'code'
 where p.credits=0 or (item->>'durationDays')::int between 1 and 3650
$$;

create function public.app_payment_v9(p_action text,p_owner text,p_payload jsonb)
returns jsonb language plpgsql set search_path=pg_catalog,public,pg_temp as $$
declare n int; v jsonb; p public.purchases%rowtype; s text; lid uuid;
begin
 if p_action='initialize' then
  select credits into n from public.products where code=p_payload->>'product' for share;
  if n>1 and public.app_owner_user_v4(p_owner) is null then return jsonb_build_object('error','sign_in_required'); end if;
  v:=public.app_payment_v2(p_action,p_owner,p_payload);
  if v ? 'error' or n=0 then return v; end if;
  if v->>'paystack_reference'=p_payload->>'reference' then
   if v->>'duration_days' is null then raise exception 'Missing credit duration'; end if;
   update public.purchases set credits=n where id=(v->>'id')::uuid;
   v:=v||jsonb_build_object('credits',n);
  end if;
  return v;
 end if;
 if p_action in ('revoke','fulfill') then
  select * into p from public.purchases where paystack_reference=p_payload->>'reference'
   and (p_owner is null or owner_key=p_owner) for update;
  if not found then return jsonb_build_object('error','not_found'); end if;
  if p.transaction_id is not null and p_action='fulfill' and p.transaction_id is distinct from p_payload->>'transactionId' then
    return jsonb_build_object('error','verification_mismatch');
  end if;
  if p.credits>0 and p_action='revoke' then
   s:=p_payload->>'status';
   if s is null or s not in ('refunded','reversed','disputed') then return jsonb_build_object('error','invalid_action'); end if;
   if p.status in ('refunded','reversed') then return jsonb_build_object('status',p.status); end if;
   update public.purchases set status=s,updated_at=now() where id=p.id;
   for lid in update public.letters set status='disabled',updated_at=now() where status='published'
      and id in (select letter_id from public.credit_spend where purchase_id=p.id) returning id loop
     update public.letter_access_tokens set revoked_at=now() where letter_id=lid and revoked_at is null;
     perform public.app_record_letter_status_v2(lid,'disabled');
   end loop;
   return jsonb_build_object('status',s);
  end if;
 end if;
 v:=public.app_payment_v2(p_action,p_owner,p_payload);
 if p_action='fulfill' and p.credits>0 and v->>'status'='paid' then
  -- A pack funds publications, not a permanent unlock of the original draft.
  delete from public.entitlements where purchase_id=p.id;
 end if;
 return v;
end $$;

create function public.app_credit_usage_v9(p_owner text,p_limit integer,p_trial_owner text)
returns jsonb language plpgsql stable set search_path=pg_catalog,public,pg_temp as $$
declare v jsonb; balance int;
begin
 v:=public.app_trial_usage_v7(p_owner,p_limit,p_trial_owner);
 if v ? 'error' or p_owner is null then return v; end if;
 select sum(p.credits-(select count(*) from public.credit_spend c where c.purchase_id=p.id)) into balance
 from public.purchases p where p.owner_key=p_owner and p.credits>0 and p.status='paid';
 return case when balance>0 then v||jsonb_build_object('credits',balance) else v end;
end $$;

create function public.app_publish_letter_v9(p_owner text,p_id uuid,p_hash text,p_free_duration_seconds integer,p_trial_limit integer,p_trial_owner text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare v jsonb; pack public.purchases%rowtype;
begin
 -- v7 locks the allowance and draft and enforces ownership. Only exhaustion falls through.
 v:=public.app_publish_letter_v7(p_owner,p_id,p_hash,p_free_duration_seconds,p_trial_limit,p_trial_owner);
 if v->>'error' is distinct from 'trial_limit_reached' then return v; end if;
 select * into pack from public.purchases p where p.owner_key=p_owner and p.status='paid' and p.credits>0
 and p.credits>(select count(*) from public.credit_spend c where c.purchase_id=p.id)
 order by p.paid_at,p.id limit 1 for update;
 if not found then return v; end if;
 v:=public.app_publish_letter_v3(p_owner,p_id,p_hash,pack.duration_days*86400);
 if not(v ? 'error') then
  delete from public.free_trial_publications where letter_id=p_id;
  insert into public.credit_spend(letter_id,purchase_id) values(p_id,pack.id);
 end if;
 return v;
end $$;
revoke execute on function public.app_catalogue_v9(text),public.app_payment_v9(text,text,jsonb),public.app_credit_usage_v9(text,integer,text),public.app_publish_letter_v9(text,uuid,text,integer,integer,text) from public,anon,authenticated;
grant execute on function public.app_catalogue_v9(text),public.app_payment_v9(text,text,jsonb),public.app_credit_usage_v9(text,integer,text),public.app_publish_letter_v9(text,uuid,text,integer,integer,text) to service_role;
notify pgrst,'reload schema';
