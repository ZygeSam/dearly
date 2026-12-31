-- Account-only archives and bounded free publication trials.
-- Historic free publications count, even if expired, revoked, or deleted.
-- Both indexes also cover claimed letters after ownership transfer.
create index letters_guest_free_publications_idx on public.letters(creator_guest_id)
 where creator_guest_id is not null and template_key='wax-seal' and published_at is not null;
create index letters_account_free_publications_idx on public.letters(creator_user_id)
 where creator_user_id is not null and template_key='wax-seal' and published_at is not null;

-- Archive and management are account-only; guests retain the draft operations
-- needed by the composer. The existing narrowly scoped service RPC implements
-- unchanged ownership, state transitions, deletion and anonymous resolution.
create function public.app_letter_v5(p_action text,p_owner text,p_id uuid,p_payload jsonb)
returns jsonb language plpgsql set search_path=public,pg_temp as $$
declare uid uuid; state text;
begin
 if p_action='public' then return app_letter_v2(p_action,null,null,p_payload); end if;
 if p_action not in ('create','read','update','list','rotate','revoke','delete') then
  return jsonb_build_object('error','invalid_action');
 end if;
 uid:=app_owner_user_v4(p_owner);
 if uid is not null then
  if not app_active_account_v4(uid) then return jsonb_build_object('error','sign_in_required'); end if;
 elsif p_owner is null or p_owner !~ '^[a-f0-9]{64}$' then
  return jsonb_build_object('error','ownership_required');
 else
  if p_action in ('list','rotate','revoke') then return jsonb_build_object('error','sign_in_required'); end if;
  if p_action in ('read','delete') then
   -- Serialize a guest draft read/delete with publishing and claiming.
   perform app_lock_guest_v4(p_owner);
   select status into state from letters where id=p_id and creator_guest_id=p_owner;
   if not found then return jsonb_build_object('error','not_found'); end if;
   if state<>'draft' then return jsonb_build_object('error','sign_in_required'); end if;
  end if;
 end if;
 return app_letter_v2(p_action,p_owner,p_id,p_payload);
end $$;

-- Scan at most the configured number of indexed rows. "Used" is capped at
-- the limit; remaining is exact, including after a lowered configuration.
create function public.app_trial_usage_v5(p_owner text,p_limit integer)
returns jsonb language plpgsql stable set search_path=public,pg_temp as $$
declare uid uuid; used integer:=0;
begin
 if p_limit is null or p_limit not between 0 and 10000 then return jsonb_build_object('error','not_configured'); end if;
 uid:=app_owner_user_v4(p_owner);
 if uid is not null then
  if not app_active_account_v4(uid) then return jsonb_build_object('error','sign_in_required'); end if;
  select count(*) into used from (
   select 1 from letters where creator_user_id=uid and template_key='wax-seal' and published_at is not null limit p_limit
  ) t;
 elsif p_owner is not null then
  if p_owner !~ '^[a-f0-9]{64}$' then return jsonb_build_object('error','ownership_required'); end if;
  select count(*) into used from (
   select 1 from letters where creator_guest_id=p_owner and template_key='wax-seal' and published_at is not null limit p_limit
  ) t;
 end if;
 return jsonb_build_object('limit',p_limit,'used',used,'remaining',p_limit-used);
end $$;

-- The trial check and publish occur in the same database transaction. An owner
-- lock protects competing publications on different letters, and a row lock
-- prevents a concurrent template edit between the check and publication.
create function public.app_publish_letter_v5(p_owner text,p_id uuid,p_hash text,p_free_duration_seconds integer,p_trial_limit integer)
returns jsonb language plpgsql set search_path=public,pg_temp as $$
declare uid uuid; l letters%rowtype; usage jsonb; result jsonb;
begin
 if p_owner is null then return jsonb_build_object('error','ownership_required'); end if;
 uid:=app_owner_user_v4(p_owner);
 if uid is not null then
  if not app_active_account_v4(uid) then return jsonb_build_object('error','sign_in_required'); end if;
 elsif p_owner !~ '^[a-f0-9]{64}$' then return jsonb_build_object('error','ownership_required');
 end if;
 if p_trial_limit is null or p_trial_limit not between 0 and 10000 then return jsonb_build_object('error','not_configured'); end if;
 perform app_lock_guest_v4(p_owner);
 select * into l from letters where id=p_id and ((uid is null and creator_guest_id=p_owner) or creator_user_id=uid) for update;
 if not found then return jsonb_build_object('error','not_found'); end if;
 if l.status='published' then return jsonb_build_object('error','already_published'); end if;
 if l.status<>'draft' then return jsonb_build_object('error','invalid_state'); end if;
 if l.template_key='wax-seal' then
  usage:=app_trial_usage_v5(p_owner,p_trial_limit);
  if usage ? 'error' then return usage; end if;
  if (usage->>'remaining')::integer<=0 then return jsonb_build_object('error','trial_limit_reached'); end if;
 end if;
 result:=app_publish_letter_v3(p_owner,p_id,p_hash,p_free_duration_seconds);
 return result;
end $$;

-- A claim transfers historical publication rows, including deleted tombstones.
-- Lock account first, then guest (inside v4) so its count cannot race publishing.
create function public.app_claim_guest_v5(p_guest text,p_user uuid,p_action text)
returns jsonb language plpgsql set search_path=public,pg_temp as $$
declare result jsonb;
begin
 if p_action='claim' then
  perform app_lock_guest_v4('user:'||p_user::text);
 end if;
 result:=app_claim_guest_v4(p_guest,p_user,p_action);
 if p_action='available' and not (result ? 'error') and not coalesce((result->>'available')::boolean,false)
  and not exists(select 1 from guest_claims where guest_key=p_guest)
  and exists(select 1 from letters where creator_guest_id=p_guest and template_key='wax-seal' and published_at is not null)
 then return jsonb_build_object('available',true); end if;
 return result;
end $$;

create function public.app_policy_v5() returns jsonb language sql stable set search_path=public,pg_temp as $$
 select app_policy_v5()
$$;
revoke execute on function public.app_letter_v5(text,text,uuid,jsonb),public.app_trial_usage_v5(text,integer),public.app_publish_letter_v5(text,uuid,text,integer,integer),public.app_claim_guest_v5(text,uuid,text),public.app_policy_v5() from public,anon,authenticated;
grant execute on function public.app_letter_v5(text,text,uuid,jsonb),public.app_trial_usage_v5(text,integer),public.app_publish_letter_v5(text,uuid,text,integer,integer),public.app_claim_guest_v5(text,uuid,text),public.app_policy_v5() to service_role;
