-- Aggregate operational metrics. No tokens, mail bodies or subscriber addresses.
create function public.app_infrastructure_v39(p_admin uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare checks jsonb:='[]'; jobs jsonb:='[]'; backup jsonb;
begin
 if not exists(select from public.admin_roles where user_id=p_admin and role='super_admin') then
 return '{"error":"admin_required"}'; end if;
 if to_regclass('dearly_ops.health_log') is not null then
 execute 'select coalesce(jsonb_agg(t),''[]'') from (select checked_at,healthy, (metrics->>''connections'')::int as connections,(metrics->>''blocked'')::int as blocked,(metrics->>''bytes'')::bigint as bytes from dearly_ops.health_log order by checked_at desc limit 96)t' into checks;
 end if;
 if to_regclass('cron.job_run_details') is not null then
 execute 'select coalesce(jsonb_agg(t),''[]'') from (select j.jobname,j.active,j.schedule,d.status,d.start_time,d.end_time from cron.job j left join cron.job_run_details d using(jobid) where j.jobname like ''dearly-%'' order by d.start_time desc nulls first limit 120)t' into jobs;
 end if;
 if to_regclass('dearly_ops.backup_receipts') is not null then
 execute 'select jsonb_build_object(''uploaded_at'',uploaded_at,''run_id'',run_id) from dearly_ops.backup_receipts order by uploaded_at desc limit 1' into backup;
 end if;
 return jsonb_build_object('checks',checks,'jobs',jobs,'backup',backup,'bytes',pg_database_size(current_database()),'devices',(select count(*) from public.response_devices),
 'unprotected',(select count(*) from pg_tables where schemaname='public' and tablename<>'dearly_migrations' and not rowsecurity),
 'queues',(select coalesce(jsonb_agg(t),'[]') from (select 'Email' channel,state,count(*) total from public.mail_outbox group by state union all select case when device is null then 'Response email' else 'Web Push' end,state,count(*) from public.response_deliveries group by 1,2)t));
end $$;
revoke all on function public.app_infrastructure_v39(uuid) from public,anon,authenticated;
grant execute on function public.app_infrastructure_v39(uuid) to service_role;
notify pgrst,'reload schema';
