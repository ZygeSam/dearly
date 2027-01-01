-- The letter consumes the allowance. Choosing or switching a reveal is included.
update public.reveal_catalogue set credit_cost=0 where credit_cost<>0;
create or replace function public.app_publish_letter_v7(p_owner text,p_id uuid,p_hash text,p_free_duration_seconds integer,p_trial_limit integer,p_trial_owner text)
returns jsonb language plpgsql set search_path=pg_catalog,public,pg_temp as $$
declare uid uuid; quota_key text; l public.letters%rowtype; usage jsonb; policy public.letter_policy_versions%rowtype; expires timestamptz;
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

 -- Preserve a verified purchase and its original duration before counting trials.
 if l.template_key <> 'wax-seal' and exists (
   select from public.entitlements e join public.purchases p on p.id=e.purchase_id
   where e.letter_id=l.id and e.owner_key=p_owner and e.entitlement_code=l.template_key
   and e.revoked_at is null and p.status='paid'
 ) then
   return public.app_publish_letter_v3(p_owner,p_id,p_hash,p_free_duration_seconds);
 end if;
 usage:=public.app_trial_usage_v7(p_owner,p_trial_limit,p_trial_owner);
 if usage ? 'error' then return usage; end if;
 if (usage->>'remaining')::integer<=0 then return jsonb_build_object('error','trial_limit_reached'); end if;
 if uid is null and exists(select from public.guest_claims where guest_key=p_owner) then return '{"error":"ownership_required"}'; end if;
 if p_free_duration_seconds is null or p_free_duration_seconds not between 1 and 315360000 then
  return jsonb_build_object('error','not_configured');
 end if;
 if p_hash is null or p_hash !~ '^[a-f0-9]{64}$' then
  return jsonb_build_object('error','invalid_input');
 end if;
 select * into policy from letter_policy_versions where effective_from<=now()
  order by effective_from desc,version desc limit 1;
 if not found then return jsonb_build_object('error','not_configured'); end if;

 if length(l.message_text)>policy.max_chars then return '{"error":"message_too_long"}'; end if;
 expires:=now()+make_interval(secs=>p_free_duration_seconds);
 insert into public.letter_access_tokens(letter_id,token_hash) values(l.id,p_hash);
 update public.letters set status='published',published_at=now(),expires_at=expires,
 policy_version_id=policy.id,updated_at=now(),free_link_duration_seconds=p_free_duration_seconds where id=l.id;
 insert into public.free_trial_publications(letter_id,owner_key,published_at) values(l.id,quota_key,now())
 on conflict(letter_id) do update set owner_key=excluded.owner_key;
 perform public.app_record_letter_status_v2(l.id,'published');
 return jsonb_build_object('expiresAt',expires);
end $$;
