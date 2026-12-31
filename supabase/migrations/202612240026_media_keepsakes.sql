-- PRD v2.0 §14 Media Storage (Cloudflare R2 + CDN) & Keepsakes
-- Strict MIME allowlist, size limits (2MB image, 5MB audio, 15MB video),
-- per-account & per-letter quotas, opaque object keys, and RLS service-role only.

create table public.media_assets (
  id uuid primary key default gen_random_uuid(),
  letter_id uuid not null references public.letters(id) on delete cascade,
  owner_key text not null,
  kind text not null check (kind in ('image','audio','video')),
  mime_type text not null check (mime_type in (
    'image/jpeg','image/png','image/webp','image/avif',
    'audio/mpeg','audio/mp4','audio/ogg','audio/webm',
    'video/mp4','video/webm'
  )),
  object_key text not null unique,
  byte_size bigint not null check (byte_size > 0 and byte_size <= 15728640),
  sha256_hex text check (sha256_hex is null or sha256_hex ~ '^[a-f0-9]{64}$'),
  status text not null default 'pending' check (status in ('pending','ready','deleted')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index media_assets_letter on public.media_assets(letter_id, status);
create index media_assets_owner on public.media_assets(owner_key, status);

alter table public.media_assets enable row level security;
revoke all on public.media_assets from public, anon, authenticated;
grant select, insert, update, delete on public.media_assets to service_role;

create function public.app_media_v26(p_action text, p_payload jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare
  v_owner text := coalesce(p_payload->>'owner','');
  v_uid uuid := public.app_owner_user_v4(v_owner);
  v_letter_id uuid;
  v_asset_id uuid;
  v_kind text := coalesce(p_payload->>'kind','');
  v_mime text := lower(trim(coalesce(p_payload->>'mimeType','')));
  v_bytes bigint := coalesce((p_payload->>'byteSize')::bigint, 0);
  v_max_bytes bigint;
  v_letter_count int := 0;
  v_letter_cap int := 5;
  v_account_bytes bigint := 0;
  v_account_cap bigint := 52428800; -- 50 MB per account
  v_obj_key text;
  v_rows jsonb;
  v_admin uuid;
begin
  if p_action = 'reserve_upload' then
    if v_uid is null or not public.app_active_account_v4(v_uid) then
      return '{"error":"sign_in_required"}';
    end if;
    v_letter_id := (p_payload->>'letterId')::uuid;
    perform public.app_lock_guest_v4(v_owner);

    if not exists(
      select 1 from public.letters
      where id = v_letter_id and creator_user_id = v_uid and status <> 'deleted'
    ) then
      return '{"error":"not_found"}';
    end if;

    -- Strict server-side size limits by media kind (2MB image, 5MB audio, 15MB video).
    if v_kind = 'image' and v_mime in ('image/jpeg','image/png','image/webp','image/avif') then
      v_max_bytes := 2097152;
    elsif v_kind = 'audio' and v_mime in ('audio/mpeg','audio/mp4','audio/ogg','audio/webm') then
      v_max_bytes := 5242880;
    elsif v_kind = 'video' and v_mime in ('video/mp4','video/webm') then
      v_max_bytes := 15728640;
    else
      return '{"error":"invalid_input"}';
    end if;

    if v_bytes <= 0 or v_bytes > v_max_bytes then
      return '{"error":"payload_too_large"}';
    end if;

    -- Extra photo pack doubles per-letter cap from 5 to 10.
    if exists(
      select 1 from public.letter_addons
      where letter_id = v_letter_id and addon_code = 'extra-photo-pack' and status = 'active'
    ) then
      v_letter_cap := 10;
    end if;

    select count(*) into v_letter_count
    from public.media_assets
    where letter_id = v_letter_id and status in ('pending','ready');
    if v_letter_count >= v_letter_cap then
      return '{"error":"media_quota_exceeded"}';
    end if;

    select coalesce(sum(byte_size), 0) into v_account_bytes
    from public.media_assets
    where owner_key = v_owner and status in ('pending','ready');
    if v_account_bytes + v_bytes > v_account_cap then
      return '{"error":"media_quota_exceeded"}';
    end if;

    v_asset_id := gen_random_uuid();
    v_obj_key := p_payload->>'objectKey';
    insert into public.media_assets(
      id, letter_id, owner_key, kind, mime_type, object_key, byte_size, status
    ) values (
      v_asset_id, v_letter_id, v_owner, v_kind, v_mime, v_obj_key, v_bytes, 'pending'
    );

    return jsonb_build_object(
      'id', v_asset_id,
      'objectKey', v_obj_key,
      'maxBytes', v_max_bytes,
      'accountUsedBytes', v_account_bytes + v_bytes,
      'accountCapBytes', v_account_cap
    );
  end if;

  if p_action = 'confirm_upload' then
    if v_uid is null or not public.app_active_account_v4(v_uid) then
      return '{"error":"sign_in_required"}';
    end if;
    v_asset_id := (p_payload->>'assetId')::uuid;
    update public.media_assets
    set status = 'ready',
        sha256_hex = nullif(p_payload->>'sha256Hex',''),
        updated_at = now()
    where id = v_asset_id and owner_key = v_owner and status = 'pending'
    returning object_key into v_obj_key;
    if v_obj_key is null then return '{"error":"not_found"}'; end if;
    return jsonb_build_object('ok', true, 'id', v_asset_id, 'objectKey', v_obj_key, 'status', 'ready');
  end if;

  if p_action = 'list_for_letter' then
    v_letter_id := (p_payload->>'letterId')::uuid;
    if not exists(
      select 1 from public.letters
      where id = v_letter_id and status <> 'deleted'
        and ((v_uid is not null and creator_user_id = v_uid)
          or (v_uid is null and creator_guest_id = v_owner))
    ) then
      return '{"error":"not_found"}';
    end if;
    select coalesce(jsonb_agg(row_to_json(t) order by "createdAt" asc), '[]'::jsonb)
    into v_rows
    from (
      select id, kind, mime_type as "mimeType", object_key as "objectKey",
             byte_size as "byteSize", status, created_at as "createdAt"
      from public.media_assets
      where letter_id = v_letter_id and status = 'ready'
    ) t;
    return jsonb_build_object('items', v_rows);
  end if;

  if p_action = 'delete_asset' then
    if v_uid is null or not public.app_active_account_v4(v_uid) then
      return '{"error":"sign_in_required"}';
    end if;
    v_asset_id := (p_payload->>'assetId')::uuid;
    update public.media_assets
    set status = 'deleted', updated_at = now()
    where id = v_asset_id and owner_key = v_owner and status <> 'deleted'
    returning object_key into v_obj_key;
    if v_obj_key is null then return '{"error":"not_found"}'; end if;
    return jsonb_build_object('ok', true, 'objectKey', v_obj_key);
  end if;

  if p_action = 'admin_summary' then
    v_admin := (p_payload->>'admin')::uuid;
    if v_admin is null or not exists(
      select 1 from public.admin_roles where user_id = v_admin and role in ('super_admin','moderator','finance')
    ) then
      return '{"error":"admin_required"}';
    end if;
    return jsonb_build_object(
      'totalAssets', (select count(*) from public.media_assets where status <> 'deleted'),
      'readyAssets', (select count(*) from public.media_assets where status = 'ready'),
      'pendingAssets', (select count(*) from public.media_assets where status = 'pending'),
      'totalBytes', (select coalesce(sum(byte_size), 0) from public.media_assets where status = 'ready'),
      'keepsakeLetters', (select count(*) from public.letter_addons where addon_code = 'keepsake-export' and status = 'active'),
      'byKind', coalesce((
        select jsonb_agg(row_to_json(t)) from (
          select kind, count(*) as assets, coalesce(sum(byte_size), 0) as bytes
          from public.media_assets
          where status = 'ready'
          group by kind order by bytes desc
        ) t
      ), '[]'::jsonb)
    );
  end if;

  return '{"error":"invalid_action"}';
end $$;

revoke execute on function public.app_media_v26(text, jsonb) from public, anon, authenticated;
grant execute on function public.app_media_v26(text, jsonb) to service_role;
notify pgrst, 'reload schema';
