-- Aggregate operations reporting. Never return guest keys, tokens, letter text or private response bodies.
create index if not exists response_created_idx on public.letter_responses(created_at desc);
create index if not exists audit_created_idx on public.admin_audit_logs(created_at desc);
create index if not exists purchase_paid_idx on public.purchases(paid_at desc) where status='paid';
create table public.response_devices(
 id uuid primary key default gen_random_uuid(),member uuid not null references auth.users(id) on delete cascade,
 endpoint text unique not null,subscription jsonb not null,created_at timestamptz not null default now()
);
create index response_device_member on public.response_devices(member);
create table public.response_deliveries(
 id uuid primary key default gen_random_uuid(),response_id uuid not null references public.letter_responses(id) on delete cascade,
 member uuid not null references auth.users(id) on delete cascade,device uuid references public.response_devices(id) on delete cascade,
 due_at timestamptz not null default now(), attempts int not null default 0, lease uuid,
 state text not null default 'queued' check(state in ('queued','accepted','suppressed','failed'))
);
create index response_delivery_due on public.response_deliveries(due_at) where state='queued';
alter table public.response_devices enable row level security;
alter table public.response_deliveries enable row level security;
revoke all on public.response_devices,public.response_deliveries from public,anon,authenticated,service_role;
create function public.queue_response_delivery() returns trigger language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare uid uuid;
begin
 select creator_user_id into uid from public.letters where id=new.letter_id;
 if uid is null then return new; end if;
 insert into public.response_deliveries(response_id,member,device)
 select new.id,uid,id from public.response_devices where member=uid;
 -- While the regular mail worker is off, only the restricted test adapter can handle opt-in email.
 if not exists(select 1 from public.mail_settings where enabled_since<=now()) and exists(select 1 from public.response_preferences where creator=uid and email) then
   insert into public.response_deliveries(response_id,member) values(new.id,uid);
 end if;
 return new;
end $$;
create trigger queue_response_delivery after insert on public.letter_responses for each row execute function public.queue_response_delivery();

