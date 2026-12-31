-- Manual test-project upgrade after 013. This includes migration 014.
-- The three NGN products and regional book already exist in this project.
-- 30 days is the guest-only paid term. Paid member links do not expire.
begin;
-- Access belongs to each published letter. No subscription or subsequent balance check.
-- duration_days remains the guest term. Existing links keep their saved expiry.
create or replace function public.app_catalogue_v9(p_market text) returns jsonb language sql stable
set search_path=pg_catalog,public,pg_temp as $$
 select coalesce(jsonb_agg(item || jsonb_build_object('credits',p.credits,'memberPaidNoExpiry',true) order by p.credits,p.code),'[]')
 from jsonb_array_elements(public.app_catalogue_v2(p_market)) item
 join public.products p on p.code=item->>'code'
 where p.credits=0 or (item->>'durationDays')::int between 1 and 3650
$$;

create or replace function public.app_credit_usage_v9(p_owner text,p_limit integer,p_trial_owner text)
returns jsonb language plpgsql stable set search_path=pg_catalog,public,pg_temp as $$
declare v jsonb; n bigint; purchased bigint;
begin
 v:=public.app_trial_usage_v7(p_owner,p_limit,p_trial_owner);
 if v ? 'error' or p_owner is null then return v; end if;
 select sum(balance),sum(balance) filter(where pack is not null) into n,purchased from public.point_sources(p_owner);
 if n>0 then v:=v||jsonb_build_object('credits',n); end if;
 if purchased>0 and public.app_owner_user_v4(p_owner) is not null then
   v:=v||jsonb_build_object('purchasedPoints',purchased);
 end if;
 return v;
end $$;

create function public.app_publish_letter_v14(p_owner text,p_id uuid,p_hash text,p_free_duration_seconds integer,p_trial_limit integer,p_trial_owner text,p_paid_only boolean)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare v jsonb; src record; member_id uuid:=public.app_owner_user_v4(p_owner); permanent boolean:=false;
begin
 if p_paid_only and member_id is null then return '{"error":"sign_in_required"}'; end if;
 -- v7 verifies the account and ownership and serializes publication and redemption.
 v:=public.app_publish_letter_v7(p_owner,p_id,p_hash,p_free_duration_seconds,case when p_paid_only then 0 else p_trial_limit end,p_trial_owner);
 if v->>'error'='trial_limit_reached' then
   select * into src from public.point_sources(p_owner)
     where balance>0 and (not p_paid_only or pack is not null)
     order by expiry nulls last,paid,pack,award limit 1;
   if not found then return v; end if;
   if src.pack is not null then
     perform 1 from public.purchases where id=src.pack and status='paid' for update;
     if not found then return v; end if;
   end if;
   v:=public.app_publish_letter_v3(p_owner,p_id,p_hash,src.days*86400);
   if v ? 'error' then return v; end if;
   delete from public.free_trial_publications where letter_id=p_id;
   if src.pack is null then
     insert into public.point_uses(letter_id,award_id,kind) values(p_id,src.award,'letter');
   else
     insert into public.credit_spend(letter_id,purchase_id) values(p_id,src.pack);
     permanent:=member_id is not null;
   end if;
 elsif v ? 'error' then return v;
 elsif exists(select 1 from public.letters where id=p_id and template_key<>'wax-seal') then
   -- The premium reveal already passed v3's paid entitlement check.
   permanent:=member_id is not null;
   if not permanent and v->>'expiresAt' is null then
     update public.letters set expires_at=now()+make_interval(secs=>p_free_duration_seconds) where id=p_id;
     v:=jsonb_build_object('expiresAt',now()+make_interval(secs=>p_free_duration_seconds));
   end if;
 end if;
 if permanent then
   update public.letters set expires_at=null,free_link_duration_seconds=null where id=p_id and creator_user_id=member_id;
   return jsonb_build_object('expiresAt',null::timestamptz);
 end if;
 return v;
end $$;

create or replace function public.app_publish_letter_v9(p_owner text,p_id uuid,p_hash text,p_free_duration_seconds integer,p_trial_limit integer,p_trial_owner text)
returns jsonb language sql security definer set search_path=pg_catalog,public,pg_temp as $$
 select public.app_publish_letter_v14(p_owner,p_id,p_hash,p_free_duration_seconds,p_trial_limit,p_trial_owner,false)
$$;
revoke execute on function public.app_publish_letter_v14(text,uuid,text,integer,integer,text,boolean) from public,anon,authenticated;
grant execute on function public.app_publish_letter_v14(text,uuid,text,integer,integer,text,boolean) to service_role;
notify pgrst,'reload schema';

do $$
declare book uuid;
begin
 select id into strict book from public.price_books where market='NG' and currency='NGN' and active for update;
 if exists(select 1 from public.price_versions where price_book_id=book and product_code in ('wax-single','wax-five','wax-fifteen')) then
   raise exception 'Existing price versions found. Review before making any changes.';
 end if;
 insert into public.price_versions(price_book_id,product_code,amount_minor,duration_days,enabled,effective_from)
 select book,p.code,p.amount_minor,30,true,now()
 from public.products p join (values ('wax-single',1,75000),('wax-five',5,300000),('wax-fifteen',15,750000)) approved(code,qty,amount)
 on p.code=approved.code and p.credits=approved.qty and p.amount_minor=approved.amount
 where p.active and p.currency='NGN' and p.template_key='wax-seal';
 if (select count(*) from public.price_versions where price_book_id=book and product_code in ('wax-single','wax-five','wax-fifteen'))<>3 then
   raise exception 'Expected three matching test packs. No changes applied.';
 end if;
end $$;
commit;
select public.app_catalogue_v9('NG') as verified_catalogue;
