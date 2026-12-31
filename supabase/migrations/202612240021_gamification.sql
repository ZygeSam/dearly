-- PRD v2.0 §12 Gamification: 3 independent 1,000-level tracks, append-only XP ledger,
-- anti-gaming caps, streaks with grace protection, badges and challenges.
-- Referral/community XP NEVER raises kindness or appreciation rank.

create table public.user_gamification_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  timezone text not null default 'UTC',
  last_tz_change_at timestamptz,
  updated_at timestamptz not null default now()
);

create table public.xp_events (
  id uuid primary key default gen_random_uuid(),
  idempotency_key text not null unique,
  user_id uuid not null references auth.users(id) on delete cascade,
  track text not null check (track in ('appreciation','kindness','community')),
  event_code text not null check (event_code in (
    'complete_profile','create_first_letter','publish_letter',
    'receive_verified_response','submit_thoughtful_response',
    'challenge_7d','challenge_30d','group_appreciation',
    'refer_activated','refer_paying','admin_reversal'
  )),
  xp_delta int not null,
  reversal_of uuid references public.xp_events(id),
  local_date date not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index xp_events_user_track on public.xp_events(user_id, track, created_at desc);
create index xp_events_cap_lookup on public.xp_events(user_id, event_code, local_date);

create table public.user_track_progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  track text not null check (track in ('appreciation','kindness','community')),
  total_xp bigint not null default 0 check (total_xp >= 0),
  level int not null default 1 check (level between 1 and 1000),
  updated_at timestamptz not null default now(),
  primary key (user_id, track)
);

create table public.user_streaks (
  user_id uuid not null references auth.users(id) on delete cascade,
  track text not null check (track in ('appreciation','kindness')),
  current_streak int not null default 0 check (current_streak >= 0),
  longest_streak int not null default 0 check (longest_streak >= 0),
  last_active_date date,
  grace_used_on date,
  updated_at timestamptz not null default now(),
  primary key (user_id, track)
);

create table public.badge_catalogue (
  code text primary key,
  name text not null,
  description text not null,
  track text not null check (track in ('appreciation','kindness','community','overall')),
  threshold_kind text not null check (threshold_kind in ('event','level','streak','referral')),
  threshold_value int not null default 1,
  active boolean not null default true
);

insert into public.badge_catalogue(code, name, description, track, threshold_kind, threshold_value)
values
  ('first_words', 'First Words', 'Published your first appreciation letter.', 'appreciation', 'event', 1),
  ('heart_giver', 'Heart Giver', 'Reached level 151 in Appreciation.', 'appreciation', 'level', 151),
  ('memory_maker', 'Memory Maker', 'Reached level 451 in Appreciation.', 'appreciation', 'level', 451),
  ('thoughtful_one', 'Thoughtful One', 'Submitted a thoughtful private response.', 'kindness', 'event', 1),
  ('gratitude_champion', 'Gratitude Champion', 'Reached level 351 in Kindness.', 'kindness', 'level', 351),
  ('storyteller', 'Storyteller', 'Maintained a 7-day Appreciation streak.', 'appreciation', 'streak', 7),
  ('appreciation_ambassador', 'Appreciation Ambassador', 'Referred 10 eligible paying buyers.', 'community', 'referral', 10),
  ('community_builder', 'Community Builder', 'Reached level 151 in Community.', 'community', 'level', 151),
  ('founding_member', 'Founding Member', 'Early Dearly participant.', 'overall', 'event', 1)
on conflict (code) do nothing;

create table public.user_badges (
  user_id uuid not null references auth.users(id) on delete cascade,
  badge_code text not null references public.badge_catalogue(code),
  unlocked_at timestamptz not null default now(),
  primary key (user_id, badge_code)
);

create table public.challenges (
  code text primary key,
  name text not null,
  description text not null,
  track text not null check (track in ('appreciation','kindness','community')),
  goal_days int not null check (goal_days between 1 and 365),
  xp_reward int not null check (xp_reward >= 0),
  promo_points_reward int not null default 0 check (promo_points_reward >= 0),
  active boolean not null default true
);

insert into public.challenges(code, name, description, track, goal_days, xp_reward, promo_points_reward)
values
  ('7_day_appreciation', '7 Days of Appreciation', 'Complete 7 active appreciation days.', 'appreciation', 7, 50, 0),
  ('30_day_gratitude', '30 Days of Gratitude', 'Complete 30 active gratitude days.', 'appreciation', 30, 200, 1),
  ('christmas_appreciation', 'Christmas Appreciation Challenge', 'Send thoughtful notes across 5 days during the season.', 'appreciation', 5, 40, 0),
  ('friendship_challenge', 'Friendship Challenge', 'Acknowledge or reply across 3 days.', 'kindness', 3, 30, 0)
