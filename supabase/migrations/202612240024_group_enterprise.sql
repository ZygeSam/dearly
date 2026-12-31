-- PRD v2.0 §15 Group Appreciation & Enterprise Campaigns
-- Multi-contributor collective letters, organiser moderation/invites,
-- organisations, role-scoped campaign operators, bulk recipient imports & suppression.
-- All tables are RLS-enabled and service-role only.

create table public.group_experiences (
  id uuid primary key default gen_random_uuid(),
  organiser_user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (length(trim(title)) between 2 and 120),
  recipient_name text not null check (length(trim(recipient_name)) between 1 and 80),
  occasion text not null default 'gratitude',
  template_key text not null default 'wax-seal',
  invite_token_hash text not null unique,
  invite_expires_at timestamptz not null,
  contributor_cap int not null default 50 check (contributor_cap between 1 and 200),
  moderation_required boolean not null default true,
  public_token_hash text unique,
  status text not null default 'collecting' check (status in ('collecting','published','revoked','deleted')),
  published_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index group_exp_organiser on public.group_experiences(organiser_user_id, created_at desc);
create index group_exp_status on public.group_experiences(status, created_at desc);

create table public.group_contributions (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.group_experiences(id) on delete cascade,
  contributor_user_id uuid references auth.users(id) on delete set null,
  actor_hash text not null,
  display_name text not null check (length(trim(display_name)) between 1 and 80),
  message_text text not null check (length(trim(message_text)) between 1 and 3000),
  visibility text not null default 'pending' check (visibility in ('pending','approved','hidden','removed','reported')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (group_id, actor_hash)
);
create index group_contrib_group on public.group_contributions(group_id, visibility, created_at asc);

create table public.organisations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 2 and 120),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{2,40}$'),
  brand_color text not null default '#15483b' check (brand_color ~ '^#[0-9a-fA-F]{6}$'),
  logo_url text check (logo_url is null or logo_url ~ '^https://'),
  retention_days int not null default 90 check (retention_days between 7 and 1825),
  status text not null default 'active' check (status in ('active','suspended')),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.organisation_members (
  org_id uuid not null references public.organisations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('org_owner','campaign_manager','analyst','viewer')),
  added_at timestamptz not null default now(),
  primary key (org_id, user_id)
);
create index org_members_user on public.organisation_members(user_id);

create table public.organisation_suppressions (
  org_id uuid not null references public.organisations(id) on delete cascade,
  email_hash text not null,
  reason text not null default 'unsubscribed',
  created_at timestamptz not null default now(),
  primary key (org_id, email_hash)
);

