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