on conflict (code) do nothing;

create table public.challenge_claims (
  user_id uuid not null references auth.users(id) on delete cascade,
  challenge_code text not null references public.challenges(code),
  award_id uuid references public.point_awards(id) on delete set null,
  claimed_at timestamptz not null default now(),
  primary key (user_id, challenge_code)
);

alter table public.user_gamification_settings enable row level security;
alter table public.xp_events enable row level security;
alter table public.user_track_progress enable row level security;
alter table public.user_streaks enable row level security;
alter table public.badge_catalogue enable row level security;
alter table public.user_badges enable row level security;
alter table public.challenges enable row level security;
alter table public.challenge_claims enable row level security;

revoke all on
  public.user_gamification_settings,
  public.xp_events,
  public.user_track_progress,
  public.user_streaks,
  public.badge_catalogue,
  public.user_badges,
  public.challenges,
  public.challenge_claims
from public, anon, authenticated;

grant select, insert, update, delete on
  public.user_gamification_settings,
  public.xp_events,
  public.user_track_progress,
  public.user_streaks,
  public.badge_catalogue,
  public.user_badges,
  public.challenges,
  public.challenge_claims
to service_role;

-- Exact integer cumulative XP threshold for a level (1..1000).
-- Formula: 20*(L-1) + ((L-1)*(L-1))/5
create function public.xp_for_level(p_level int)
returns bigint language sql immutable as $$
  select case
    when p_level <= 1 then 0::bigint
    else (20::bigint * (least(p_level, 1000) - 1)) + (((least(p_level, 1000) - 1)::bigint * (least(p_level, 1000) - 1)::bigint) / 5)
  end
$$;

create function public.level_for_xp(p_xp bigint)
returns int language plpgsql immutable as $$
declare
  lo int := 1;
  hi int := 1000;
  mid int;
  ans int := 1;
begin
  if p_xp <= 0 then return 1; end if;
  while lo <= hi loop
    mid := (lo + hi) / 2;
    if public.xp_for_level(mid) <= p_xp then
      ans := mid;
      lo := mid + 1;
    else
      hi := mid - 1;
    end if;
  end loop;
  return ans;
end $$;

