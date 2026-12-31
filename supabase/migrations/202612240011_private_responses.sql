-- One response per account and letter. Only the creator gets an inbox.
create table public.letter_responses (
 id uuid primary key default gen_random_uuid(),
 letter_id uuid not null references public.letters(id) on delete cascade,
 author_id uuid not null references auth.users(id) on delete cascade,
 body text not null check(length(trim(body)) between 1 and 1000),
 created_at timestamptz not null default now(),
 hidden boolean not null default false, reported boolean not null default false,
 unique(letter_id,author_id)
);
create table public.response_blocks (
 creator uuid references auth.users(id) on delete cascade,
 author uuid references auth.users(id) on delete cascade,
 primary key(creator,author)
);
create table public.response_preferences (
 creator uuid primary key references auth.users(id) on delete cascade,
 enabled boolean not null default true, email boolean not null default false
);
alter table public.letter_responses enable row level security;
alter table public.response_blocks enable row level security;
alter table public.response_preferences enable row level security;
revoke all on public.letter_responses,public.response_blocks,public.response_preferences from public,anon,authenticated;
grant select,insert,update,delete on public.letter_responses,public.response_blocks,public.response_preferences to service_role;
alter table public.mail_outbox drop constraint mail_outbox_kind_check,
 add constraint mail_outbox_kind_check check(kind in ('welcome','paid','refunded','response'));

create function public.purge_letter_responses() returns trigger language plpgsql security definer
set search_path=pg_catalog,public,pg_temp as $$
begin
 delete from public.letter_responses where letter_id=new.id;
 return new;
end $$;
revoke all on function public.purge_letter_responses() from public,anon,authenticated;
create trigger purge_responses after update of status on public.letters for each row
 when(new.status='deleted') execute function public.purge_letter_responses();

create function public.app_response_v11(p_action text,p_owner text,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare uid uuid:=public.app_owner_user_v4(p_owner); lid uuid; sender uuid; rid uuid; author uuid; v jsonb;
begin
 if p_action in ('available','send') then
   select l.id,l.creator_user_id into lid,sender from public.letters l join public.letter_access_tokens t on t.letter_id=l.id
     where t.token_hash=p_payload->>'hash' and t.revoked_at is null and l.status='published'
     and (l.expires_at is null or l.expires_at>now()) for share of l,t;
   if sender is null or exists(select 1 from public.response_preferences where creator=sender and not enabled) then
     return case when p_action='available' then '{"available":false}'::jsonb else '{"error":"not_found"}'::jsonb end;
   end if;
   if p_action='available' then return '{"available":true}'; end if;
 end if;
 if uid is null or not public.app_active_account_v4(uid) then return '{"error":"sign_in_required"}'; end if;
 if p_action='send' then
   if uid=sender or exists(select 1 from public.response_blocks b where b.creator=sender and b.author=uid) then
     return '{"error":"not_found"}';
   end if;
   insert into public.letter_responses(letter_id,author_id,body) values(lid,uid,trim(p_payload->>'body'))
     on conflict(letter_id,author_id) do nothing returning id into rid;
   if rid is null then return '{"alreadySent":true}'; end if;
   insert into public.mail_outbox(user_id,kind,event_key)
     select sender,'response','response:'||rid from public.mail_settings where enabled_since<=now()
       and exists(select 1 from public.response_preferences where creator=sender and email);
 elsif p_action='list' then
   select jsonb_build_object('enabled',enabled,'email',email) into v from public.response_preferences where creator=uid;
   return coalesce(v,'{"enabled":true,"email":false}'::jsonb)||jsonb_build_object('items',coalesce((
     select jsonb_agg(x order by x."createdAt" desc) from (
       select r.id,r.body,r.created_at as "createdAt",l.recipient_name as recipient
       from public.letter_responses r join public.letters l on l.id=r.letter_id
       where l.creator_user_id=uid and l.status<>'deleted' and not r.hidden
       order by r.created_at desc limit 50
     ) x),'[]'::jsonb));
 elsif p_action='settings' then
   insert into public.response_preferences(creator,enabled,email) values(uid,(p_payload->>'enabled')::boolean,(p_payload->>'email')::boolean)
   on conflict(creator) do update set enabled=excluded.enabled,email=excluded.email;
 elsif p_action in ('hide','report','block') then
   update public.letter_responses r set hidden=true,reported=(p_action='report')
     from public.letters l where r.letter_id=l.id and l.creator_user_id=uid and not r.hidden
     and r.id=(p_payload->>'id')::uuid returning r.author_id into author;
   if not found then return '{"error":"not_found"}'; end if;
   if p_action='block' then
     insert into public.response_blocks values(uid,author) on conflict do nothing;
     update public.letter_responses r set hidden=true from public.letters l
       where l.id=r.letter_id and l.creator_user_id=uid and r.author_id=author;
   end if;
 else return '{"error":"invalid_action"}';
 end if;
 return '{"ok":true}';
end $$;

create function public.app_admin_v11(p_action text,p_admin uuid,p_payload jsonb)
returns jsonb language plpgsql set search_path=pg_catalog,public,pg_temp as $$
declare v jsonb;
begin
 if p_action='resolve_response' then
   if not exists(select 1 from public.admin_roles where user_id=p_admin and role in ('super_admin','moderator')) then
     return '{"error":"admin_required"}'; end if;
   update public.letter_responses set reported=false where id=(p_payload->>'id')::uuid and reported;
   if not found then return '{"error":"not_found"}'; end if;
   insert into public.admin_audit_logs(admin_user_id,action,target_type,target_id)
     values(p_admin,p_action,'response',(p_payload->>'id')::uuid);
   return '{"ok":true}';
 end if;
 v:=public.app_admin_v2(p_action,p_admin,p_payload);
 if p_action='list' and not(v ? 'error') and exists(select 1 from public.admin_roles where user_id=p_admin and role in ('super_admin','moderator')) then
   v:=v||jsonb_build_object('responses',coalesce((select jsonb_agg(x) from
     (select id,body from public.letter_responses where reported order by created_at limit 50) x),'[]'::jsonb));
 end if;
 return v;
end $$;
revoke all on function public.app_response_v11(text,text,jsonb),public.app_admin_v11(text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.app_response_v11(text,text,jsonb),public.app_admin_v11(text,uuid,jsonb) to service_role;
notify pgrst,'reload schema';
