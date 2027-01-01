-- Resends never accept content, create purchases or record trial usage.
create function public.app_resend_v48(p_owner text,p_id uuid,p_limit int,p_mode text,p_hash text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare uid uuid:=public.app_owner_user_v4(p_owner); l public.letters%rowtype; usage jsonb;
begin
 if uid is null or not public.app_active_account_v4(uid) then return '{"error":"sign_in_required"}';end if;
 if p_mode is null or p_mode not in ('check','rotate','permanent') then return '{"error":"invalid_input"}';end if;
 perform public.app_lock_guest_v4(p_owner);
 select * into l from public.letters where id=p_id and creator_user_id=uid and status in ('published','expired') and published_at is not null for update;
 if not found then return '{"error":"not_found"}';end if;
 usage:=public.app_credit_usage_v9(p_owner,p_limit,null);
 if coalesce((usage->>'remaining')::int,0)<1 and coalesce((usage->>'credits')::bigint,0)<10 and coalesce(public.app_access_v28(p_owner)->>'plan','')='' then
 return '{"eligible":false}';end if;
 perform 1 from public.letter_access_tokens where letter_id=p_id and revoked_at is null for update;
 if not found then return '{"error":"not_found"}';end if;
 if p_mode='check' then return '{"eligible":true}';end if;
 if p_mode='rotate' then
  if p_hash is null or p_hash!~'^[a-f0-9]{64}$' then return '{"error":"invalid_input"}';end if;
  update public.letter_access_tokens set token_hash=p_hash,created_at=now(),last_accessed_at=null where letter_id=p_id and revoked_at is null;
  if l.expires_at is not null then l.expires_at:=now()+interval '72 hours';end if;
 else
  if l.expires_at is null then return '{"error":"invalid_state"}';end if;
  l.expires_at:=null;
 end if;
 update public.letters set status='published',expires_at=l.expires_at,updated_at=now(),free_link_duration_seconds=case when l.expires_at is null then null else free_link_duration_seconds end where id=p_id;
 insert into public.admin_audit_logs(action,target_type,target_id,metadata) values(case when p_mode='rotate' then 'creator_rotate' else 'creator_remove_expiry' end,'letter',p_id,jsonb_build_object('owner',uid));
 return jsonb_build_object('eligible',true,'expiresAt',l.expires_at);
end $$;
revoke all on function public.app_resend_v48(text,uuid,int,text,text) from public,anon,authenticated;
grant execute on function public.app_resend_v48(text,uuid,int,text,text) to service_role;

-- Freeze published openings. Changing an opening requires a separate draft.
alter function public.app_reveals_v25(text,jsonb) rename to reveal_core_v48;
revoke all on function public.reveal_core_v48(text,jsonb) from public,anon,authenticated,service_role;
create function public.app_reveals_v25(p_action text,p_payload jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
begin
 if p_action='set_letter_reveal' then
  perform public.app_lock_guest_v4(p_payload->>'owner');
  perform 1 from public.letters where id=(p_payload->>'letterId')::uuid and status='draft' for update;
  if not found then return '{"error":"not_found"}';end if;
 end if;
 return public.reveal_core_v48(p_action,p_payload);
end $$;
revoke all on function public.app_reveals_v25(text,jsonb) from public,anon,authenticated;
grant execute on function public.app_reveals_v25(text,jsonb) to service_role;

alter function public.app_console_v37(uuid,jsonb) rename to console_core_v48;
revoke all on function public.console_core_v48(uuid,jsonb) from public,anon,authenticated,service_role;
create function public.app_console_v37(p_admin uuid,p_payload jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare result jsonb; rowdata jsonb; enriched jsonb:='[]'; owner_key text; a jsonb; usage jsonb; g jsonb; e jsonb;
begin
 result:=public.console_core_v48(p_admin,p_payload);
 if p_payload->>'section' is distinct from 'members' or result?'error' then return result;end if;
 for rowdata in select * from jsonb_array_elements(result->'rows') loop
  owner_key:='user:'||(rowdata->>'id');
  a:=public.app_access_v28(owner_key);
  usage:=public.app_credit_usage_v9(owner_key,coalesce((p_payload->>'trialLimit')::int,1),null);
  g:=public.app_group_enterprise_v24('group_list',jsonb_build_object('userId',rowdata->>'id'))->'allowance';
  e:=public.app_group_enterprise_v24('org_list',jsonb_build_object('userId',rowdata->>'id'))->'allowance';
  enriched:=enriched||jsonb_build_array(rowdata||jsonb_build_object(
   'groups_left',g->'remaining','campaigns_left',e->'remaining','plan',coalesce(nullif(a->>'plan',''),'Free'),'plan_ends',a->>'ends','refresh',a->>'refresh',
   'letters_left',a->'letters','add_ons_left',a->'extras','trial_left',usage->'remaining',
   'purchased_credits',coalesce((usage->>'purchasedPoints')::bigint,0),
   'granted_credits',coalesce((usage->>'credits')::bigint,0)-coalesce((usage->>'purchasedPoints')::bigint,0),
   'credit_letters',floor((rowdata->>'points')::numeric/10)));
 end loop;
 return jsonb_build_object('rows',enriched);
end $$;
revoke all on function public.app_console_v37(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.app_console_v37(uuid,jsonb) to service_role;
