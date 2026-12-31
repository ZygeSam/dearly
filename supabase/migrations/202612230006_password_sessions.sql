-- Existing letters and guest claims are untouched.
-- Password changes invalidate Dearly's opaque sessions as well as provider refresh tokens.
alter table public.account_sessions add column if not exists credential_revision text;

update public.account_sessions s set credential_revision =
  encode(sha256(convert_to(coalesce(u.encrypted_password,''),'UTF8')),'hex')
from auth.users u where u.id=s.user_id and s.credential_revision is null;

create or replace function public.app_account_session_v4(p_action text,p_hash text,p_user uuid,p_previous_hash text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare uid uuid; revision text;
begin
 if p_hash is null or p_hash !~ '^[a-f0-9]{64}$' then return jsonb_build_object('error','invalid_input'); end if;
 if p_action='open' then
  select encode(sha256(convert_to(coalesce(u.encrypted_password,''),'UTF8')),'hex')
    into revision from auth.users u where u.id=p_user
    and u.email_confirmed_at is not null and u.deleted_at is null
    and (u.banned_until is null or u.banned_until<=now());
  if not found then return jsonb_build_object('error','invalid_code'); end if;
  insert into public.account_sessions(session_hash,user_id,expires_at,credential_revision)
    values(p_hash,p_user,now()+interval '30 days',revision);
  if p_previous_hash is not null and p_previous_hash<>p_hash then
    delete from public.account_sessions where session_hash=p_previous_hash;
  end if;
  return jsonb_build_object('ok',true);
 elsif p_action='read' then
  select s.user_id into uid from public.account_sessions s join auth.users u on u.id=s.user_id
   where s.session_hash=p_hash and s.expires_at>now()
   and s.credential_revision=encode(sha256(convert_to(coalesce(u.encrypted_password,''),'UTF8')),'hex')
   and u.email_confirmed_at is not null and u.deleted_at is null
   and (u.banned_until is null or u.banned_until<=now());
  return jsonb_build_object('userId',uid);
 elsif p_action='revoke' then
  delete from public.account_sessions where session_hash=p_hash;
  return jsonb_build_object('ok',true);
 end if;
 return jsonb_build_object('error','invalid_action');
end $$;

create or replace function public.app_account_session_v6(p_action text,p_hash text,p_user uuid,p_previous_hash text)
returns jsonb language sql set search_path=pg_catalog,public,pg_temp as $$
 select public.app_account_session_v4(p_action,p_hash,p_user,p_previous_hash)
$$;
revoke execute on function public.app_account_session_v4(text,text,uuid,text), public.app_account_session_v6(text,text,uuid,text) from public,anon,authenticated;
grant execute on function public.app_account_session_v4(text,text,uuid,text), public.app_account_session_v6(text,text,uuid,text) to service_role;
notify pgrst, 'reload schema';
