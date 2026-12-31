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
