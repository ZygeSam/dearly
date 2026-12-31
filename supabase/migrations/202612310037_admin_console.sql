create table public.guest_networks(
 owner_key text primary key, address inet not null, seen_at timestamptz not null default now()
);
alter table public.guest_networks enable row level security;
revoke all on public.guest_networks from public,anon,authenticated,service_role;
create function public.app_console_v37(p_admin uuid,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare section text:=p_payload->>'section';target uuid;item jsonb;res jsonb;
 days int:=coalesce((p_payload->>'days')::int,30);since_time timestamptz;
 skip_rows int:=greatest(0,coalesce((p_payload->>'page')::int,0))*250;
 q text:=lower(left(trim(coalesce(p_payload->>'q','')),100));rows_json jsonb;
begin
 if section='ip' and p_admin is null then
   if p_payload->>'owner' !~ '^[a-f0-9]{64}$' then return '{"error":"invalid_input"}';end if;
   insert into public.guest_networks(owner_key,address) values(p_payload->>'owner',(p_payload->>'ip')::inet)
   on conflict(owner_key) do update set address=excluded.address,seen_at=now();
   return '{"ok":true}';
 elsif section='cleanup' and p_admin is null then
   delete from public.guest_networks where seen_at<now()-interval '30 days';
   return '{"ok":true}';
 end if;
 if section='catalogue' and exists(select 1 from public.admin_roles where user_id=p_admin and role in ('super_admin','pricing_admin')) then
   return jsonb_build_object('rows',coalesce((select jsonb_agg(r) from (
   select distinct on (b.market,b.currency,p.product_code) b.market,b.currency,p.product_code as product,
    o.title as plan,o.months,o.letters,o.extras,case when o.code is null then d.credits end as credits,
    p.amount_minor as amount,p.duration_days as days,p.enabled,p.effective_from as effective
   from public.price_versions p join public.price_books b on b.id=p.price_book_id
   join public.products d on d.code=p.product_code left join public.membership_offers o on o.code=d.code
   where b.active and p.effective_from<=now() order by b.market,b.currency,p.product_code,p.effective_from desc,p.id desc)r),'[]'::jsonb));
 end if;
 if not exists(select 1 from public.admin_roles where user_id=p_admin and role='super_admin') then return '{"error":"admin_required"}';end if;
 if section='alerts' then
   return (select jsonb_build_object('open',count(*),'urgent',count(*) filter(where severity in ('high','critical')),'latest',max(created_at)) from public.risk_events where status='open');
 elsif section='locks' then
   return (select coalesce(jsonb_object_agg(bucket,locked_until),'{}'::jsonb) from public.login_failures where locked_until>now() and bucket in (select jsonb_array_elements_text(p_payload->'keys')));
 elsif section in ('authorize_access','access_done') then
   target:=(p_payload->>'user')::uuid;
   if target=p_admin or exists(select 1 from public.admin_roles where user_id=target) or not exists(select 1 from auth.users where id=target and deleted_at is null) then return '{"error":"forbidden"}';end if;
   if section='access_done' then
     delete from public.account_sessions where user_id=target;
     insert into public.admin_audit_logs(admin_user_id,action,target_type,target_id,metadata)
     values(p_admin,case when (p_payload->>'block')::boolean then 'block_member' else 'unblock_member' end,'member',target,jsonb_build_object('reason',p_payload->>'reason'));
   end if;
   return '{"ok":true}';
 elsif section='batch' then
   if jsonb_array_length(p_payload->'awards') not between 1 and 100 then return '{"error":"invalid_input"}';end if;
   begin
    for item in select * from jsonb_array_elements(p_payload->'awards') loop
     res:=public.app_award_v13(p_admin,item);
     if res?'error' then raise exception 'invalid award'; end if;
    end loop;
   exception when raise_exception then return res;
   end;
   return '{"ok":true}';
 end if;
 if days not in(0,7,30,90) then return '{"error":"invalid_input"}';end if;
 since_time:=case when days=0 then '-infinity'::timestamptz else date_trunc('day',now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos' - make_interval(days=>days-1) end;
 if section='members' then
 select jsonb_agg(t) into rows_json from (
 select a.email,a.id,a.banned_until as blocked_until,case when a.banned_until>now() then 'Blocked' when a.email_confirmed_at is null then 'Unverified' else 'Verified' end as status,
 (select count(*) from public.letters l where l.creator_user_id=a.id) as letters,
 (select count(*) from public.purchases p where p.owner_key='user:'||a.id and p.status='paid') as purchases,
 (select coalesce(sum(balance),0) from public.point_sources('user:'||a.id)) as points,
 (select count(*) from public.letter_responses r join public.letters l on l.id=r.letter_id where l.creator_user_id=a.id) as responses,
 a.email_confirmed_at as verified
 from auth.users a where a.deleted_at is null and strpos(lower(coalesce(a.email,'')||' '||a.id),q)>0
 order by a.email_confirmed_at desc nulls last,a.id limit 250 offset skip_rows) t;
 elsif section='guests' then
 select jsonb_agg(t) into rows_json from (
 select 'Guest '||left(md5(l.creator_guest_id),12) as guest,(select host(address) from public.guest_networks where owner_key=l.creator_guest_id and seen_at>now()-interval '30 days') as ip_address,count(l.id) as letters,count(l.published_at) as published,
 (select count(*) from public.purchases p where p.owner_key=l.creator_guest_id and p.status='paid') as purchases,
 min(l.created_at) as first_seen,max(l.updated_at) as last_activity
 from (select creator_guest_id,published_at,created_at,updated_at,id from public.letters
 union all select owner_key,null,seen_at,seen_at,null from public.guest_networks n where seen_at>now()-interval '30 days'
 and not exists(select 1 from public.letters l where l.creator_guest_id=n.owner_key)) l where l.creator_guest_id is not null and strpos('guest '||left(md5(l.creator_guest_id),12),q)>0
 group by l.creator_guest_id order by max(l.updated_at) desc,l.creator_guest_id limit 250 offset skip_rows)t;
 elsif section='audit' then
 select jsonb_agg(t) into rows_json from (
 select a.created_at as time,coalesce(u.email,a.admin_user_id::text,'System / creator') as actor,a.action,a.target_type as entity,a.target_id as target,(select email from auth.users where id::text=coalesce(a.metadata->>'user',a.target_id::text)) as member_email
 from public.admin_audit_logs a left join auth.users u on u.id=a.admin_user_id where a.created_at>=since_time
 and strpos(lower(concat_ws(' ',a.action,a.target_type,a.target_id,u.email,a.admin_user_id)),q)>0
 order by a.created_at desc,a.id limit 250 offset skip_rows)t;
 elsif section='payments' then
 select jsonb_agg(t) into rows_json from (
 select p.created_at as time,p.product_code as plan,p.status,p.amount_minor as amount,p.currency,p.credits as points,
 coalesce(u.email,'Guest '||left(md5(p.owner_key),12)) as buyer,p.id as purchase,p.paystack_reference as reference
 from public.purchases p left join auth.users u on u.id=public.app_owner_user_v4(p.owner_key)
 where p.created_at>=since_time and strpos(lower(concat_ws(' ',p.id,p.product_code,p.status,p.paystack_reference,u.email,left(md5(p.owner_key),12))),q)>0
 order by p.created_at desc,p.id limit 250 offset skip_rows)t;
 elsif section='letters' then
 select jsonb_agg(t) into rows_json from (
 select l.created_at as time,l.template_key as design,case when l.status='published' and l.expires_at<=now() then 'expired' else l.status end status,
 case when l.published_at is null then 'Unpublished' when l.template_key<>'wax-seal' then 'Premium reveal' when c.letter_id is not null then 'Purchased point' when pu.letter_id is not null then 'Promotional point' else 'Free' end as funding,
 coalesce(u.email,'Guest '||left(md5(l.creator_guest_id),12)) as creator,
 (select count(*) from public.letter_responses r where r.letter_id=l.id) as responses,l.id as letter,coalesce(c.purchase_id,(select e.purchase_id from public.entitlements e where e.letter_id=l.id order by starts_at desc limit 1)) as purchase
 from public.letters l left join auth.users u on u.id=l.creator_user_id left join public.credit_spend c on c.letter_id=l.id left join public.point_uses pu on pu.letter_id=l.id and pu.kind='letter'
 where l.created_at>=since_time and strpos(lower(concat_ws(' ',l.id,l.status,l.template_key,u.email,c.purchase_id,left(md5(l.creator_guest_id),12))),q)>0
 order by l.created_at desc,l.id limit 250 offset skip_rows)t;
 elsif section='responses' then
 select jsonb_agg(t) into rows_json from (
 select (select email from auth.users where id=l.creator_user_id) as member_email,r.created_at as time,r.letter_id as letter,l.template_key as design,case when r.reported then 'Reported' when r.hidden then 'Hidden' else 'Private' end status
 from public.letter_responses r join public.letters l on l.id=r.letter_id where r.created_at>=since_time and strpos(lower(concat_ws(' ',r.letter_id,l.template_key,case when r.reported then 'reported' when r.hidden then 'hidden' else 'private' end)),q)>0
 order by r.created_at desc,r.id limit 250 offset skip_rows)t;
 else return '{"error":"invalid_action"}'; end if;
 return jsonb_build_object('rows',coalesce(rows_json,'[]'::jsonb));
end $$;

revoke all on function public.app_console_v37(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.app_console_v37(uuid,jsonb) to service_role;
