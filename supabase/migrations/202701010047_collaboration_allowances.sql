-- One charge per unique letter/campaign, at first successful publication/launch.
create table public.collaboration_usage (
 member uuid not null references auth.users(id) on delete cascade,
 kind text not null check(kind in ('group','enterprise')),
 item uuid not null,
 purchase uuid,
 period_start timestamptz,
 recorded_at timestamptz not null default now(),
 primary key(kind,item)
);
create index collaboration_period on public.collaboration_usage(member,kind,purchase,period_start);
alter table public.collaboration_usage enable row level security;
revoke all on public.collaboration_usage from public,anon,authenticated,service_role;
do $$ begin
 if exists(select 1 from pg_roles where rolname='dearly_snapshot') then
 grant select on public.collaboration_usage to dearly_snapshot;
 create policy snapshot_read on public.collaboration_usage for select to dearly_snapshot using(true);
 end if;
end $$;

alter function public.app_group_enterprise_v24(text,jsonb) rename to collaboration_core_v47;
revoke all on function public.collaboration_core_v47(text,jsonb) from public,anon,authenticated,service_role;
create function public.app_group_enterprise_v24(p_action text,p_payload jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare
 u uuid; k text; item_id uuid; result jsonb; a jsonb; cap int; used int;
 pass uuid; started timestamptz; consuming boolean:=p_action in ('group_publish','campaign_launch');
begin
 if p_action not in ('group_publish','campaign_launch','group_list','org_list') then
  return public.collaboration_core_v47(p_action,p_payload);
 end if;
 u:=(p_payload->>'userId')::uuid;
 if u is null then return '{"error":"sign_in_required"}'; end if;
 k:=case when p_action in ('group_publish','group_list') then 'group' else 'enterprise' end;
 if consuming then
  perform pg_advisory_xact_lock(hashtextextended('collaboration:'||u||':'||k,47));
  if k='enterprise' then
   item_id:=(p_payload->>'campaignId')::uuid;
   perform 1 from public.enterprise_campaigns where id=item_id for update;
  else item_id:=(p_payload->>'groupId')::uuid; end if;
 end if;
 -- Existing permissions, moderation and status checks run before charging.
 result:=public.collaboration_core_v47(p_action,p_payload);
 if result ? 'error' then return result; end if;
 a:=public.app_access_v28('user:'||u);
 pass:=(a->>'purchase')::uuid; started:=(a->>'started')::timestamptz;
 cap:=case a->>'plan'
  when 'Basic' then case when k='group' then 2 else 1 end
  when 'Standard' then case when k='group' then 5 else 2 end
  when 'Premium' then case when k='group' then 15 else 7 end
  else 1 end;
 select count(*) into used from public.collaboration_usage c where c.member=u and c.kind=k
 and c.purchase is not distinct from pass and c.period_start is not distinct from started;
 if consuming then
  if exists(select 1 from public.collaboration_usage where kind=k and item=item_id) then return result; end if;
  if used>=cap then raise exception using errcode='P4701'; end if;
  insert into public.collaboration_usage(member,kind,item,purchase,period_start) values(u,k,item_id,pass,started);
  return result;
 end if;
 return result||jsonb_build_object('allowance',jsonb_build_object('limit',cap,'remaining',greatest(0,cap-used),'refresh',a->>'refresh'));
exception when sqlstate 'P4701' then
 -- Roll back the publication and any campaign recipient updates.
 return jsonb_build_object('error',case when pass is null then 'collaboration_trial_used' else 'collaboration_limit' end);
end $$;
revoke all on function public.app_group_enterprise_v24(text,jsonb) from public,anon,authenticated;
grant execute on function public.app_group_enterprise_v24(text,jsonb) to service_role;