create function public.app_notifications_v15(p_action text,p_owner text,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare uid uuid:=public.app_owner_user_v4(p_owner); job public.response_deliveries%rowtype; payload jsonb; dest text; ep text:=p_payload->>'endpoint';
begin
 if p_action in ('subscribe','unsubscribe','status') then
   if uid is null or not public.app_active_account_v4(uid) then return '{"error":"sign_in_required"}'; end if;
   if p_action='subscribe' then
     if ep is null or length(ep)>2048 or not(p_payload ? 'keys') then return '{"error":"invalid_input"}'; end if;
     perform pg_advisory_xact_lock(hashtextextended(p_owner,15));
     if (select count(*) from public.response_devices where member=uid)>=8 and not exists(select 1 from public.response_devices where member=uid and endpoint=ep) then return '{"error":"rate_limited"}'; end if;
     insert into public.response_devices(member,endpoint,subscription) values(uid,ep,p_payload)
       on conflict(endpoint) do update set subscription=excluded.subscription where response_devices.member=excluded.member;
     if not found then return '{"error":"identity_changed"}'; end if;
   elsif p_action='unsubscribe' then delete from public.response_devices where member=uid and endpoint=ep;
   end if;
   return jsonb_build_object('subscribed',exists(select 1 from public.response_devices where member=uid and endpoint=ep),
    'mailLive',exists(select 1 from public.mail_settings where enabled_since<=now()),
    'testInbox',exists(select 1 from auth.users where id=uid and lower(email)=lower(p_payload->>'testInbox')));
 elsif p_action='claim' then
   select * into job from public.response_deliveries where state='queued' and due_at<=now() order by due_at,id limit 1 for update skip locked;
   if not found then return null; end if;
   select u.email into dest from auth.users u join public.letter_responses r on r.id=job.response_id
    join public.letters l on l.id=r.letter_id and l.creator_user_id=u.id
    where u.id=job.member and not r.hidden and r.created_at>now()-interval '12 hours' and public.app_active_account_v4(u.id);
   if job.device is not null then select subscription into payload from public.response_devices where id=job.device and member=job.member; end if;
   if dest is null or job.attempts>=4 or (job.device is null and
     (lower(dest) is distinct from lower(p_payload->>'testInbox') or not exists(select 1 from public.response_preferences where creator=job.member and email)))
     or (job.device is not null and payload is null) then
     update public.response_deliveries set state='suppressed' where id=job.id; return '{"skip":true}';
   end if;
   update public.response_deliveries set attempts=attempts+1,lease=gen_random_uuid(),due_at=now()+interval '2 minutes' where id=job.id returning * into job;
   return jsonb_build_object('id',job.id,'lease',job.lease,'subscription',payload,'email',case when job.device is null then dest end);
 elsif p_action='finish' then
   select * into job from public.response_deliveries where id=(p_payload->>'id')::uuid and lease=(p_payload->>'lease')::uuid and state='queued' for update;
   if not found then return '{"saved":false}'; end if;
   if p_payload->>'state'='gone' and job.device is not null then delete from public.response_devices where id=job.device;
   else update public.response_deliveries set lease=null,state=case when p_payload->>'state'='accepted' then 'accepted' when attempts>=4 then 'failed' else 'queued' end where id=job.id; end if;
   return '{"saved":true}';
 end if;
 return '{"error":"invalid_action"}';
end $$;
revoke all on function public.queue_response_delivery(),public.app_notifications_v15(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.app_notifications_v15(text,text,jsonb) to service_role;
create function public.app_operations_v15(p_admin uuid,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare section text:=coalesce(p_payload->>'section','overview');
 days int:=coalesce((p_payload->>'days')::int,30); since_time timestamptz;
 skip_rows int:=greatest(0,coalesce((p_payload->>'page')::int,0))*25;
 q text:=lower(left(trim(coalesce(p_payload->>'q','')),100)); rows_json jsonb; result jsonb;
begin
 if not exists(select 1 from public.admin_roles where user_id=p_admin and role='super_admin') then return '{"error":"admin_required"}'; end if;
 if days not in (0,7,30,90) then return '{"error":"invalid_input"}'; end if;
 since_time:=case when days=0 then '-infinity'::timestamptz else date_trunc('day',now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos' - make_interval(days=>days-1) end;
 if section='overview' then
 with published as (
 select l.id,l.template_key,l.expires_at,l.status,l.creator_user_id,
 case when l.template_key<>'wax-seal' then 'Premium reveal'
 when c.letter_id is not null then 'Purchased point'
 when u.letter_id is not null then 'Promotional point' else 'Free' end funding
 from public.letters l left join public.credit_spend c on c.letter_id=l.id
 left join public.point_uses u on u.letter_id=l.id and u.kind='letter'
 where l.published_at>=since_time
 ), orders as (select * from public.purchases where status='paid' and paid_at>=since_time),
 spend as (select purchase_id,used_at,'letter' as kind from public.credit_spend union all select purchase_id,used_at,kind from public.point_uses),
 sales as (select product_code as plan,currency,count(*) as purchases,sum(amount_minor) as amount,sum(credits) as points,count(distinct owner_key) as buyers from orders group by product_code,currency),
 daily as (
 select d::date as day,coalesce(l.n,0) as letters,coalesce(p.n,0) as purchases
 from generate_series((now() at time zone 'Africa/Lagos')::date-(case when days=7 then 6 else 13 end),(now() at time zone 'Africa/Lagos')::date,interval '1 day') d
 left join (select (published_at at time zone 'Africa/Lagos')::date as day,count(*) n from public.letters where published_at>=now()-interval '15 days' group by 1) l on l.day=d::date
 left join (select (paid_at at time zone 'Africa/Lagos')::date as day,count(*) n from orders where paid_at>=now()-interval '15 days' group by 1) p on p.day=d::date
 )
 select jsonb_build_object(
 'members',(select count(*) from auth.users where deleted_at is null and email_confirmed_at is not null),
 'guests',(select count(distinct creator_guest_id) from public.letters where creator_guest_id is not null),
 'created',(select count(*) from public.letters where created_at>=since_time),
 'published',(select count(*) from published),
 'active',(select count(*) from published where status='published' and (expires_at is null or expires_at>now())),
 'free',(select count(*) from published where funding='Free'),
 'premium',(select count(*) from published where funding='Premium reveal'),
 'paidLetters',(select count(*) from published where funding='Purchased point'),
 'promoLetters',(select count(*) from published where funding='Promotional point'),
 'purchases',(select count(*) from orders),
 'packs',(select count(*) from orders where credits>0),
 'buyers',(select count(distinct owner_key) from orders),
 'pending',(select count(*) from public.purchases where created_at>=since_time and status='pending'),
 'failed',(select count(*) from public.purchases where created_at>=since_time and status in ('abandoned','failed')),
 'refunded',(select count(*) from public.purchases where updated_at>=since_time and status in ('refunded','reversed','disputed')),
 'points',(select coalesce(sum(credits),0) from orders),
 'bonus',(select coalesce(sum(points),0) from public.point_awards where created_at>=since_time),
 'spent',(select count(*) from spend where used_at>=since_time),
 'extended',(select count(*) from spend where used_at>=since_time and kind='extension'),
 'outstanding',(select coalesce(sum(credits),0) from public.purchases where status='paid')-
 (select count(*) from spend s join public.purchases p on p.id=s.purchase_id where p.status='paid'),
 'promoBalance',(select coalesce(sum(a.points-(select count(*) from public.point_uses u where u.award_id=a.id)),0) from public.point_awards a where a.expires_at>now()),
 'responses',(select count(*) from public.letter_responses where created_at>=since_time),
 'reported',(select count(*) from public.letter_responses where reported),
 'openReports',(select count(*) from public.abuse_reports where status='open'),
 'reactions',(select count(*) from public.reactions where created_at>=since_time),
 'sentiment',coalesce((select jsonb_agg(x order by x.total desc) from (select reaction as label,count(*) total from public.reactions where created_at>=since_time group by reaction)x),'[]'),
 'types',coalesce((select jsonb_agg(x order by x.total desc) from (select template_key as label,count(*) total from published group by template_key)x),'[]'),
 'sales',coalesce((select jsonb_agg(s order by purchases desc,plan) from sales s),'[]'),
 'daily',(select jsonb_agg(t order by day) from daily t),
 'alerts',coalesce((select jsonb_agg(x) from (select (case when d.device is null then 'Test email · ' else 'Push · ' end)||d.state as label,count(*) total from public.response_deliveries d join public.letter_responses r on r.id=d.response_id where r.created_at>=since_time group by 1)x),'[]'),
 'mail',coalesce((select jsonb_agg(x) from (select state as label,count(*) total from public.mail_outbox where created_at>=since_time group by state)x),'[]')
 ) into result;
 return result;
 elsif section='members' then
 select jsonb_agg(t) into rows_json from (
 select a.email,a.id,case when a.banned_until>now() then 'Suspended' when a.email_confirmed_at is null then 'Unverified' else 'Verified' end as status,
 (select count(*) from public.letters l where l.creator_user_id=a.id) as letters,
 (select count(*) from public.purchases p where p.owner_key='user:'||a.id and p.status='paid') as purchases,
 (select coalesce(sum(balance),0) from public.point_sources('user:'||a.id)) as points,
 (select count(*) from public.letter_responses r join public.letters l on l.id=r.letter_id where l.creator_user_id=a.id) as responses,
 a.email_confirmed_at as verified
 from auth.users a where a.deleted_at is null and strpos(lower(coalesce(a.email,'')||' '||a.id),q)>0
 order by a.email_confirmed_at desc nulls last,a.id limit 26 offset skip_rows) t;
 elsif section='guests' then
 select jsonb_agg(t) into rows_json from (
 select 'Guest '||left(md5(l.creator_guest_id),12) as guest,count(*) as letters,count(l.published_at) as published,
 (select count(*) from public.purchases p where p.owner_key=l.creator_guest_id and p.status='paid') as purchases,
 min(l.created_at) as first_seen,max(l.updated_at) as last_activity
 from public.letters l where l.creator_guest_id is not null and strpos('guest '||left(md5(l.creator_guest_id),12),q)>0
 group by l.creator_guest_id order by max(l.updated_at) desc,l.creator_guest_id limit 26 offset skip_rows)t;
 elsif section='audit' then
 select jsonb_agg(t) into rows_json from (
 select a.created_at as time,coalesce(u.email,a.admin_user_id::text,'System / creator') as actor,a.action,a.target_type as entity,a.target_id as target
 from public.admin_audit_logs a left join auth.users u on u.id=a.admin_user_id where a.created_at>=since_time
 and strpos(lower(concat_ws(' ',a.action,a.target_type,a.target_id,u.email,a.admin_user_id)),q)>0
 order by a.created_at desc,a.id limit 26 offset skip_rows)t;
 elsif section='payments' then
 select jsonb_agg(t) into rows_json from (
 select p.created_at as time,p.product_code as plan,p.status,p.amount_minor as amount,p.currency,p.credits as points,
 coalesce(u.email,'Guest '||left(md5(p.owner_key),12)) as buyer,p.id as purchase,p.paystack_reference as reference
 from public.purchases p left join auth.users u on u.id=public.app_owner_user_v4(p.owner_key)
 where p.created_at>=since_time and strpos(lower(concat_ws(' ',p.id,p.product_code,p.status,p.paystack_reference,u.email,left(md5(p.owner_key),12))),q)>0
 order by p.created_at desc,p.id limit 26 offset skip_rows)t;
 elsif section='letters' then
 select jsonb_agg(t) into rows_json from (
 select l.created_at as time,l.template_key as design,case when l.status='published' and l.expires_at<=now() then 'expired' else l.status end status,
 case when l.published_at is null then 'Unpublished' when l.template_key<>'wax-seal' then 'Premium reveal' when c.letter_id is not null then 'Purchased point' when pu.letter_id is not null then 'Promotional point' else 'Free' end as funding,
 coalesce(u.email,'Guest '||left(md5(l.creator_guest_id),12)) as creator,
 (select count(*) from public.letter_responses r where r.letter_id=l.id) as responses,l.id as letter,coalesce(c.purchase_id,(select e.purchase_id from public.entitlements e where e.letter_id=l.id order by starts_at desc limit 1)) as purchase
 from public.letters l left join auth.users u on u.id=l.creator_user_id left join public.credit_spend c on c.letter_id=l.id left join public.point_uses pu on pu.letter_id=l.id and pu.kind='letter'
 where l.created_at>=since_time and strpos(lower(concat_ws(' ',l.id,l.status,l.template_key,u.email,c.purchase_id,left(md5(l.creator_guest_id),12))),q)>0
 order by l.created_at desc,l.id limit 26 offset skip_rows)t;
 elsif section='responses' then
 select jsonb_agg(t) into rows_json from (
 select r.created_at as time,r.letter_id as letter,l.template_key as design,case when r.reported then 'Reported' when r.hidden then 'Hidden' else 'Private' end status
 from public.letter_responses r join public.letters l on l.id=r.letter_id where r.created_at>=since_time and strpos(lower(concat_ws(' ',r.letter_id,l.template_key,case when r.reported then 'reported' when r.hidden then 'hidden' else 'private' end)),q)>0
 order by r.created_at desc,r.id limit 26 offset skip_rows)t;
 else return '{"error":"invalid_action"}'; end if;
 return jsonb_build_object('rows',coalesce(rows_json,'[]'::jsonb));
end $$;
revoke all on function public.app_operations_v15(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.app_operations_v15(uuid,jsonb) to service_role;

notify pgrst,'reload schema';

