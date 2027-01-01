-- Replace only the exact unstarted USD invoice confirmed by its owner.
create function public.app_switch_v50(p_owner text,p_payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare old_order public.purchases; invoice public.crypto_invoices; result jsonb;
begin
 if public.app_owner_user_v4(p_owner) is null or p_payload->>'letterId' is distinct from 'wallet'
    or p_payload->>'currency' is distinct from 'NGN' or coalesce(p_payload->>'reference','') !~ '^dearly-[0-9a-f]{48}$'
    or coalesce(p_payload->>'replaceCrypto','') !~ '^dearly-nowpayments-[0-9a-f]{48}$'
 then return '{"error":"invalid_input"}';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_owner,10));
 if exists(select 1 from public.purchases where owner_key=p_owner and idempotency_key=(p_payload->>'idempotencyKey')::uuid and paystack_reference ~ '^dearly-[0-9a-f]{48}$') then
   return public.app_payment_v10('initialize',p_owner,p_payload-'replaceCrypto');
 end if;
 select * into old_order from public.purchases where owner_key=p_owner and letter_id is null
   and paystack_reference=p_payload->>'replaceCrypto' and currency='USD' and status='pending'
   and paid_at is null and transaction_id is null for update;
 if not found then return '{"error":"pending_purchase_conflict"}';end if;
 select * into invoice from public.crypto_invoices where reference=old_order.paystack_reference for update;
 if not found or invoice.state <> 'waiting' or invoice.payment is not null then
   return '{"error":"pending_purchase_conflict"}';
 end if;
 update public.purchases set status='abandoned',updated_at=now() where id=old_order.id;
 result:=public.app_payment_v10('initialize',p_owner,p_payload-'replaceCrypto');
 if result is null or result?'error' or result->>'paystack_reference' is distinct from p_payload->>'reference' then
   raise exception using errcode='P0050',message='switch declined';
 end if;
 return result;
exception when sqlstate 'P0050' then
 return jsonb_build_object('error',coalesce(result->>'error','invalid_state'));
end $$;
revoke all on function public.app_switch_v50(text,jsonb) from public,anon,authenticated;
grant execute on function public.app_switch_v50(text,jsonb) to service_role;
notify pgrst,'reload schema';
