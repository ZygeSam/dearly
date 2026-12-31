-- Variable wallet orders use the active price ladder and the existing verification path.
create or replace function public.app_payment_v10(p_action text,p_owner text,p_payload jsonb)
returns jsonb language plpgsql set search_path=pg_catalog,public,pg_temp as $$
declare p public.purchases%rowtype; item jsonb; result jsonb;
 qty int; due bigint; lower_price jsonb; upper_price jsonb; rates jsonb; custom boolean:=p_payload?'customCredits';
begin
 if p_action='initialize' then
   if custom then
     if p_payload->>'letterId' is distinct from 'wallet' or coalesce(p_payload->>'customCredits','') !~ '^[0-9]{2,4}$'
       or coalesce(p_payload->>'quotedMinor','') !~ '^[0-9]{1,10}$' then return '{"error":"invalid_input"}';end if;
     qty:=(p_payload->>'customCredits')::int;
     if qty not between 10 and 1000 then return '{"error":"invalid_input"}';end if;
   end if;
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
     if (custom and (p.credits<>qty or p.amount_minor<>(p_payload->>'quotedMinor')::bigint))
       or (not custom and coalesce(p.entitlement_snapshot?'customCredits',false))
       or p.letter_id is not null or p.product_code is distinct from p_payload->>'product'
       or p.price_version_id::text is distinct from p_payload->>'priceVersionId' then
       return jsonb_build_object('error','idempotency_conflict');
     end if;
   else
     select value into item from jsonb_array_elements(public.app_catalogue_v9(p_payload->>'market'))
       where value->>'code'=p_payload->>'product' and value->>'currency'=p_payload->>'currency'
       and value->>'priceVersionId'=p_payload->>'priceVersionId' and (value->>'credits')::int>0;
     if not found then return jsonb_build_object('error','price_changed_conflict'); end if;
     if custom then
       select jsonb_agg(r) into rates from jsonb_array_elements(public.app_catalogue_v9(p_payload->>'market')) r
       where r->>'currency'=p_payload->>'currency' and r->>'template'='wax-seal' and r->>'code' not like 'plan-%'
       and (r->>'credits')::int>=10 and r->>'memberPaidNoExpiry'='true';
       select r into lower_price from jsonb_array_elements(rates) r where (r->>'credits')::int<=qty
       order by (r->>'credits')::int desc,(r->>'amountMinor')::bigint,r->>'code' limit 1;
       if lower_price is null or lower_price->>'priceVersionId' is distinct from item->>'priceVersionId' then return '{"error":"price_changed_conflict"}';end if;
       select r into upper_price from jsonb_array_elements(rates) r where (r->>'credits')::int>qty
       order by (r->>'credits')::int,(r->>'amountMinor')::bigint,r->>'code' limit 1;
       due:=case when upper_price is null then ceil(qty*(item->>'amountMinor')::numeric/(item->>'credits')::int)
       else (item->>'amountMinor')::bigint+ceil((qty-(item->>'credits')::int)*((upper_price->>'amountMinor')::numeric-(item->>'amountMinor')::numeric)/((upper_price->>'credits')::int-(item->>'credits')::int)) end;
       if due not between 1 and 1000000000 or due<>(p_payload->>'quotedMinor')::bigint then return '{"error":"price_changed_conflict"}';end if;
       item:=item||jsonb_build_object('amountMinor',due,'credits',qty,'customCredits',qty,'upperPriceVersionId',upper_price->>'priceVersionId');
     end if;
     select * into p from public.purchases where owner_key=p_owner and letter_id is null and status='pending' for update;
     if found then
       if p.credits<>(item->>'credits')::int or p.amount_minor<>(item->>'amountMinor')::bigint or p.price_version_id::text is distinct from item->>'priceVersionId' then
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
notify pgrst,'reload schema';
