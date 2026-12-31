-- PRD v2.0 §9.4 Add-on catalogue, letter entitlements, and atomic point redemption.
-- Uses dedicated addon_uses ledger (keeps point_uses constraints intact) and updates
-- point_sources(p_owner) so add-on spends are always deducted from available balances.

create table public.addon_catalogue (
  code text primary key check (code ~ '^[a-z0-9][a-z0-9-]{2,40}$'),
  name text not null,
  description text not null,
  category text not null check (category in ('personalisation','presentation','media','sharing','keepsake')),
  credit_cost int not null check (credit_cost between 1 and 100),
  illustrative_usd_cents int not null check (illustrative_usd_cents >= 0),
  max_per_letter int not null default 1 check (max_per_letter between 1 and 100),
  requires_media_storage boolean not null default false,
  active boolean not null default true,
  sort_order int not null default 100,
  updated_at timestamptz not null default now()
);

insert into public.addon_catalogue(code, name, description, category, credit_cost, illustrative_usd_cents, max_per_letter, requires_media_storage, sort_order)
values
  ('extra-photo-pack', 'Extra photo pack', 'Additional photo storage quota for a letter (activates when media storage is enabled).', 'media', 1, 100, 1, true, 10),
  ('custom-hook', 'Custom hook & punchline', 'Attach a personalised opening hook and punchline to your letter.', 'personalisation', 1, 100, 1, false, 20),
  ('custom-cover', 'Custom cover', 'Set a custom cover title and accent style for your reveal envelope.', 'personalisation', 1, 100, 1, false, 30),
  ('animated-reveal', 'Animated reveal', 'Unlock enhanced animated reveal choreography with reduced-motion fallback.', 'presentation', 2, 200, 1, false, 40),
  ('voice-note', 'Voice note', 'Voice-note quota entitlement (activates when audio storage is enabled).', 'media', 2, 200, 1, true, 50),
  ('licensed-music', 'Licensed background music', 'Select an approved ambient track to accompany the letter reveal.', 'media', 2, 200, 1, false, 60),
  ('video-message', 'Video message', 'Video message quota entitlement (activates when video storage is enabled).', 'media', 3, 300, 1, true, 70),
  ('memory-timeline', 'Memory timeline', 'Add a structured timeline of moments alongside your message.', 'presentation', 3, 300, 1, false, 80),
  ('extra-recipient', 'Extra recipient seat', 'Add an additional named recipient seat for this experience.', 'sharing', 2, 200, 20, false, 90),
  ('keepsake-export', 'Keepsake export', 'Unlock creator-controlled printable/PDF keepsake export.', 'keepsake', 3, 300, 1, false, 100),
  ('ad-free', 'Ad-free experience', 'Suppress free-tier advertising around this letter experience.', 'presentation', 1, 100, 1, false, 110)
on conflict (code) do nothing;

