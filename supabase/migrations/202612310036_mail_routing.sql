-- No credentials, bodies or recipient addresses are kept in routing telemetry.
alter table public.mail_settings add column next_check timestamptz, add column routing text not null default 'auto'
 check (routing in ('auto','resend','brevo','postmark','mailgun','nodemailer'));

create table public.mail_routes(
 job text primary key, service text not null, receipt text,
 started_at timestamptz not null default now()
);
create table public.mail_signals(
 service text not null, channel text not null, result text not null,
 observed_at timestamptz not null default now(),
 attempts bigint not null default 1, failures bigint not null default 0,
 last_failure timestamptz, last_reason text,
 primary key(service,channel)
);
alter table public.mail_routes enable row level security;
alter table public.mail_signals enable row level security;
revoke all on public.mail_routes,public.mail_signals from public,anon,authenticated,service_role;

create function public.app_mail_routing_v36(p_action text,p_payload jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare
 actor uuid;
 svc text:=p_payload->>'service';
 j text:=p_payload->>'job';
 reason text:=p_payload->>'result';
 bad boolean:=reason not in ('accepted','reachable','delivered','pending');
 r public.mail_routes%rowtype;
 saved jsonb;
begin
 if p_action in ('report','configure') then
   actor:=(p_payload->>'actor')::uuid;
   if not exists(select 1 from public.admin_roles where user_id=actor and role='super_admin') then return '{"error":"admin_required"}';end if;
   if p_action='configure' then
     update public.mail_settings set routing=svc;
     insert into public.admin_audit_logs(admin_user_id,action,target_type,target_id,metadata)
     values(actor,'change_mail_route','mail_settings',actor,jsonb_build_object('routing',svc));
   end if;
   return jsonb_build_object('mode',(select routing from public.mail_settings),
    'enabled',exists(select from public.mail_settings where enabled_since<=now()),
    'signals',coalesce((select jsonb_agg(s) from public.mail_signals s),'[]'::jsonb),
    'held',(select count(*) from public.mail_routes where receipt is null and started_at<now()-interval '2 minutes'),
    'queue',(select count(*) from public.mail_outbox where state='queued'));
 elsif p_action='mode' then
   return (select to_jsonb(routing) from public.mail_settings);
 elsif p_action='reserve' then
   insert into public.mail_routes(job,service) values(j,svc) on conflict do nothing;
   if found then return '{"reserved":true}';end if;
   select * into r from public.mail_routes where job=j;
   return jsonb_build_object('reserved',false,'receipt',r.receipt,'service',r.service);
 elsif p_action='result' then
   if reason='accepted' then
     update public.mail_routes set receipt=p_payload->>'receipt' where job=j and service=svc and receipt is null;
   elsif reason<>'unknown' then
     delete from public.mail_routes where job=j and service=svc and receipt is null;
   end if;
 elsif p_action='check_due' then
   update public.mail_settings set next_check=now()+interval '15 minutes'
   where next_check is null or next_check<=now();
   return to_jsonb(found);
 elsif p_action='cleanup' then
   delete from public.mail_routes where started_at<now()-interval '30 days';
   return '{"ok":true}';
 elsif p_action='finish' then
   saved:=public.app_mail_v8('finish',p_payload);
   if saved->>'saved'='true' and p_payload->>'outcome'='accepted' then
     update public.mail_outbox set provider=svc,
       due_at=case when svc='resend' then due_at else 'infinity'::timestamptz end
       where id=(p_payload->>'id')::uuid;
   end if;
   return saved;
 elsif p_action<>'signal' then raise exception 'Invalid action';
 end if;
 insert into public.mail_signals as s(service,channel,result,failures,last_failure,last_reason)
 values(svc,p_payload->>'channel',reason,bad::int,case when bad then now() end,case when bad then reason end)
 on conflict(service,channel) do update set result=excluded.result,observed_at=now(),attempts=s.attempts+1,
 failures=s.failures+excluded.failures,last_failure=coalesce(excluded.last_failure,s.last_failure),
 last_reason=coalesce(excluded.last_reason,s.last_reason);
 return '{"ok":true}';
end $$;
revoke all on function public.app_mail_routing_v36(text,jsonb) from public,anon,authenticated;
grant execute on function public.app_mail_routing_v36(text,jsonb) to service_role;
