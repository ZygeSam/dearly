alter table public.group_experiences add column link_nonce text;

create function public.app_group_links_v35(p_action text,p_payload jsonb)
returns jsonb language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  g public.group_experiences%rowtype;
  result jsonb;
  nonce text := p_payload->>'linkNonce';
  uid uuid := (p_payload->>'userId')::uuid;
begin
  if p_action = 'group_detail' then
    select * into g from public.group_experiences where id=(p_payload->>'groupId')::uuid and organiser_user_id=uid and status <> 'deleted' for share;
    if not found then return '{"error":"not_found"}'; end if;
    result := public.app_group_enterprise_v24(p_action,p_payload);
    if (g.status='collecting' and g.invite_expires_at>now()) or
       (g.status='published' and (g.expires_at is null or g.expires_at>now())) then
      return result || jsonb_build_object('linkNonce',g.link_nonce,'linkHash',
        case when g.status='published' then g.public_token_hash else g.invite_token_hash end);
    end if;
    return result;
  end if;
  if length(coalesce(nonce,''))<24 then return '{"error":"invalid_input"}'; end if;
  if p_action in ('group_create','group_publish') then
    result := public.app_group_enterprise_v24(p_action,p_payload);
    if result ? 'error' then return result; end if;
    update public.group_experiences set link_nonce=nonce
      where id=coalesce(result->>'id',p_payload->>'groupId')::uuid and organiser_user_id=uid;
    return result;
  end if;
  select * into g from public.group_experiences where id=(p_payload->>'groupId')::uuid and organiser_user_id=uid for update;
  if not found then return '{"error":"not_found"}'; end if;
  if (p_action='group_unpublish' and g.status='published') or
     (p_action='group_replace_invite' and g.status='collecting') then
    update public.group_experiences set status='collecting',public_token_hash=null,
      published_at=null,invite_token_hash=p_payload->>'inviteHash',link_nonce=nonce,
      invite_expires_at=now()+interval '14 days',updated_at=now() where id=g.id;
  elsif p_action='group_replace_public' and g.status='published' and (g.expires_at is null or g.expires_at>now()) then
    update public.group_experiences set public_token_hash=p_payload->>'publicHash',link_nonce=nonce,updated_at=now() where id=g.id;
  else return '{"error":"not_found"}';
  end if;
  return '{"ok":true}';
end $$;
revoke all on function public.app_group_links_v35(text,jsonb) from public,anon,authenticated;
grant execute on function public.app_group_links_v35(text,jsonb) to service_role;