create table public.letter_addons (
  id uuid primary key default gen_random_uuid(),
  letter_id uuid not null references public.letters(id) on delete cascade,
  addon_code text not null references public.addon_catalogue(code),
  owner_key text not null,
  credits_spent int not null check (credits_spent >= 1),
  metadata jsonb not null default '{}'::jsonb,
  status text not null default 'active' check (status in ('active','revoked')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index letter_addons_letter on public.letter_addons(letter_id, status);
create index letter_addons_owner on public.letter_addons(owner_key, created_at desc);
-- Prevent duplicate active single-use add-ons on the same letter (stacking guard).
create unique index letter_addons_single_active
  on public.letter_addons(letter_id, addon_code)
  where status = 'active' and addon_code <> 'extra-recipient';

create table public.addon_uses (
  id uuid primary key default gen_random_uuid(),
  letter_addon_id uuid not null references public.letter_addons(id) on delete cascade,
  letter_id uuid not null references public.letters(id) on delete cascade,
  purchase_id uuid references public.purchases(id),
  award_id uuid references public.point_awards(id),
  used_at timestamptz not null default now(),
  check (num_nonnulls(purchase_id, award_id) = 1)
);
create index addon_uses_purchase on public.addon_uses(purchase_id) where purchase_id is not null;
create index addon_uses_award on public.addon_uses(award_id) where award_id is not null;
create index addon_uses_letter_addon on public.addon_uses(letter_addon_id);

alter table public.addon_catalogue enable row level security;
alter table public.letter_addons enable row level security;
alter table public.addon_uses enable row level security;
revoke all on public.addon_catalogue, public.letter_addons, public.addon_uses from public, anon, authenticated;
grant select, insert, update, delete on public.addon_catalogue, public.letter_addons, public.addon_uses to service_role;

-- Update point_sources so both point_uses and addon_uses are deducted consistently everywhere.
create or replace function public.point_sources(p_owner text)
returns table(pack uuid, award uuid, balance bigint, expiry timestamptz, paid timestamptz, days int)
language sql stable security definer set search_path=pg_catalog,public,pg_temp as $$
  select
    null::uuid,
    a.id,
    a.points
      - (select count(*) from public.point_uses where award_id = a.id)
      - (select count(*) from public.addon_uses where award_id = a.id),
    a.expires_at,
    null::timestamptz,
    7
  from public.point_awards a
  where a.owner_key = p_owner and a.expires_at > now()
  union all
  select
    p.id,
    null::uuid,
    p.credits
      - (select count(*) from public.credit_spend where purchase_id = p.id)
      - (select count(*) from public.point_uses where purchase_id = p.id)
      - (select count(*) from public.addon_uses where purchase_id = p.id),
    null::timestamptz,
    p.paid_at,
    p.duration_days
  from public.purchases p
  where p.owner_key = p_owner and p.status = 'paid' and p.credits > 0
$$;

-- Revoke add-ons funded by a refunded, disputed or reversed purchase pack.
create function public.reverse_addon_uses()
returns trigger language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
begin
  update public.letter_addons la
  set status = 'revoked', updated_at = now()
  where la.status = 'active'
    and exists(
      select 1 from public.addon_uses u
      where u.letter_addon_id = la.id and u.purchase_id = new.id
    );
  return new;
end $$;

create trigger reverse_addon_uses
after update of status on public.purchases
for each row
when (old.status = 'paid' and new.status in ('refunded','disputed','reversed'))
execute function public.reverse_addon_uses();

create function public.app_addons_v20(p_action text, p_payload jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare
  v_owner text := coalesce(p_payload->>'owner','');
  v_uid uuid := public.app_owner_user_v4(v_owner);
  v_letter_id uuid;
  v_addon_code text := lower(trim(coalesce(p_payload->>'code','')));
  v_cat public.addon_catalogue%rowtype;
  v_meta jsonb := coalesce(p_payload->'metadata', '{}'::jsonb);
  v_active_count int := 0;
  v_total_bal bigint := 0;
  v_addon_id uuid;
  v_remaining int;
  v_take int;
  v_src record;
  v_i int;
  v_admin uuid;
  v_rows jsonb;
begin
  if p_action = 'catalogue' then
    select coalesce(jsonb_agg(row_to_json(t) order by sort_order, code), '[]'::jsonb)
    into v_rows
    from (
      select code, name, description, category, credit_cost as "creditCost",
             illustrative_usd_cents as "illustrativeUsdCents",
             max_per_letter as "maxPerLetter",
             requires_media_storage as "requiresMediaStorage",
             active, sort_order
      from public.addon_catalogue
      where active
    ) t;
    return jsonb_build_object('items', v_rows);
  end if;

  if p_action = 'list_for_letter' then
    if v_uid is null or not public.app_active_account_v4(v_uid) then
      return '{"error":"sign_in_required"}';
    end if;
    v_letter_id := (p_payload->>'letterId')::uuid;
    if not exists(select 1 from public.letters where id = v_letter_id and creator_user_id = v_uid) then
      return '{"error":"not_found"}';
    end if;
    select coalesce(jsonb_agg(row_to_json(t) order by "createdAt" desc), '[]'::jsonb)
    into v_rows
    from (
      select la.id, la.addon_code as code, c.name, c.category,
             la.credits_spent as "creditsSpent", la.metadata, la.status,
             la.created_at as "createdAt"
      from public.letter_addons la
      join public.addon_catalogue c on c.code = la.addon_code
      where la.letter_id = v_letter_id and la.status = 'active'
    ) t;
    return jsonb_build_object('items', v_rows);
  end if;

  if p_action = 'attach_with_points' then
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
    select * into v_cat from public.addon_catalogue where code = v_addon_code and active;
    if not found then return '{"error":"product_unavailable"}'; end if;

    select count(*) into v_active_count
    from public.letter_addons
    where letter_id = v_letter_id and addon_code = v_addon_code and status = 'active';
    if v_active_count >= v_cat.max_per_letter then
      return '{"error":"already_entitled"}';
    end if;

    select coalesce(sum(balance), 0) into v_total_bal
    from public.point_sources(v_owner) where balance > 0;
    if v_total_bal < v_cat.credit_cost then
      return '{"error":"trial_limit_reached"}';
    end if;

    insert into public.letter_addons(letter_id, addon_code, owner_key, credits_spent, metadata)
    values (v_letter_id, v_addon_code, v_owner, v_cat.credit_cost, v_meta)
    returning id into v_addon_id;

    -- Spend promo points (earliest expiry) first, then oldest purchased packs (FIFO).
    v_remaining := v_cat.credit_cost;
    for v_src in
      select * from public.point_sources(v_owner)
      where balance > 0
      order by expiry nulls last, paid, pack, award
    loop
      exit when v_remaining <= 0;
      if v_src.pack is not null then
        perform 1 from public.purchases where id = v_src.pack and status = 'paid' for update;
        if not found then continue; end if;
      end if;
      v_take := least(v_remaining, v_src.balance::int);
      for v_i in 1..v_take loop
        insert into public.addon_uses(letter_addon_id, letter_id, purchase_id, award_id)
        values (v_addon_id, v_letter_id, v_src.pack, v_src.award);
      end loop;
      v_remaining := v_remaining - v_take;
    end loop;

    if v_remaining > 0 then
      raise exception 'Insufficient concurrent balance';
    end if;

    return jsonb_build_object(
      'id', v_addon_id,
      'code', v_addon_code,
      'creditsSpent', v_cat.credit_cost,
      'status', 'active'
    );
  end if;

  if p_action = 'update_payload' then
    if v_uid is null or not public.app_active_account_v4(v_uid) then
      return '{"error":"sign_in_required"}';
    end if;
    v_addon_id := (p_payload->>'id')::uuid;
    update public.letter_addons la
    set metadata = v_meta, updated_at = now()
    from public.letters l
    where la.id = v_addon_id
      and la.letter_id = l.id
      and l.creator_user_id = v_uid
      and la.status = 'active'
    returning la.id into v_addon_id;
    if v_addon_id is null then return '{"error":"not_found"}'; end if;
    return jsonb_build_object('ok', true, 'id', v_addon_id);
  end if;

  if p_action = 'revoke' then
    if v_uid is null or not public.app_active_account_v4(v_uid) then
      return '{"error":"sign_in_required"}';
    end if;
    v_addon_id := (p_payload->>'id')::uuid;
    update public.letter_addons la
    set status = 'revoked', updated_at = now()
    from public.letters l
    where la.id = v_addon_id
      and la.letter_id = l.id
      and l.creator_user_id = v_uid
      and la.status = 'active'
    returning la.id into v_addon_id;
    if v_addon_id is null then return '{"error":"not_found"}'; end if;
    return jsonb_build_object('ok', true, 'id', v_addon_id);
  end if;

  if p_action = 'admin_upsert' then
    v_admin := (p_payload->>'admin')::uuid;
    if v_admin is null or not exists(
      select 1 from public.admin_roles where user_id = v_admin and role in ('super_admin','pricing_admin')
    ) then
      return '{"error":"admin_required"}';
    end if;
    if v_addon_code !~ '^[a-z0-9][a-z0-9-]{2,40}$' then
      return '{"error":"invalid_input"}';
    end if;
    insert into public.addon_catalogue(
      code, name, description, category, credit_cost, illustrative_usd_cents,
      max_per_letter, requires_media_storage, active, updated_at
    ) values (
      v_addon_code,
      left(trim(coalesce(p_payload->>'name', v_addon_code)), 80),
      left(trim(coalesce(p_payload->>'description', '')), 240),
      coalesce(p_payload->>'category', 'presentation'),
      (p_payload->>'creditCost')::int,
      coalesce((p_payload->>'illustrativeUsdCents')::int, 100),
      coalesce((p_payload->>'maxPerLetter')::int, 1),
      coalesce((p_payload->>'requiresMediaStorage')::boolean, false),
      coalesce((p_payload->>'active')::boolean, true),
      now()
    ) on conflict (code) do update set
      credit_cost = excluded.credit_cost,
      illustrative_usd_cents = excluded.illustrative_usd_cents,
      max_per_letter = excluded.max_per_letter,
      active = excluded.active,
      updated_at = now();
    insert into public.admin_audit_logs(admin_user_id, action, target_type, target_id, metadata)
    values (v_admin, 'addon_upsert', 'addon_catalogue', v_admin,
      jsonb_build_object('code', v_addon_code, 'creditCost', (p_payload->>'creditCost')::int));
    return jsonb_build_object('ok', true, 'code', v_addon_code);
  end if;

  return '{"error":"invalid_action"}';
end $$;

revoke execute on function public.reverse_addon_uses(), public.app_addons_v20(text, jsonb) from public, anon, authenticated;
grant execute on function public.app_addons_v20(text, jsonb) to service_role;
notify pgrst, 'reload schema';
