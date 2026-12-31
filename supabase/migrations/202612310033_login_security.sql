-- One personal Gmail mailbox per new account. Existing identities stay intact.
create function public.dearly_gmail_key(address text) returns text
language sql immutable strict set search_path=pg_catalog as $$
 select case when lower(split_part(btrim(address),'@',2)) in ('gmail.com','googlemail.com')
 then replace(split_part(lower(split_part(btrim(address),'@',1)),'+',1),'.','') end
$$;
create function public.guard_gmail_registration() returns trigger language plpgsql security definer
set search_path=pg_catalog,public,pg_temp as $$
declare k text:=public.dearly_gmail_key(new.email);
begin
 if k is null then return new;end if;
 if tg_op='UPDATE' and new.email is not distinct from old.email then return new;end if;
 if k='' or position('+' in split_part(new.email,'@',1))>0 then
   raise exception 'Use a primary Gmail address' using errcode='23514';
 end if;
 perform pg_advisory_xact_lock(hashtextextended('gmail:'||k,33));
 if exists(select 1 from auth.users u where u.id<>new.id and u.deleted_at is null and public.dearly_gmail_key(u.email)=k) then
   raise exception 'Mailbox unavailable' using errcode='23505';
 end if;
 return new;
end $$;
create trigger dearly_guard_gmail before insert or update of email on auth.users
for each row execute function public.guard_gmail_registration();

create table public.login_policy(
 id int primary key check(id=1), attempts int not null check(attempts between 3 and 20),
 window_minutes int not null check(window_minutes between 1 and 1440),
 lock_minutes int not null check(lock_minutes between 1 and 1440));
insert into public.login_policy values(1,5,15,15);
create table public.login_failures(
 bucket text primary key, failures int not null default 0, started timestamptz not null default now(),
 locked_until timestamptz, lease uuid, lease_until timestamptz);
alter table public.login_policy enable row level security;
alter table public.login_failures enable row level security;
revoke all on public.login_policy,public.login_failures from public,anon,authenticated;
create function public.app_login_guard_v33(p_action text,p_payload jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare
 policy public.login_policy%rowtype;
 state public.login_failures%rowtype;
 k text:=p_payload->>'bucket'; ticket uuid:=(p_payload->>'ticket')::uuid;
 actor uuid:=(p_payload->>'admin')::uuid;
begin
 if p_action in ('policy','configure') then
   if not exists(select 1 from public.admin_roles where user_id=actor and role='super_admin') then return '{"error":"admin_required"}';end if;
   select * into policy from public.login_policy where id=1 for update;
   if p_action='configure' then
    update public.login_policy set attempts=(p_payload->>'attempts')::int, window_minutes=(p_payload->>'window_minutes')::int,lock_minutes=(p_payload->>'lock_minutes')::int where id=1;
    insert into public.admin_audit_logs(admin_user_id,action,target_type,target_id,metadata)
    values(actor,'change_login_policy','login_policy',actor,jsonb_build_object('before',to_jsonb(policy),'after',p_payload));
   end if;
   return (select to_jsonb(p) from public.login_policy p where id=1);
 end if;
 if k is null or k !~ '^[a-zA-Z0-9_-]{43}$' then return '{"error":"invalid_input"}';end if;
 perform pg_advisory_xact_lock(hashtextextended(k,33));
 if p_action='reset' then delete from public.login_failures where bucket=k;return '{}';end if;
 if ticket is null then return '{"error":"invalid_input"}';end if;
 select * into policy from public.login_policy where id=1;
 if p_action='begin' then
   if random()<0.01 then delete from public.login_failures where started<now()-interval '3 days' and coalesce(lease_until,started)<now() and coalesce(locked_until,started)<now();end if;
   insert into public.login_failures(bucket) values(k) on conflict do nothing;
 end if;
 select * into state from public.login_failures where bucket=k for update;
 if not found then return '{"error":"rate_limited"}';end if;
 if p_action='begin' then
   if state.locked_until>now() then return '{"error":"account_locked"}';end if;
   if state.lease_until>now() then return '{"error":"rate_limited"}';end if;
   if state.locked_until is not null or state.started+make_interval(mins=>policy.window_minutes)<=now() then
     update public.login_failures set failures=0,started=now(),locked_until=null where bucket=k;
   end if;
   update public.login_failures set lease=ticket,lease_until=now()+interval '45 seconds' where bucket=k;
 elsif ticket is distinct from state.lease then return '{"error":"rate_limited"}';
 elsif p_action='success' then delete from public.login_failures where bucket=k;
 elsif p_action='cancel' then update public.login_failures set lease=null,lease_until=null where bucket=k;
 elsif p_action='fail' then
   update public.login_failures set failures=failures+1,lease=null,lease_until=null,
   locked_until=case when failures+1>=policy.attempts then now()+make_interval(mins=>policy.lock_minutes) end where bucket=k;
   if state.failures+1>=policy.attempts then return '{"error":"account_locked"}';end if;
 else return '{"error":"invalid_input"}';end if;
 return '{}';
end $$;
revoke all on function public.dearly_gmail_key(text),public.guard_gmail_registration(),public.app_login_guard_v33(text,jsonb) from public,anon,authenticated;
grant execute on function public.app_login_guard_v33(text,jsonb) to service_role;
notify pgrst,'reload schema';