create table public.enterprise_campaigns (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations(id) on delete cascade,
  title text not null check (length(trim(title)) between 2 and 120),
  occasion text not null default 'gratitude',
  template_key text not null default 'wax-seal',
  sender_name text not null check (length(trim(sender_name)) between 1 and 80),
  status text not null default 'draft' check (status in ('draft','scheduled','active','completed','deleted')),
  scheduled_for timestamptz,
  retention_until timestamptz,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index enterprise_campaigns_org on public.enterprise_campaigns(org_id, created_at desc);

create table public.campaign_recipients (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.enterprise_campaigns(id) on delete cascade,
  recipient_name text not null check (length(trim(recipient_name)) between 1 and 80),
  recipient_hash text not null,
  consent_basis text not null default 'legitimate_interest' check (consent_basis in ('consent','legitimate_interest')),
  personal_note text not null default '' check (length(personal_note) <= 1000),
  token_hash text unique,
  status text not null default 'queued' check (status in ('queued','sent','opened','suppressed','deleted')),
  opened_at timestamptz,
  created_at timestamptz not null default now(),
  unique (campaign_id, recipient_hash)
);
create index campaign_recipients_camp on public.campaign_recipients(campaign_id, status);

alter table public.group_experiences enable row level security;
alter table public.group_contributions enable row level security;
alter table public.organisations enable row level security;
alter table public.organisation_members enable row level security;
alter table public.organisation_suppressions enable row level security;
alter table public.enterprise_campaigns enable row level security;
alter table public.campaign_recipients enable row level security;

revoke all on
  public.group_experiences,
  public.group_contributions,
  public.organisations,
  public.organisation_members,
  public.organisation_suppressions,
  public.enterprise_campaigns,
  public.campaign_recipients
from public, anon, authenticated;

grant select, insert, update, delete on
  public.group_experiences,
  public.group_contributions,
  public.organisations,
  public.organisation_members,
  public.organisation_suppressions,
  public.enterprise_campaigns,
  public.campaign_recipients
to service_role;

create function public.app_group_enterprise_v24(p_action text, p_payload jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare
  v_uid uuid;
  v_admin uuid;
  v_group_id uuid;
  v_org_id uuid;
  v_camp_id uuid;
  v_group public.group_experiences%rowtype;
  v_role text;
  v_cap int;
  v_count int;
  v_vis text;
  v_rec record;
  v_item jsonb;
  v_inserted int := 0;
  v_suppressed int := 0;
  v_skipped int := 0;
  v_rows jsonb;
  v_contribs jsonb;
  v_days int;
  v_since timestamptz;
begin
  -- ========== GROUP APPRECIATION ==========
  if p_action = 'group_create' then
    v_uid := (p_payload->>'userId')::uuid;
    if v_uid is null or not public.app_active_account_v4(v_uid) then
      return '{"error":"sign_in_required"}';
    end if;
    insert into public.group_experiences(
      organiser_user_id, title, recipient_name, occasion, template_key,
      invite_token_hash, invite_expires_at, contributor_cap, moderation_required
    ) values (
      v_uid,
      left(trim(p_payload->>'title'), 120),
      left(trim(p_payload->>'recipientName'), 80),
      coalesce(nullif(p_payload->>'occasion',''), 'gratitude'),
      coalesce(nullif(p_payload->>'template',''), 'wax-seal'),
      p_payload->>'inviteHash',
      now() + make_interval(days => greatest(1, least(90, coalesce((p_payload->>'inviteDays')::int, 14)))),
      greatest(1, least(200, coalesce((p_payload->>'contributorCap')::int, 50))),
      coalesce((p_payload->>'moderationRequired')::boolean, true)
    ) returning * into v_group;
    return jsonb_build_object('id', v_group.id, 'status', v_group.status, 'inviteExpiresAt', v_group.invite_expires_at);
  end if;

  if p_action = 'group_list' then
    v_uid := (p_payload->>'userId')::uuid;
    if v_uid is null or not public.app_active_account_v4(v_uid) then
      return '{"error":"sign_in_required"}';
    end if;
    select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_rows from (
      select g.id, g.title, g.recipient_name as "recipientName", g.occasion, g.template_key as template,
             g.status, g.contributor_cap as "contributorCap", g.moderation_required as "moderationRequired",
             g.invite_expires_at as "inviteExpiresAt", g.published_at as "publishedAt", g.created_at as "createdAt",
             (select count(*) from public.group_contributions c where c.group_id = g.id and c.visibility = 'approved') as approved,
             (select count(*) from public.group_contributions c where c.group_id = g.id and c.visibility = 'pending') as pending
      from public.group_experiences g
      where g.organiser_user_id = v_uid and g.status <> 'deleted'
      order by g.created_at desc limit 50
    ) t;
    return jsonb_build_object('items', v_rows);
  end if;

  if p_action = 'group_detail' then
    v_uid := (p_payload->>'userId')::uuid;
    v_group_id := (p_payload->>'groupId')::uuid;
    select * into v_group from public.group_experiences
    where id = v_group_id and organiser_user_id = v_uid and status <> 'deleted';
    if not found then return '{"error":"not_found"}'; end if;
    select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_contribs from (
      select id, display_name as "displayName", message_text as message, visibility, created_at as "createdAt"
      from public.group_contributions
      where group_id = v_group_id and visibility <> 'removed'
      order by created_at asc
    ) t;
    return jsonb_build_object(
      'group', jsonb_build_object(
        'id', v_group.id, 'title', v_group.title, 'recipientName', v_group.recipient_name,
        'occasion', v_group.occasion, 'template', v_group.template_key, 'status', v_group.status,
        'contributorCap', v_group.contributor_cap, 'moderationRequired', v_group.moderation_required,
        'inviteExpiresAt', v_group.invite_expires_at, 'publishedAt', v_group.published_at
      ),
      'contributions', v_contribs
    );
  end if;

  if p_action = 'group_invite_info' then
    select * into v_group from public.group_experiences
    where invite_token_hash = p_payload->>'inviteHash'
      and status = 'collecting' and invite_expires_at > now();
    if not found then return '{"error":"not_found"}'; end if;
    select count(*) into v_count from public.group_contributions
    where group_id = v_group.id and visibility in ('pending','approved');
    return jsonb_build_object(
      'id', v_group.id, 'title', v_group.title, 'recipientName', v_group.recipient_name,
      'occasion', v_group.occasion, 'spotsRemaining', greatest(0, v_group.contributor_cap - v_count)
    );
  end if;

  if p_action = 'group_contribute' then
    select * into v_group from public.group_experiences
    where invite_token_hash = p_payload->>'inviteHash'
      and status = 'collecting' and invite_expires_at > now() for update;
    if not found then return '{"error":"not_found"}'; end if;
    select count(*) into v_count from public.group_contributions
    where group_id = v_group.id and visibility in ('pending','approved');
    if v_count >= v_group.contributor_cap then
      return '{"error":"contributor_cap_reached"}';
    end if;
    v_vis := case when v_group.moderation_required then 'pending' else 'approved' end;
    insert into public.group_contributions(
      group_id, contributor_user_id, actor_hash, display_name, message_text, visibility
    ) values (
      v_group.id,
      nullif(p_payload->>'userId','')::uuid,
      p_payload->>'actorHash',
      left(trim(p_payload->>'displayName'), 80),
      left(trim(p_payload->>'message'), 3000),
      v_vis
    ) on conflict (group_id, actor_hash) do nothing
    returning id into v_camp_id;
    if v_camp_id is null then return '{"error":"already_contributed"}'; end if;
    return jsonb_build_object('id', v_camp_id, 'visibility', v_vis);
  end if;

  if p_action = 'group_moderate' then
    v_uid := (p_payload->>'userId')::uuid;
    v_vis := p_payload->>'visibility';
    if v_vis not in ('approved','hidden','removed') then return '{"error":"invalid_input"}'; end if;
    update public.group_contributions c
    set visibility = v_vis, updated_at = now()
    from public.group_experiences g
    where c.id = (p_payload->>'contributionId')::uuid
      and c.group_id = g.id and g.organiser_user_id = v_uid and g.status <> 'deleted'
    returning c.id into v_camp_id;
    if v_camp_id is null then return '{"error":"not_found"}'; end if;
    return jsonb_build_object('ok', true, 'visibility', v_vis);
  end if;

  if p_action = 'group_publish' then
    v_uid := (p_payload->>'userId')::uuid;
    v_group_id := (p_payload->>'groupId')::uuid;
    select * into v_group from public.group_experiences
    where id = v_group_id and organiser_user_id = v_uid and status = 'collecting' for update;
    if not found then return '{"error":"not_found"}'; end if;
    if not exists(select 1 from public.group_contributions where group_id = v_group_id and visibility = 'approved') then
      return '{"error":"no_approved_contributions"}';
    end if;
    update public.group_experiences
    set status = 'published', public_token_hash = p_payload->>'publicHash', published_at = now(), updated_at = now()
    where id = v_group_id;
    return jsonb_build_object('ok', true, 'status', 'published');
  end if;

  if p_action = 'group_revoke' then
    v_uid := (p_payload->>'userId')::uuid;
    update public.group_experiences
    set status = 'revoked', updated_at = now()
    where id = (p_payload->>'groupId')::uuid and organiser_user_id = v_uid and status <> 'deleted'
    returning id into v_group_id;
    if v_group_id is null then return '{"error":"not_found"}'; end if;
    return jsonb_build_object('ok', true, 'status', 'revoked');
  end if;

  if p_action = 'group_public_read' then
    select * into v_group from public.group_experiences
    where public_token_hash = p_payload->>'publicHash'
      and status = 'published'
      and (expires_at is null or expires_at > now());
    if not found then return '{"error":"not_found"}'; end if;
    select coalesce(jsonb_agg(row_to_json(t) order by "createdAt" asc), '[]'::jsonb) into v_contribs from (
      select display_name as "displayName", message_text as message, created_at as "createdAt"
      from public.group_contributions
      where group_id = v_group.id and visibility = 'approved'
    ) t;
    return jsonb_build_object(
      'title', v_group.title,
      'recipientName', v_group.recipient_name,
      'occasion', v_group.occasion,
      'template', v_group.template_key,
      'publishedAt', v_group.published_at,
      'contributions', v_contribs
    );
  end if;

  -- ========== ENTERPRISE ORGANISATIONS & CAMPAIGNS ==========
  if p_action = 'org_create' then
    v_uid := (p_payload->>'userId')::uuid;
    if v_uid is null or not public.app_active_account_v4(v_uid) then
      return '{"error":"sign_in_required"}';
    end if;
    insert into public.organisations(name, slug, brand_color, retention_days, created_by)
    values (
      left(trim(p_payload->>'name'), 120),
      lower(trim(p_payload->>'slug')),
      coalesce(nullif(p_payload->>'brandColor',''), '#15483b'),
      greatest(7, least(1825, coalesce((p_payload->>'retentionDays')::int, 90))),
      v_uid
    ) on conflict (slug) do nothing
    returning id into v_org_id;
    if v_org_id is null then return '{"error":"slug_taken"}'; end if;
    insert into public.organisation_members(org_id, user_id, role) values (v_org_id, v_uid, 'org_owner');
    return jsonb_build_object('id', v_org_id, 'slug', lower(trim(p_payload->>'slug')));
  end if;

  if p_action = 'org_list' then
    v_uid := (p_payload->>'userId')::uuid;
    if v_uid is null or not public.app_active_account_v4(v_uid) then
      return '{"error":"sign_in_required"}';
    end if;
    select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_rows from (
      select o.id, o.name, o.slug, o.brand_color as "brandColor", o.retention_days as "retentionDays",
             o.status, om.role,
             (select count(*) from public.enterprise_campaigns c where c.org_id = o.id and c.status <> 'deleted') as campaigns,
             (select count(*) from public.organisation_members m where m.org_id = o.id) as members
      from public.organisations o
      join public.organisation_members om on om.org_id = o.id and om.user_id = v_uid
      order by o.created_at desc
    ) t;
    return jsonb_build_object('items', v_rows);
  end if;

  if p_action = 'org_add_member' then
    v_uid := (p_payload->>'userId')::uuid;
    v_org_id := (p_payload->>'orgId')::uuid;
    select role into v_role from public.organisation_members where org_id = v_org_id and user_id = v_uid;
    if v_role is distinct from 'org_owner' then return '{"error":"forbidden"}'; end if;
    if coalesce(p_payload->>'role','') not in ('org_owner','campaign_manager','analyst','viewer') then
      return '{"error":"invalid_input"}';
    end if;
    if not public.app_active_account_v4((p_payload->>'targetUserId')::uuid) then
      return '{"error":"not_found"}';
    end if;
    insert into public.organisation_members(org_id, user_id, role)
    values (v_org_id, (p_payload->>'targetUserId')::uuid, p_payload->>'role')
    on conflict (org_id, user_id) do update set role = excluded.role;
    return '{"ok":true}';
  end if;

  if p_action = 'org_suppress' then
    v_uid := (p_payload->>'userId')::uuid;
    v_org_id := (p_payload->>'orgId')::uuid;
    select role into v_role from public.organisation_members where org_id = v_org_id and user_id = v_uid;
    if v_role is null or v_role not in ('org_owner','campaign_manager') then return '{"error":"forbidden"}'; end if;
    insert into public.organisation_suppressions(org_id, email_hash, reason)
    values (v_org_id, p_payload->>'emailHash', left(coalesce(p_payload->>'reason','unsubscribed'), 60))
    on conflict do nothing;
    return '{"ok":true}';
  end if;

  if p_action = 'campaign_create' then
    v_uid := (p_payload->>'userId')::uuid;
    v_org_id := (p_payload->>'orgId')::uuid;
    select role into v_role from public.organisation_members where org_id = v_org_id and user_id = v_uid;
    if v_role is null or v_role not in ('org_owner','campaign_manager') then return '{"error":"forbidden"}'; end if;
    insert into public.enterprise_campaigns(
      org_id, title, occasion, template_key, sender_name, status, scheduled_for, created_by
    ) values (
      v_org_id,
      left(trim(p_payload->>'title'), 120),
      coalesce(nullif(p_payload->>'occasion',''), 'gratitude'),
      coalesce(nullif(p_payload->>'template',''), 'wax-seal'),
      left(trim(p_payload->>'senderName'), 80),
      'draft',
      nullif(p_payload->>'scheduledFor','')::timestamptz,
      v_uid
    ) returning id into v_camp_id;
    return jsonb_build_object('id', v_camp_id, 'status', 'draft');
  end if;

  if p_action = 'campaign_list' then
    v_uid := (p_payload->>'userId')::uuid;
    v_org_id := (p_payload->>'orgId')::uuid;
    if not exists(select 1 from public.organisation_members where org_id = v_org_id and user_id = v_uid) then
      return '{"error":"forbidden"}';
    end if;
    select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_rows from (
      select c.id, c.title, c.occasion, c.template_key as template, c.sender_name as "senderName",
             c.status, c.scheduled_for as "scheduledFor", c.created_at as "createdAt",
             (select count(*) from public.campaign_recipients r where r.campaign_id = c.id) as total,
             (select count(*) from public.campaign_recipients r where r.campaign_id = c.id and r.status = 'queued') as queued,
             (select count(*) from public.campaign_recipients r where r.campaign_id = c.id and r.status = 'sent') as sent,
             (select count(*) from public.campaign_recipients r where r.campaign_id = c.id and r.status = 'opened') as opened,
             (select count(*) from public.campaign_recipients r where r.campaign_id = c.id and r.status = 'suppressed') as suppressed
      from public.enterprise_campaigns c
      where c.org_id = v_org_id and c.status <> 'deleted'
      order by c.created_at desc limit 50
    ) t;
    return jsonb_build_object('items', v_rows);
  end if;

  if p_action = 'campaign_import' then
    v_uid := (p_payload->>'userId')::uuid;
    v_camp_id := (p_payload->>'campaignId')::uuid;
    select org_id into v_org_id from public.enterprise_campaigns where id = v_camp_id and status <> 'deleted';
    if v_org_id is null then return '{"error":"not_found"}'; end if;
    select role into v_role from public.organisation_members where org_id = v_org_id and user_id = v_uid;
    if v_role is null or v_role not in ('org_owner','campaign_manager') then return '{"error":"forbidden"}'; end if;

    for v_item in select value from jsonb_array_elements(coalesce(p_payload->'recipients', '[]'::jsonb)) loop
      if exists(
        select 1 from public.organisation_suppressions s
        where s.org_id = v_org_id and s.email_hash = v_item->>'recipientHash'
      ) then
        insert into public.campaign_recipients(
          campaign_id, recipient_name, recipient_hash, consent_basis, personal_note, status
        ) values (
          v_camp_id, left(trim(v_item->>'name'), 80), v_item->>'recipientHash',
          coalesce(nullif(v_item->>'consentBasis',''), 'legitimate_interest'),
          left(coalesce(v_item->>'note',''), 1000), 'suppressed'
        ) on conflict (campaign_id, recipient_hash) do nothing;
        if found then v_suppressed := v_suppressed + 1; else v_skipped := v_skipped + 1; end if;
      else
        insert into public.campaign_recipients(
          campaign_id, recipient_name, recipient_hash, consent_basis, personal_note, token_hash, status
        ) values (
          v_camp_id, left(trim(v_item->>'name'), 80), v_item->>'recipientHash',
          coalesce(nullif(v_item->>'consentBasis',''), 'legitimate_interest'),
          left(coalesce(v_item->>'note',''), 1000), v_item->>'tokenHash', 'queued'
        ) on conflict (campaign_id, recipient_hash) do nothing;
        if found then v_inserted := v_inserted + 1; else v_skipped := v_skipped + 1; end if;
      end if;
    end loop;
    return jsonb_build_object('inserted', v_inserted, 'suppressed', v_suppressed, 'skipped', v_skipped);
  end if;

  if p_action = 'campaign_launch' then
    v_uid := (p_payload->>'userId')::uuid;
    v_camp_id := (p_payload->>'campaignId')::uuid;
    select org_id into v_org_id from public.enterprise_campaigns where id = v_camp_id and status in ('draft','scheduled');
    if v_org_id is null then return '{"error":"not_found"}'; end if;
    select role into v_role from public.organisation_members where org_id = v_org_id and user_id = v_uid;
    if v_role is null or v_role not in ('org_owner','campaign_manager') then return '{"error":"forbidden"}'; end if;
    update public.enterprise_campaigns set status = 'active', updated_at = now() where id = v_camp_id;
    update public.campaign_recipients set status = 'sent' where campaign_id = v_camp_id and status = 'queued';
    return jsonb_build_object('ok', true, 'status', 'active');
  end if;

  -- ========== ADMIN METRICS & STATISTICS ==========
  if p_action = 'admin_summary' then
    v_admin := (p_payload->>'admin')::uuid;
    if v_admin is null or not exists(
      select 1 from public.admin_roles where user_id = v_admin and role in ('super_admin','moderator','finance')
    ) then
      return '{"error":"admin_required"}';
    end if;
    v_days := coalesce((p_payload->>'days')::int, 30);
    if v_days not in (0, 7, 30, 90) then return '{"error":"invalid_input"}'; end if;
    v_since := case when v_days = 0 then '-infinity'::timestamptz else now() - make_interval(days => v_days) end;

    return jsonb_build_object(
      'groups', jsonb_build_object(
        'total', (select count(*) from public.group_experiences where status <> 'deleted' and created_at >= v_since),
        'collecting', (select count(*) from public.group_experiences where status = 'collecting'),
        'published', (select count(*) from public.group_experiences where status = 'published' and published_at >= v_since),
        'revoked', (select count(*) from public.group_experiences where status = 'revoked'),
        'contributionsTotal', (select count(*) from public.group_contributions where created_at >= v_since),
        'contributionsApproved', (select count(*) from public.group_contributions where visibility = 'approved' and created_at >= v_since),
        'contributionsPending', (select count(*) from public.group_contributions where visibility = 'pending'),
        'contributionsReported', (select count(*) from public.group_contributions where visibility = 'reported'),
        'topGroups', coalesce((
          select jsonb_agg(row_to_json(t)) from (
            select g.id, g.title, g.status, u.email as organiser,
                   count(c.id) filter (where c.visibility = 'approved') as approved_contributions,
                   count(c.id) as total_contributions
            from public.group_experiences g
            join auth.users u on u.id = g.organiser_user_id
            left join public.group_contributions c on c.group_id = g.id
            where g.status <> 'deleted'
            group by g.id, g.title, g.status, u.email
            order by approved_contributions desc, total_contributions desc
            limit 10
          ) t
        ), '[]'::jsonb)
      ),
      'enterprise', jsonb_build_object(
        'organisations', (select count(*) from public.organisations),
        'activeOrganisations', (select count(*) from public.organisations where status = 'active'),
        'orgMembers', (select count(*) from public.organisation_members),
        'campaigns', (select count(*) from public.enterprise_campaigns where status <> 'deleted' and created_at >= v_since),
        'activeCampaigns', (select count(*) from public.enterprise_campaigns where status = 'active'),
        'recipientsTotal', (select count(*) from public.campaign_recipients where created_at >= v_since),
        'recipientsSent', (select count(*) from public.campaign_recipients where status = 'sent' and created_at >= v_since),
        'recipientsOpened', (select count(*) from public.campaign_recipients where status = 'opened' and created_at >= v_since),
        'recipientsSuppressed', (select count(*) from public.campaign_recipients where status = 'suppressed' and created_at >= v_since),
        'topOrganisations', coalesce((
          select jsonb_agg(row_to_json(t)) from (
            select o.id, o.name, o.slug, o.status,
                   count(distinct c.id) as campaigns,
                   count(r.id) as recipients,
                   count(r.id) filter (where r.status = 'sent') as sent,
                   count(r.id) filter (where r.status = 'opened') as opened
            from public.organisations o
            left join public.enterprise_campaigns c on c.org_id = o.id and c.status <> 'deleted'
            left join public.campaign_recipients r on r.campaign_id = c.id
            group by o.id, o.name, o.slug, o.status
            order by recipients desc, campaigns desc
            limit 10
          ) t
        ), '[]'::jsonb)
      )
    );
  end if;

  return '{"error":"invalid_action"}';
end $$;

revoke execute on function public.app_group_enterprise_v24(text, jsonb) from public, anon, authenticated;
grant execute on function public.app_group_enterprise_v24(text, jsonb) to service_role;
notify pgrst, 'reload schema';
