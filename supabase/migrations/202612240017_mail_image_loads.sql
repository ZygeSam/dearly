-- Optional image-load reporting for new member mail. No historical backfill.
create table public.mail_image_consent (
  member uuid primary key references auth.users(id) on delete cascade,
  opted_at timestamptz not null default now()
);
create table public.mail_image_loads (
  mail uuid primary key references public.mail_outbox(id) on delete cascade,
  member uuid not null references public.mail_image_consent(member) on delete cascade,
  token uuid not null unique default gen_random_uuid(),
  expires_at timestamptz not null default now()+interval '30 days',
  loaded boolean not null default false
);
create index mail_image_expiry on public.mail_image_loads(expires_at);
create index mail_image_member on public.mail_image_loads(member);
alter table public.mail_image_consent enable row level security;
alter table public.mail_image_loads enable row level security;
revoke all on public.mail_image_consent,public.mail_image_loads from public,anon,authenticated,service_role;

create function public.app_mail_images_v17(p_action text,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare uid uuid; pixel uuid; job public.mail_outbox%rowtype;
begin
 if p_action='load' then
   update public.mail_image_loads set loaded=true
   where token=(p_payload->>'token')::uuid and not loaded and expires_at>now();
   return '{}'::jsonb;
 elsif p_action='cleanup' then
   delete from public.mail_image_loads where mail in
    (select mail from public.mail_image_loads where expires_at<=now() order by expires_at limit 500);
   return '{}'::jsonb;
 elsif p_action='issue' then
   select * into job from public.mail_outbox where id=(p_payload->>'id')::uuid
    and lease=(p_payload->>'lease')::uuid and state='queued' and message_id is null
    and due_at>now() for update;
   if not found then return '{}'::jsonb; end if;
   perform 1 from public.mail_image_consent where member=job.user_id
    and opted_at<=job.created_at for share;
   if not found then return '{}'::jsonb; end if;
   if job.attempts=1 then
     insert into public.mail_image_loads(mail,member) values(job.id,job.user_id) on conflict(mail) do nothing;
   end if;
   select token into pixel from public.mail_image_loads where mail=job.id and expires_at>now();
   return jsonb_build_object('token',pixel);
 elsif p_action in ('status','consent') then
   uid:=(p_payload->>'member')::uuid;
   if uid is null or not public.app_active_account_v4(uid) then return '{"error":"sign_in_required"}'; end if;
   if p_action='consent' then
     if p_payload->'enabled'='true'::jsonb then
       insert into public.mail_image_consent(member) values(uid) on conflict(member) do nothing;
     elsif p_payload->'enabled'='false'::jsonb then
       delete from public.mail_image_consent where member=uid;
     else return '{"error":"invalid_input"}'; end if;
   end if;
   return jsonb_build_object('enabled',exists(select 1 from public.mail_image_consent where member=uid),
    'loads',(select count(*) from public.mail_image_loads where member=uid and loaded and expires_at>now()));
 end if;
 return '{"error":"invalid_action"}';
end $$;
revoke all on function public.app_mail_images_v17(text,jsonb) from public,anon,authenticated;
grant execute on function public.app_mail_images_v17(text,jsonb) to service_role;

-- Reuse the existing super-admin authorization and all existing report fields.
create function public.app_operations_v17(p_admin uuid,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare report jsonb; days int:=coalesce((p_payload->>'days')::int,30); since_time timestamptz;
begin
 report:=public.app_operations_v15(p_admin,p_payload);
 if report ? 'error' or coalesce(p_payload->>'section','overview')<>'overview' then return report; end if;
 since_time:=case when days=0 then '-infinity'::timestamptz else date_trunc('day',now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos' - make_interval(days=>days-1) end;
 return report||jsonb_build_object('mailImages',(
 select jsonb_build_object('accepted',count(*),'loaded',count(*) filter(where i.loaded))
 from public.mail_image_loads i join public.mail_outbox m on m.id=i.mail
 where i.expires_at>now() and m.created_at>=since_time and m.message_id is not null
 ));
end $$;
revoke all on function public.app_operations_v17(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.app_operations_v17(uuid,jsonb) to service_role;
notify pgrst,'reload schema';