create function public.app_gamification_v21(p_action text, p_payload jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare
  v_uid uuid;
  v_admin uuid;
  v_track text;
  v_event text;
  v_idem text;
  v_xp int;
  v_tz text := 'UTC';
  v_today date;
  v_daily_count int := 0;
  v_total bigint := 0;
  v_level int := 1;
  v_event_id uuid;
  v_orig public.xp_events%rowtype;
  v_streak public.user_streaks%rowtype;
  v_new_streak int;
  v_grace date;
  v_ch public.challenges%rowtype;
  v_award_id uuid;
  v_tracks jsonb;
  v_badges jsonb;
  v_challenges jsonb;
  v_streaks jsonb;
  v_recent jsonb;
  v_days_done int := 0;
begin
  if p_action = 'set_timezone' then
    v_uid := (p_payload->>'userId')::uuid;
    v_tz := coalesce(nullif(trim(p_payload->>'timezone'),''), 'UTC');
    if v_uid is null or not public.app_active_account_v4(v_uid) then
      return '{"error":"sign_in_required"}';
    end if;
    if not exists(select 1 from pg_timezone_names where name = v_tz) then
      return '{"error":"invalid_input"}';
    end if;
    -- Limit timezone changes to once every 24h so users cannot manufacture extra streak days.
    if exists(
      select 1 from public.user_gamification_settings
      where user_id = v_uid and last_tz_change_at > now() - interval '24 hours'
    ) then
      return '{"error":"rate_limited"}';
    end if;
    insert into public.user_gamification_settings(user_id, timezone, last_tz_change_at, updated_at)
    values (v_uid, v_tz, now(), now())
    on conflict (user_id) do update set
      timezone = excluded.timezone,
      last_tz_change_at = now(),
      updated_at = now();
    return jsonb_build_object('ok', true, 'timezone', v_tz);
  end if;

  if p_action = 'award_xp' then
    v_uid := (p_payload->>'userId')::uuid;
    v_event := coalesce(p_payload->>'eventCode','');
    v_idem := left(trim(coalesce(p_payload->>'idempotencyKey','')), 160);
    if v_uid is null or v_idem = '' or not public.app_active_account_v4(v_uid) then
      return '{"error":"invalid_input"}';
    end if;

    -- Authoritative server-side mapping: track + XP per event code.
    -- Referral events ONLY credit 'community' (never 'kindness' or 'appreciation').
    case v_event
      when 'complete_profile' then v_track := 'appreciation'; v_xp := 10;
      when 'create_first_letter' then v_track := 'appreciation'; v_xp := 20;
      when 'publish_letter' then v_track := 'appreciation'; v_xp := 15;
      when 'receive_verified_response' then v_track := 'appreciation'; v_xp := 20;
      when 'submit_thoughtful_response' then v_track := 'kindness'; v_xp := 15;
      when 'challenge_7d' then v_track := 'appreciation'; v_xp := 50;
      when 'challenge_30d' then v_track := 'appreciation'; v_xp := 200;
      when 'group_appreciation' then v_track := 'appreciation'; v_xp := 40;
      when 'refer_activated' then v_track := 'community'; v_xp := 25;
      when 'refer_paying' then v_track := 'community'; v_xp := 50;
      else return '{"error":"invalid_input"}';
    end case;

    perform pg_advisory_xact_lock(hashtextextended('xp:' || v_uid::text || ':' || v_track, 21));

    select timezone into v_tz from public.user_gamification_settings where user_id = v_uid;
    v_tz := coalesce(v_tz, 'UTC');
    v_today := (now() at time zone v_tz)::date;

    -- Anti-gaming caps (PRD §12.3 & §12.5).
    if v_event in ('complete_profile','create_first_letter') then
      if exists(select 1 from public.xp_events where user_id = v_uid and event_code = v_event and xp_delta > 0) then
        return jsonb_build_object('awarded', false, 'reason', 'once_per_account');
      end if;
    elsif v_event = 'publish_letter' then
      select count(*) into v_daily_count from public.xp_events
      where user_id = v_uid and event_code = v_event and local_date = v_today and xp_delta > 0;
      if v_daily_count >= 5 then
        return jsonb_build_object('awarded', false, 'reason', 'daily_cap');
      end if;
    elsif v_event in ('receive_verified_response','submit_thoughtful_response') then
      select count(*) into v_daily_count from public.xp_events
      where user_id = v_uid and event_code = v_event and local_date = v_today and xp_delta > 0;
      if v_daily_count >= 10 then
        return jsonb_build_object('awarded', false, 'reason', 'daily_cap');
      end if;
    end if;

    insert into public.xp_events(idempotency_key, user_id, track, event_code, xp_delta, local_date, metadata)
    values (v_idem, v_uid, v_track, v_event, v_xp, v_today, coalesce(p_payload->'metadata', '{}'::jsonb))
    on conflict (idempotency_key) do nothing
    returning id into v_event_id;
    if v_event_id is null then
      return jsonb_build_object('awarded', false, 'reason', 'duplicate');
    end if;

    select greatest(0, coalesce(sum(xp_delta), 0)) into v_total
    from public.xp_events where user_id = v_uid and track = v_track;
    v_level := public.level_for_xp(v_total);

    insert into public.user_track_progress(user_id, track, total_xp, level, updated_at)
    values (v_uid, v_track, v_total, v_level, now())
    on conflict (user_id, track) do update set
      total_xp = excluded.total_xp,
      level = excluded.level,
      updated_at = now();

    -- Update streak with 1 grace day per 7 days (never erases lifetime XP or badges).
    if v_track in ('appreciation','kindness') then
      select * into v_streak from public.user_streaks where user_id = v_uid and track = v_track;
      if not found then
        insert into public.user_streaks(user_id, track, current_streak, longest_streak, last_active_date, updated_at)
        values (v_uid, v_track, 1, 1, v_today, now());
        v_new_streak := 1;
      elsif v_streak.last_active_date = v_today then
        v_new_streak := v_streak.current_streak;
      elsif v_streak.last_active_date = v_today - 1 then
        v_new_streak := v_streak.current_streak + 1;
        update public.user_streaks
        set current_streak = v_new_streak,
            longest_streak = greatest(longest_streak, v_new_streak),
            last_active_date = v_today,
            updated_at = now()
        where user_id = v_uid and track = v_track;
      elsif v_streak.last_active_date = v_today - 2
        and (v_streak.grace_used_on is null or v_streak.grace_used_on <= v_today - 7) then
        -- Apply grace protection for a single missed day.
        v_grace := v_today - 1;
        v_new_streak := v_streak.current_streak + 1;
        update public.user_streaks
        set current_streak = v_new_streak,
            longest_streak = greatest(longest_streak, v_new_streak),
            last_active_date = v_today,
            grace_used_on = v_grace,
            updated_at = now()
        where user_id = v_uid and track = v_track;
      else
        v_new_streak := 1;
        update public.user_streaks
        set current_streak = 1,
            last_active_date = v_today,
            updated_at = now()
        where user_id = v_uid and track = v_track;
      end if;

      if v_track = 'appreciation' and v_new_streak >= 7 then
        insert into public.user_badges(user_id, badge_code) values (v_uid, 'storyteller') on conflict do nothing;
      end if;
    end if;

    -- Automatic badge unlocks (idempotent).
    if v_event = 'publish_letter' then
      insert into public.user_badges(user_id, badge_code) values (v_uid, 'first_words') on conflict do nothing;
    elsif v_event = 'submit_thoughtful_response' then
      insert into public.user_badges(user_id, badge_code) values (v_uid, 'thoughtful_one') on conflict do nothing;
    end if;
    if v_track = 'appreciation' and v_level >= 151 then
      insert into public.user_badges(user_id, badge_code) values (v_uid, 'heart_giver') on conflict do nothing;
    end if;
    if v_track = 'appreciation' and v_level >= 451 then
      insert into public.user_badges(user_id, badge_code) values (v_uid, 'memory_maker') on conflict do nothing;
    end if;
    if v_track = 'kindness' and v_level >= 351 then
      insert into public.user_badges(user_id, badge_code) values (v_uid, 'gratitude_champion') on conflict do nothing;
    end if;
    if v_track = 'community' and v_level >= 151 then
      insert into public.user_badges(user_id, badge_code) values (v_uid, 'community_builder') on conflict do nothing;
    end if;

    return jsonb_build_object(
      'awarded', true,
      'eventId', v_event_id,
      'track', v_track,
      'xpDelta', v_xp,
      'totalXp', v_total,
      'level', v_level
    );
  end if;

  if p_action = 'claim_challenge' then
    v_uid := (p_payload->>'userId')::uuid;
    if v_uid is null or not public.app_active_account_v4(v_uid) then
      return '{"error":"sign_in_required"}';
    end if;
    select * into v_ch from public.challenges where code = p_payload->>'code' and active;
    if not found then return '{"error":"not_found"}'; end if;
    if exists(select 1 from public.challenge_claims where user_id = v_uid and challenge_code = v_ch.code) then
      return '{"error":"already_entitled"}';
    end if;
    select count(distinct local_date) into v_days_done
    from public.xp_events
    where user_id = v_uid and track = v_ch.track and xp_delta > 0;
    if v_days_done < v_ch.goal_days then
      return jsonb_build_object('error', 'challenge_incomplete', 'progress', v_days_done, 'goal', v_ch.goal_days);
    end if;
    v_award_id := null;
    if v_ch.promo_points_reward > 0 then
      v_award_id := gen_random_uuid();
      insert into public.point_awards(id, owner_key, points, expires_at)
      values (v_award_id, 'user:' || v_uid, v_ch.promo_points_reward, now() + interval '30 days');
    end if;
    insert into public.challenge_claims(user_id, challenge_code, award_id)
    values (v_uid, v_ch.code, v_award_id);

    -- Credit XP atomically for challenge completion.
    insert into public.xp_events(idempotency_key, user_id, track, event_code, xp_delta, local_date)
    values (
      'challenge:' || v_uid || ':' || v_ch.code,
      v_uid, v_ch.track,
      case when v_ch.goal_days >= 30 then 'challenge_30d' else 'challenge_7d' end,
      v_ch.xp_reward, current_date
    ) on conflict (idempotency_key) do nothing;

    select greatest(0, coalesce(sum(xp_delta), 0)) into v_total
    from public.xp_events where user_id = v_uid and track = v_ch.track;
    insert into public.user_track_progress(user_id, track, total_xp, level, updated_at)
    values (v_uid, v_ch.track, v_total, public.level_for_xp(v_total), now())
    on conflict (user_id, track) do update set total_xp = excluded.total_xp, level = excluded.level, updated_at = now();

    return jsonb_build_object('claimed', true, 'xpReward', v_ch.xp_reward, 'promoPoints', v_ch.promo_points_reward);
  end if;

  if p_action = 'summary' then
    v_uid := (p_payload->>'userId')::uuid;
    if v_uid is null or not public.app_active_account_v4(v_uid) then
      return '{"error":"sign_in_required"}';
    end if;
    select coalesce(timezone, 'UTC') into v_tz from public.user_gamification_settings where user_id = v_uid;
    v_tz := coalesce(v_tz, 'UTC');

    select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_tracks from (
      select
        tr.track,
        coalesce(p.total_xp, 0) as "totalXp",
        coalesce(p.level, 1) as level,
        public.xp_for_level(coalesce(p.level, 1)) as "currentLevelXp",
        public.xp_for_level(least(coalesce(p.level, 1) + 1, 1000)) as "nextLevelXp"
      from (values ('appreciation'), ('kindness'), ('community')) as tr(track)
      left join public.user_track_progress p on p.user_id = v_uid and p.track = tr.track
    ) t;

    select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_streaks from (
      select track, current_streak as "currentStreak", longest_streak as "longestStreak",
             last_active_date as "lastActiveDate", grace_used_on as "graceUsedOn"
      from public.user_streaks where user_id = v_uid
    ) t;

    select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_badges from (
      select b.code, b.name, b.description, b.track, ub.unlocked_at as "unlockedAt"
      from public.badge_catalogue b
      left join public.user_badges ub on ub.badge_code = b.code and ub.user_id = v_uid
      where b.active
      order by ub.unlocked_at is null, b.code
    ) t;

    select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_challenges from (
      select
        c.code, c.name, c.description, c.track, c.goal_days as "goalDays",
        c.xp_reward as "xpReward", c.promo_points_reward as "promoPointsReward",
        (select count(distinct e.local_date) from public.xp_events e
          where e.user_id = v_uid and e.track = c.track and e.xp_delta > 0) as progress,
        (cc.user_id is not null) as claimed
      from public.challenges c
      left join public.challenge_claims cc on cc.challenge_code = c.code and cc.user_id = v_uid
      where c.active
      order by c.goal_days
    ) t;

    select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_recent from (
      select id, track, event_code as "eventCode", xp_delta as "xpDelta", local_date as "localDate", created_at as "createdAt"
      from public.xp_events
      where user_id = v_uid
      order by created_at desc
      limit 25
    ) t;

    return jsonb_build_object(
      'timezone', v_tz,
      'tracks', v_tracks,
      'streaks', v_streaks,
      'badges', v_badges,
      'challenges', v_challenges,
      'recentXp', v_recent
    );
  end if;

  if p_action = 'admin_reverse' then
    v_admin := (p_payload->>'admin')::uuid;
    if v_admin is null or not exists(
      select 1 from public.admin_roles where user_id = v_admin and role in ('super_admin','moderator')
    ) then
      return '{"error":"admin_required"}';
    end if;
    select * into v_orig from public.xp_events where id = (p_payload->>'eventId')::uuid and xp_delta > 0;
    if not found then return '{"error":"not_found"}'; end if;
    insert into public.xp_events(idempotency_key, user_id, track, event_code, xp_delta, reversal_of, local_date, metadata)
    values (
      'rev:' || v_orig.id, v_orig.user_id, v_orig.track, 'admin_reversal',
      -v_orig.xp_delta, v_orig.id, current_date,
      jsonb_build_object('reason', left(coalesce(p_payload->>'reason',''), 120))
    ) on conflict (idempotency_key) do nothing
    returning id into v_event_id;
    if v_event_id is null then return '{"error":"already_entitled"}'; end if;

    select greatest(0, coalesce(sum(xp_delta), 0)) into v_total
    from public.xp_events where user_id = v_orig.user_id and track = v_orig.track;
    update public.user_track_progress
    set total_xp = v_total, level = public.level_for_xp(v_total), updated_at = now()
    where user_id = v_orig.user_id and track = v_orig.track;

    insert into public.admin_audit_logs(admin_user_id, action, target_type, target_id, metadata)
    values (v_admin, 'xp_reversed', 'xp_event', v_orig.id, jsonb_build_object('xpDelta', -v_orig.xp_delta));
    return jsonb_build_object('ok', true, 'reversalId', v_event_id, 'newTotalXp', v_total);
  end if;

  return '{"error":"invalid_action"}';
end $$;

revoke execute on function public.xp_for_level(int), public.level_for_xp(bigint), public.app_gamification_v21(text, jsonb) from public, anon, authenticated;
grant execute on function public.xp_for_level(int), public.level_for_xp(bigint), public.app_gamification_v21(text, jsonb) to service_role;
notify pgrst, 'reload schema';
