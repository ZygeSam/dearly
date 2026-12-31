-- Enable explicitly after configuring the worker. Never backfill historical mail.
create table public.mail_settings (
 singleton boolean primary key default true check(singleton),
 enabled_since timestamptz
);
insert into public.mail_settings default values;
create table public.mail_outbox (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 kind text not null check(kind in ('welcome','paid','refunded')),
 event_key text not null unique,
 amount_minor bigint, currency text, purchase_id uuid,
 created_at timestamptz not null default now(), due_at timestamptz not null default now(),
 state text not null default 'queued' check(state in ('queued','accepted','delivered','bounced','failed','unconfirmed','suppressed')),
 attempts integer not null default 0, lease uuid, provider text, message_id text,
 updated_at timestamptz not null default now()
);
create index mail_due on public.mail_outbox(due_at) where state in ('queued','accepted');
alter table public.mail_settings enable row level security;
alter table public.mail_outbox enable row level security;
revoke all on public.mail_settings,public.mail_outbox from public,anon,authenticated,service_role;

create function public.queue_member_mail() returns trigger language plpgsql security definer
set search_path=pg_catalog,public,pg_temp as $$
declare since_time timestamptz; uid uuid;
begin
 select enabled_since into since_time from public.mail_settings;
 if since_time is null or since_time>now() then return new; end if;
 if tg_table_name='account_sessions' then
   insert into public.mail_outbox(user_id,kind,event_key)
   select id,'welcome','welcome:'||id from auth.users
   where id=new.user_id and email_confirmed_at>=since_time and email_confirmed_at>now()-interval '1 day'
   on conflict(event_key) do nothing;
 elsif new.status in ('paid','refunded') and old.status is distinct from new.status then
   if new.owner_key !~ '^user:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return new; end if;
   select id into uid from auth.users where id=substring(new.owner_key from 6)::uuid;
   if uid is not null then
     insert into public.mail_outbox(user_id,kind,event_key,amount_minor,currency,purchase_id)
     values(uid,new.status,new.status||':'||new.id,new.amount_minor,new.currency,new.id)
     on conflict(event_key) do nothing;
   end if;
 end if;
 return new;
end $$;
revoke all on function public.queue_member_mail() from public,anon,authenticated;
create trigger welcome_mail after insert on public.account_sessions for each row execute function public.queue_member_mail();
create trigger purchase_mail after update of status on public.purchases for each row execute function public.queue_member_mail();

create function public.app_mail_v8(p_action text,p_payload jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare job public.mail_outbox%rowtype; recipient text; outcome text; since_time timestamptz;
begin
 if p_action='claim' then
   select enabled_since into since_time from public.mail_settings;
   if since_time is null then return null; end if;
   select * into job from public.mail_outbox
   where state in ('queued','accepted') and due_at<=now()
    and (provider is null or provider=p_payload->>'provider')
   order by due_at,id limit 1 for update skip locked;
   if not found then return null; end if;
   select email into recipient from auth.users where id=job.user_id and email_confirmed_at is not null
    and deleted_at is null and (banned_until is null or banned_until<=now());
   if job.created_at<since_time or nullif(recipient,'') is null or job.created_at<now()-interval '12 hours'
      or job.attempts>=(case when job.state='queued' then 5 else 12 end) then
     update public.mail_outbox set state=case when message_id is not null or attempts>0 then 'unconfirmed' else 'suppressed' end,
       lease=null,updated_at=now() where id=job.id;
     return jsonb_build_object('skipped',true);
   end if;
   update public.mail_outbox set lease=gen_random_uuid(),provider=p_payload->>'provider',
    attempts=attempts+1,due_at=now()+interval '2 minutes',updated_at=now()
    where id=job.id returning * into job;
   return jsonb_build_object('id',job.id,'lease',job.lease,'kind',job.kind,'to',recipient,
    'amount',job.amount_minor,'currency',job.currency,'purchaseId',job.purchase_id,'messageId',job.message_id);
 elsif p_action='finish' then
   select * into job from public.mail_outbox where id=(p_payload->>'id')::uuid and lease=(p_payload->>'lease')::uuid for update;
   if not found then return jsonb_build_object('saved',false); end if;
   outcome=p_payload->>'outcome';
   if outcome='retry' then
     outcome=case when job.attempts>=case when job.state='queued' then 5 else 12 end then 'unconfirmed' else job.state end;
   elsif outcome='accepted' and job.state='queued' and nullif(p_payload->>'messageId','') is not null then
     job.message_id=p_payload->>'messageId'; job.attempts=0;
   elsif not (job.state='accepted' and outcome in ('delivered','bounced','failed')) then
     raise exception 'Invalid mail transition';
   end if;
   update public.mail_outbox set state=outcome,lease=null,message_id=job.message_id,attempts=job.attempts,
     due_at=now()+make_interval(mins=>least(60,1<<greatest(0,job.attempts-1))),updated_at=now()
     where id=job.id;
   return jsonb_build_object('saved',true);
 end if;
 raise exception 'Unknown mail action';
end $$;
revoke all on function public.app_mail_v8(text,jsonb) from public,anon,authenticated;
grant execute on function public.app_mail_v8(text,jsonb) to service_role;
notify pgrst,'reload schema';
