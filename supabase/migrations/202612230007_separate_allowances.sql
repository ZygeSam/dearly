-- Refuse a partially installed predecessor schema before touching data.
do $$
declare required text;
begin
 foreach required in array array[
  'public.app_owner_user_v4(text)',
  'public.app_active_account_v4(uuid)',
  'public.app_lock_guest_v4(text)',
  'public.app_publish_letter_v3(text,uuid,text,integer)',
  'public.app_claim_guest_v4(text,uuid,text)',
  'public.app_claim_guest_v5(text,uuid,text)',
  'public.app_letter_v5(text,text,uuid,jsonb)',
  'public.app_account_session_v6(text,text,uuid,text)'
 ] loop
  if to_regprocedure(required) is null then
   raise exception 'Missing earlier migration function: % (apply migrations 001-006 first)', required;
  end if;
 end loop;
end $$;

-- Separate lifetime publication allowances. Ownership transfers do not transfer
-- trial usage. Historical claimed rows have no recorded former author; retain
-- their existing account count conservatively rather than inventing history.
create table if not exists public.free_trial_publications (
 letter_id uuid primary key,
 -- Legacy RPCs accepted arbitrary owner strings. Preserve historical rows;
 -- v7 validates all new quota keys at its service boundary.
 owner_key text not null,
 published_at timestamptz not null
);
create index if not exists free_trial_publications_owner_idx on public.free_trial_publications(owner_key);
alter table public.free_trial_publications enable row level security;
revoke all on public.free_trial_publications from public,anon,authenticated;
grant select,insert,update on public.free_trial_publications to service_role;

insert into public.free_trial_publications(letter_id,owner_key,published_at)
select id,coalesce('user:'||creator_user_id::text,creator_guest_id),published_at
from public.letters where template_key='wax-seal' and published_at is not null
 and (creator_user_id is not null or creator_guest_id is not null)
on conflict(letter_id) do nothing;

-- Record successful free publications in the original transaction, including
-- older publication RPCs. Never change the ledger during a claim or deletion.
create or replace function public.app_record_trial_v7() returns trigger
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
begin
 if new.template_key='wax-seal' and new.published_at is not null then
  insert into public.free_trial_publications(letter_id,owner_key,published_at)
  values(new.id,coalesce('user:'||new.creator_user_id::text,new.creator_guest_id),new.published_at)
  on conflict(letter_id) do nothing;
 end if;
 return new;
end $$;
revoke execute on function public.app_record_trial_v7() from public,anon,authenticated;
drop trigger if exists record_trial_v7 on public.letters;
create trigger record_trial_v7 after insert or update of published_at on public.letters
for each row execute function public.app_record_trial_v7();

-- A signed, server-issued guest browser allowance key survives rotation of the
-- guest draft capability after a claim. Accounts always use their own UUID.
create or replace function public.app_trial_owner_v7(p_owner text,p_trial_owner text)
returns text language plpgsql immutable set search_path=pg_catalog,public,pg_temp as $$
begin
 if public.app_owner_user_v4(p_owner) is not null then
  if p_trial_owner is not null then return null; end if;
  return p_owner;
 end if;
 if p_owner ~ '^[a-f0-9]{64}$' and coalesce(p_trial_owner,p_owner) ~ '^[a-f0-9]{64}$' then
  return coalesce(p_trial_owner,p_owner);
 end if;
 return null;
end $$;

create or replace function public.app_trial_usage_v7(p_owner text,p_limit integer,p_trial_owner text)
returns jsonb language plpgsql stable set search_path=pg_catalog,public,pg_temp as $$
declare uid uuid; quota_key text; used integer:=0;
begin
 if p_limit is null or p_limit not between 0 and 10000 then return jsonb_build_object('error','not_configured'); end if;
 if p_owner is null then
  if p_trial_owner is not null then return jsonb_build_object('error','ownership_required'); end if;
  return jsonb_build_object('limit',p_limit,'used',0,'remaining',p_limit);
 end if;
 quota_key:=public.app_trial_owner_v7(p_owner,p_trial_owner);
 if quota_key is null then return jsonb_build_object('error','ownership_required'); end if;
 uid:=public.app_owner_user_v4(p_owner);
 if uid is not null and not public.app_active_account_v4(uid) then
  return jsonb_build_object('error','sign_in_required');
 end if;
 select count(*) into used from (
  select 1 from public.free_trial_publications where owner_key=quota_key limit p_limit
 ) t;
 return jsonb_build_object('limit',p_limit,'used',used,'remaining',p_limit-used);
end $$;

create or replace function public.app_publish_letter_v7(p_owner text,p_id uuid,p_hash text,p_free_duration_seconds integer,p_trial_limit integer,p_trial_owner text)
returns jsonb language plpgsql set search_path=pg_catalog,public,pg_temp as $$
declare uid uuid; quota_key text; l public.letters%rowtype; usage jsonb; result jsonb;
begin
 quota_key:=public.app_trial_owner_v7(p_owner,p_trial_owner);
 if quota_key is null then return jsonb_build_object('error','ownership_required'); end if;
 uid:=public.app_owner_user_v4(p_owner);
 if uid is not null and not public.app_active_account_v4(uid) then
  return jsonb_build_object('error','sign_in_required');
 end if;
 if p_trial_limit is null or p_trial_limit not between 0 and 10000 then return jsonb_build_object('error','not_configured'); end if;
 -- Serialize across rotated guest capabilities, then use the established owner
 -- lock so publish/edit/claim cannot race. No global lock.
 perform pg_advisory_xact_lock(hashtextextended('dearly-trial:'||quota_key,0));
 perform public.app_lock_guest_v4(p_owner);
 select * into l from public.letters where id=p_id and ((uid is null and creator_guest_id=p_owner) or creator_user_id=uid) for update;
 if not found then return jsonb_build_object('error','not_found'); end if;
 if l.status='published' then return jsonb_build_object('error','already_published'); end if;
 if l.status<>'draft' then return jsonb_build_object('error','invalid_state'); end if;
 if l.template_key='wax-seal' then
  usage:=public.app_trial_usage_v7(p_owner,p_trial_limit,p_trial_owner);
  if usage ? 'error' then return usage; end if;
  if (usage->>'remaining')::integer<=0 then return jsonb_build_object('error','trial_limit_reached'); end if;
 end if;
 result:=public.app_publish_letter_v3(p_owner,p_id,p_hash,p_free_duration_seconds);
 if not (result ? 'error') and l.template_key='wax-seal' then
  -- The trigger captured the publication; bind it to the stable quota key
  -- rather than the possibly rotated draft capability before committing.
  update public.free_trial_publications set owner_key=quota_key where letter_id=l.id;
  if not found then raise exception 'Publication ledger entry missing'; end if;
 end if;
 return result;
end $$;
revoke execute on function public.app_trial_owner_v7(text,text),public.app_trial_usage_v7(text,integer,text),public.app_publish_letter_v7(text,uuid,text,integer,integer,text) from public,anon,authenticated;
grant execute on function public.app_trial_owner_v7(text,text),public.app_trial_usage_v7(text,integer,text),public.app_publish_letter_v7(text,uuid,text,integer,integer,text) to service_role;
notify pgrst, 'reload schema';
