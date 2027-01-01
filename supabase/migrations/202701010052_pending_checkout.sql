-- Keep references for late settlement. Never delete or refund an order on cancellation.
create function public.app_checkout_v52(p_owner text,p_action text,p_id uuid,p_expected text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare p public.purchases; c public.crypto_invoices; safe boolean; gateway text;
begin
 if public.app_owner_user_v4(p_owner) is null or not public.app_active_account_v4(public.app_owner_user_v4(p_owner))
 then return '{"error":"sign_in_required"}'; end if;
 if p_action='list' then
 return jsonb_build_object('items',coalesce((select jsonb_agg(jsonb_build_object(
 'id',id,'product_code',product_code,'currency',currency,'amount_minor',amount_minor,'credits',credits,
 'created_at',created_at,'status',status,'gateway',case when paystack_reference like 'dearly-nowpayments-%' then 'NOWPayments'
 when paystack_reference ~ '^dearly-[a-f0-9]{48}$' then 'Paystack' else 'Checkout' end,
 'resume',checkout_url is not null) order by created_at desc)
 from public.purchases where owner_key=p_owner and status='pending'),'[]'::jsonb));
 end if;
 if p_action not in ('inspect','cancel') or p_id is null then return '{"error":"invalid_input"}';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_owner,10));
 select * into p from public.purchases where id=p_id and owner_key=p_owner for update;
 if not found then return '{"error":"not_found"}';end if;
 if p.status='abandoned' then return '{"status":"abandoned"}';end if;
 if p.status<>'pending' or p.transaction_id is not null or p.paid_at is not null then return '{"error":"purchase_already_processed"}';end if;
 if p.paystack_reference like 'dearly-nowpayments-%' then
   gateway:='NOWPayments';
   select * into c from public.crypto_invoices where reference=p.paystack_reference for update;
   safe:=case when not found then p.checkout_url is null else c.state='waiting' and c.payment is null end;
 elsif p.paystack_reference ~ '^dearly-[0-9a-f]{48}$' then
   gateway:='Paystack';
   safe:=true;
 else safe:=false;end if;
 if p_action='inspect' then
 return jsonb_build_object('gateway',gateway,'safe',safe,'reference',p.paystack_reference,'url',p.checkout_url);
 end if;
 if safe is not true or p_expected is distinct from coalesce(p.checkout_url,'') then return '{"error":"payment_in_progress"}';end if;
 update public.purchases set status='abandoned',updated_at=now() where id=p.id;
 return '{"status":"abandoned"}';
end $$;
revoke all on function public.app_checkout_v52(text,text,uuid,text) from public,anon,authenticated;
grant execute on function public.app_checkout_v52(text,text,uuid,text) to service_role;
notify pgrst,'reload schema';
