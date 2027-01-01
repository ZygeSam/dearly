create table public.support_requests (
 id uuid primary key default gen_random_uuid(),
 receipt_hash text not null unique check(receipt_hash ~ '^[a-f0-9]{64}$'),
 category text not null check(category in ('support','feedback','suggestion')),
 email text check(length(email)<=254),
 message text not null check(length(trim(message)) between 5 and 3000),
 status text not null default 'new' check(status in ('new','reviewing','answered','resolved')),
 reply text not null default '' check(length(reply)<=3000),
 revision integer not null default 0,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
alter table public.support_requests enable row level security;
revoke all on public.support_requests from public,anon,authenticated,service_role;
create index support_recent on public.support_requests(created_at desc);
do $$ begin
 if exists(select from pg_roles where rolname='dearly_snapshot') then
 grant select on public.support_requests to dearly_snapshot;
 create policy snapshot_read on public.support_requests for select to dearly_snapshot using (true);
 end if;
end $$;
create function public.app_support_v41(p_admin uuid,p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare r public.support_requests%rowtype; result jsonb; since_day timestamptz; q text; state text;
begin
 if p_action='submit' then
 insert into public.support_requests(receipt_hash,category,email,message)
 values(p_data->>'hash',p_data->>'category',nullif(p_data->>'email',''),p_data->>'message');
 return '{"ok":true}';
 elsif p_action='lookup' then
 select * into r from public.support_requests where receipt_hash=p_data->>'hash';
 if not found then return '{"error":"not_found"}';end if;
 return jsonb_build_object('status',r.status,'category',r.category,'reply',r.reply,'created',r.created_at);
 end if;
 if not exists(select from public.admin_roles where user_id=p_admin and role='super_admin') then return '{"error":"admin_required"}';end if;
 if p_action='save' then
 if p_data->>'status'='answered' and coalesce(trim(p_data->>'reply'),'')='' then return '{"error":"invalid_input"}';end if;
 update public.support_requests set revision=revision+1,updated_at=now(),status=p_data->>'status',reply=p_data->>'reply'
 where id=(p_data->>'id')::uuid and revision=(p_data->>'revision')::int returning * into r;
 if not found then return '{"conflict":true}'; end if;
 insert into public.admin_audit_logs(admin_user_id,action,target_type,target_id,metadata) values(p_admin,'support_update','support',r.id,jsonb_build_object('status',r.status,'revision',r.revision));
 return '{"ok":true}';
 elsif p_action='list' then
 q:=lower(trim(coalesce(p_data->>'query','')));state:=coalesce(p_data->>'status','');
 with filtered as (select * from public.support_requests where (state='' or status=state)
 and (q='' or strpos(lower(concat_ws(' ',category,email,message,reply,id)),q)>0))
 select jsonb_build_object('total',(select count(*) from filtered),'fresh',(select count(*) from public.support_requests where status='new'),
 'rows',coalesce((select jsonb_agg(to_jsonb(t)-'receipt_hash' order by t.created_at desc) from
 (select * from filtered order by created_at desc limit 20 offset greatest(0,(p_data->>'offset')::int)) t),'[]')) into result;
 return result;
 elsif p_action='funnel' then
 since_day:=now()-make_interval(days=>least(90,greatest(1,(p_data->>'days')::int)));
 with events as (select properties->>'journey' j,event_name e,created_at t,properties->>'source' source from public.analytics_events where created_at>=since_day and properties ? 'journey'),
 starts as (select j,min(t) a from events where e='landing_view' group by j),
 writes as (select s.j,min(t) b from starts s join events using(j) where e='write_click' and t>=a group by s.j),
 choices as (select w.j,min(t) c from writes w join events using(j) where e='opening_chosen' and t>=b group by w.j),
 previews as (select x.j,min(t) d from choices x join events using(j) where e='preview_started' and t>=c group by x.j),
 sends as (select v.j,min(t) f from previews v join events using(j) where e='letter_published' and t>=d group by v.j),
 shares as (select distinct j from sends join events using(j) where e='share_action' and source='creator' and t>=f),
 readers as (select j,min(t) a from events where e='recipient_opened' group by j),
 opened as (select rd.j,min(t) b from readers rd join events using(j) where e='reveal_completed' and t>=a group by rd.j)
 select jsonb_build_object('creator',jsonb_build_array((select count(*) from starts),(select count(*) from writes),(select count(*) from choices),(select count(*) from previews),(select count(*) from sends),(select count(*) from shares)),
 'reader',jsonb_build_array((select count(*) from readers),(select count(*) from opened),(select count(distinct j) from opened join events using(j) where e='appreciated' and t>=b)),
 'conversions',(select count(distinct j) from readers join events using(j) where e='create_from_recipient' and t>=a),
 'accounts',(select count(*) from auth.users where email_confirmed_at>=since_day),
 'sales',(select count(*) from public.purchases where status='paid' and paid_at>=since_day),
 'published',(select count(*) from public.letters where published_at>=since_day)) into result;
 return result;
 end if;
 return '{"error":"invalid_input"}';
end $$;
revoke all on function public.app_support_v41(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.app_support_v41(uuid,text,jsonb) to service_role;
