-- Additive migration. Existing published links keep their original expires_at.
-- The public web API never accepts this setting from the browser. A service-role
-- publication RPC receives the validated, operator-configured duration in seconds.
alter table public.letters add column free_link_duration_seconds integer
 check (free_link_duration_seconds between 1 and 315360000);

-- Calling this RPC also proves that the migration is present at readiness time.
create function public.app_policy_v3() returns jsonb
language sql stable set search_path=public,pg_temp as $$
 select jsonb_build_object('maxChars',max_chars)
 from letter_policy_versions where effective_from<=now()
 order by effective_from desc,version desc limit 1
$$;

-- Keep the legacy v2 RPC intact for compatible rolling deployments/rollback.
-- New publications use this bounded, atomic operation.
create function public.app_publish_letter_v3(
 p_owner text,p_id uuid,p_hash text,p_free_duration_seconds integer
) returns jsonb language plpgsql set search_path=public,pg_temp as $$
declare l letters%rowtype; policy letter_policy_versions%rowtype;
 paid_days integer; expires timestamptz;
begin
 if p_owner is null or length(p_owner)=0 then
  return jsonb_build_object('error','not_found');
 end if;
 if p_free_duration_seconds is null or p_free_duration_seconds not between 1 and 315360000 then
  return jsonb_build_object('error','not_configured');
 end if;
 if p_hash is null or p_hash !~ '^[a-f0-9]{64}$' then
  return jsonb_build_object('error','invalid_input');
 end if;
 select * into policy from letter_policy_versions where effective_from<=now()
  order by effective_from desc,version desc limit 1;
 if not found then return jsonb_build_object('error','not_configured'); end if;
 select * into l from letters where id=p_id and creator_guest_id=p_owner for update;
 if not found then return jsonb_build_object('error','not_found'); end if;
 if l.status='published' then return jsonb_build_object('error','already_published'); end if;
 if l.status<>'draft' then return jsonb_build_object('error','invalid_state'); end if;
 if length(l.message_text)>policy.max_chars then return jsonb_build_object('error','message_too_long'); end if;
 if l.template_key='wax-seal' then
  expires:=now()+make_interval(secs=>p_free_duration_seconds);
 else
  -- Payment contract terms remain immutable. Paystack is disabled by default.
  select p.duration_days into paid_days from entitlements e join purchases p on p.id=e.purchase_id
   where e.letter_id=l.id and e.owner_key=p_owner and e.entitlement_code=l.template_key
   and e.revoked_at is null and (e.ends_at is null or e.ends_at>now()) and p.status='paid'
   order by p.paid_at desc nulls last limit 1;
  if not found then return jsonb_build_object('error','premium_required'); end if;
  expires:=case when paid_days is null then null else now()+make_interval(days=>paid_days) end;
 end if;
 insert into letter_access_tokens(letter_id,token_hash) values(l.id,p_hash);
 update letters set status='published',published_at=now(),expires_at=expires,
  policy_version_id=policy.id,updated_at=now(),
  free_link_duration_seconds=case when l.template_key='wax-seal' then p_free_duration_seconds else null end
 where id=l.id;
 perform app_record_letter_status_v2(l.id,'published');
 return jsonb_build_object('expiresAt',expires);
end $$;
revoke execute on function public.app_policy_v3(),public.app_publish_letter_v3(text,uuid,text,integer) from public,anon,authenticated;
grant execute on function public.app_policy_v3(),public.app_publish_letter_v3(text,uuid,text,integer) to service_role;
