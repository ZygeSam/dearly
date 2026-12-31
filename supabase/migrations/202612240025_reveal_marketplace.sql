-- PRD Reveal Marketplace: 40 interactive reveals across 5 creative directions
-- (Royal, Romantic, Magical, Cinematic, Playful) and 3 tiers (Classic, Signature, Prestige).
-- Separates reveal experience from letter stationery/template.

create table public.reveal_catalogue (
  key text primary key check (key ~ '^[a-z0-9][a-z0-9-]{2,48}$'),
  number int not null unique check (number between 1 and 40),
  name text not null,
  direction text not null check (direction in ('royal','romantic','magical','cinematic','playful')),
  tier text not null check (tier in ('classic','signature','prestige')),
  credit_cost int not null default 0 check (credit_cost between 0 and 20),
  is_flagship boolean not null default false,
  tagline text not null,
  interaction_label text not null,
  active boolean not null default true
);

insert into public.reveal_catalogue(key, number, name, direction, tier, credit_cost, is_flagship, tagline, interaction_label)
values
  -- 1. Royal & Prestigious (1-8)
  ('royal-dispatch', 1, 'The Royal Dispatch', 'royal', 'signature', 1, true, 'A royal herald bows, breaks the wax seal and reads a decree addressed to Your Majesty.', 'Receive the royal dispatch'),
  ('crown-ceremony', 2, 'The Crown Ceremony', 'royal', 'signature', 1, false, 'A golden crown descends onto velvet as the kingdom celebrates you.', 'Begin the ceremony'),
  ('palace-gates', 3, 'The Palace Gates', 'royal', 'prestige', 3, false, 'Massive golden doors part slowly to reveal a grand royal chamber.', 'Open the palace gates'),
  ('royal-invitation', 4, 'The Royal Invitation', 'royal', 'signature', 1, false, 'Pull the silk ribbon to unfold an embossed royal appreciation letter.', 'Pull the silk ribbon'),
  ('empty-throne', 5, 'The Empty Throne', 'royal', 'prestige', 3, false, 'A spotlight illuminates the throne as your name rises in gold.', 'Approach the throne'),
  ('kings-scribe', 6, 'The King''s Scribe', 'royal', 'signature', 2, false, 'A golden quill inscribes your name and transforms ink into the letter.', 'Watch the scribe write'),
  ('golden-decree', 7, 'The Golden Decree', 'royal', 'signature', 1, false, 'A gold-embossed scroll receives the royal stamp before unfurling.', 'Break the royal stamp'),
  ('red-carpet', 8, 'The Red Carpet', 'royal', 'signature', 2, false, 'A crimson carpet rolls out with camera flashes for a true VIP.', 'Walk the red carpet'),

  -- 2. Romantic & Intimate (9-16)
  ('message-in-a-bottle', 9, 'Message in a Bottle', 'romantic', 'signature', 1, true, 'A glass bottle washes ashore; uncork it to discover a rolled parchment.', 'Uncork the bottle'),
  ('rose-petal-reveal', 10, 'The Rose Petal Reveal', 'romantic', 'classic', 0, false, 'Crimson petals drift across the screen, gather into a heart and open.', 'Gather the petals'),
  ('music-box', 11, 'The Music Box', 'romantic', 'signature', 2, false, 'An heirloom music box opens, a dancer spins and a hidden drawer slides out.', 'Open the music box'),
  ('handwritten-confession', 12, 'The Handwritten Confession', 'romantic', 'signature', 1, false, 'Words appear stroke by stroke as if written by fountain pen.', 'Watch the ink flow'),
  ('across-the-distance', 13, 'Across the Distance', 'romantic', 'signature', 2, false, 'Two silhouettes meet across frosted glass; their touch clears the pane.', 'Touch the glass'),
  ('written-in-the-stars', 14, 'Written in the Stars', 'romantic', 'signature', 2, false, 'Constellations connect to spell your name inside a glowing heart.', 'Connect the stars'),
  ('precious-gift', 15, 'The Precious Gift', 'romantic', 'signature', 1, false, 'A velvet jewellery box opens to reveal a glowing folded letter.', 'Open the velvet box'),
  ('window-message', 16, 'The Window Message', 'romantic', 'classic', 0, false, 'Raindrops trace a quiet window; wipe the mist to read the message.', 'Wipe the window'),

  -- 3. Magical & Mysterious (17-24)
  ('hidden-treasure', 17, 'The Hidden Treasure', 'magical', 'signature', 1, false, 'Tap the brass key to unlock an ancient chest glowing from within.', 'Unlock the chest'),
  ('enchanted-book', 18, 'The Enchanted Book', 'magical', 'signature', 1, true, 'An ancient tome floats open to a gilded chapter bearing your name.', 'Open the enchanted book'),
  ('butterfly-transformation', 19, 'The Butterfly Transformation', 'magical', 'signature', 2, false, 'A luminous cocoon opens and a butterfly trails stardust across your letter.', 'Awaken the butterfly'),
  ('snow-globe', 20, 'The Snow Globe', 'magical', 'classic', 0, false, 'Shake the snow globe as golden snow swirls around a miniature winter world.', 'Shake the snow globe'),
  ('enchanted-mirror', 21, 'The Enchanted Mirror', 'magical', 'signature', 2, false, 'Your name shimmers in an ornate mirror before dissolving into words.', 'Gaze into the mirror'),
  ('firefly-messenger', 22, 'Firefly Messenger', 'magical', 'signature', 1, false, 'Fireflies gather in the twilight and arrange themselves into your message.', 'Summon the fireflies'),
  ('the-portal', 23, 'The Portal', 'magical', 'prestige', 3, false, 'A swirling arcane portal opens onto a serene world holding your letter.', 'Step through the portal'),
  ('secret-map', 24, 'The Secret Map', 'magical', 'signature', 2, false, 'An aged parchment map unfolds as a glowing trail reaches the treasure mark.', 'Follow the trail'),

  -- 4. Cinematic & Immersive (25-32)
  ('grand-theatre', 25, 'The Grand Theatre', 'cinematic', 'signature', 1, true, 'Heavy velvet curtains part under a warm spotlight on stage.', 'Part the curtains'),
  ('special-delivery', 26, 'Special Delivery', 'cinematic', 'signature', 1, false, 'A courier arrives at dusk and slides a personalised envelope under the door.', 'Pick up the envelope'),
  ('the-typewriter', 27, 'The Typewriter', 'cinematic', 'classic', 0, false, 'Vintage keys strike crisp paper, typing your name before rolling out the page.', 'Start the typewriter'),
  ('another-galaxy', 28, 'A Message From Another Galaxy', 'cinematic', 'prestige', 3, false, 'A deep-space transmission beams across starfields to your screen.', 'Decode transmission'),
  ('midnight-express', 29, 'The Midnight Express', 'cinematic', 'prestige', 3, false, 'A vintage train glides through the night; the conductor delivers a sealed note.', 'Answer the cabin knock'),
  ('sky-letter', 30, 'The Sky Letter', 'cinematic', 'signature', 2, false, 'A biplane trails a ribbon of clouds across sunset skies before descending.', 'Read the sky banner'),
  ('the-lighthouse', 31, 'The Lighthouse', 'cinematic', 'signature', 2, false, 'A warm beam sweeps across dark waves until it illuminates your letter.', 'Catch the beam'),
  ('moment-in-time', 32, 'A Moment in Time', 'cinematic', 'signature', 2, false, 'A pocket watch stops, gears reverse and memories frame your message.', 'Turn back the clock'),

  -- 5. Playful & Interactive (33-40)
  ('impossible-gift-box', 33, 'The Impossible Gift Box', 'playful', 'prestige', 3, false, 'Untie the ribbon as floating balloons rise and present your letter.', 'Untie the gift box'),
  ('piece-by-piece', 34, 'Piece by Piece', 'playful', 'signature', 1, false, 'Snap the final glowing puzzle piece into place to unveil the message.', 'Complete the puzzle'),
  ('break-the-seal', 35, 'Break the Seal', 'playful', 'classic', 0, true, 'Press and hold the crimson wax seal until it cracks open.', 'Press & break the seal'),
  ('bubble-pop', 36, 'The Bubble Pop', 'playful', 'classic', 0, false, 'Tap floating iridescent bubbles to pop each word into view.', 'Pop the bubbles'),
  ('wipe-to-discover', 37, 'Wipe to Discover', 'playful', 'classic', 0, false, 'Drag across the misty glass to clear the fog and uncover the letter.', 'Wipe the misty glass'),
  ('guess-who', 38, 'Guess Who?', 'playful', 'signature', 1, false, 'A mysterious silhouette and clue card invite you to guess the sender.', 'Reveal the silhouette'),
  ('unexpected-call', 39, 'The Unexpected Call', 'playful', 'signature', 2, false, 'A vintage rotary phone rings; pick up to receive a warm greeting.', 'Answer the call'),
  ('shattered-reality', 40, 'The Shattered Reality', 'playful', 'prestige', 3, false, 'Tap the crystalline glass; fractures spread and part to reveal your letter.', 'Tap to shatter')
on conflict (key) do update set
  name = excluded.name,
  direction = excluded.direction,
  tier = excluded.tier,
  credit_cost = excluded.credit_cost,
  is_flagship = excluded.is_flagship,
  tagline = excluded.tagline,
  interaction_label = excluded.interaction_label;

alter table public.letters
  add column if not exists reveal_key text references public.reveal_catalogue(key),
  add column if not exists reveal_config jsonb not null default '{}'::jsonb;

create table public.reveal_unlocks (
  letter_id uuid not null references public.letters(id) on delete cascade,
  reveal_key text not null references public.reveal_catalogue(key),
  owner_key text not null,
  credits_spent int not null default 0 check (credits_spent >= 0),
  purchase_id uuid references public.purchases(id),
  award_id uuid references public.point_awards(id),
  unlocked_at timestamptz not null default now(),
  primary key (letter_id, reveal_key)
);
create index reveal_unlocks_purchase on public.reveal_unlocks(purchase_id) where purchase_id is not null;
create index reveal_unlocks_award on public.reveal_unlocks(award_id) where award_id is not null;

alter table public.reveal_catalogue enable row level security;
alter table public.reveal_unlocks enable row level security;
revoke all on public.reveal_catalogue, public.reveal_unlocks from public, anon, authenticated;
grant select, insert, update, delete on public.reveal_catalogue, public.reveal_unlocks to service_role;

-- Update point_sources so reveal_unlocks are also deducted from available point balances.
create or replace function public.point_sources(p_owner text)
returns table(pack uuid, award uuid, balance bigint, expiry timestamptz, paid timestamptz, days int)
language sql stable security definer set search_path=pg_catalog,public,pg_temp as $$
  select
    null::uuid,
    a.id,
    a.points
      - (select count(*) from public.point_uses where award_id = a.id)
      - (select count(*) from public.addon_uses where award_id = a.id)
      - (select coalesce(sum(credits_spent), 0) from public.reveal_unlocks where award_id = a.id),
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
      - (select count(*) from public.addon_uses where purchase_id = p.id)
      - (select coalesce(sum(credits_spent), 0) from public.reveal_unlocks where purchase_id = p.id),
    null::timestamptz,
    p.paid_at,
    p.duration_days
  from public.purchases p
  where p.owner_key = p_owner and p.status = 'paid' and p.credits > 0
$$;

create function public.app_reveals_v25(p_action text, p_payload jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare
  v_owner text := coalesce(p_payload->>'owner','');
  v_uid uuid := public.app_owner_user_v4(v_owner);
  v_letter_id uuid;
  v_key text := lower(trim(coalesce(p_payload->>'revealKey','')));
  v_cfg jsonb := coalesce(p_payload->'revealConfig', '{}'::jsonb);
  v_rev public.reveal_catalogue%rowtype;
  v_total_bal bigint := 0;
  v_src record;
  v_rows jsonb;
  v_admin uuid;
begin
  if p_action = 'catalogue' then
    select coalesce(jsonb_agg(row_to_json(t) order by number), '[]'::jsonb)
    into v_rows
    from (
      select key, number, name, direction, tier, credit_cost as "creditCost",
             is_flagship as "isFlagship", tagline, interaction_label as "interactionLabel"
      from public.reveal_catalogue
      where active
    ) t;
    return jsonb_build_object('items', v_rows);
  end if;

  if p_action = 'set_letter_reveal' then
    v_letter_id := (p_payload->>'letterId')::uuid;
    select * into v_rev from public.reveal_catalogue where key = v_key and active;
    if not found then return '{"error":"product_unavailable"}'; end if;

    if not exists(
      select 1 from public.letters
      where id = v_letter_id
        and status <> 'deleted'
        and ((v_uid is not null and creator_user_id = v_uid)
          or (v_uid is null and creator_guest_id = v_owner))
    ) then
      return '{"error":"not_found"}';
    end if;

    if v_rev.credit_cost > 0 and not exists(
      select 1 from public.reveal_unlocks where letter_id = v_letter_id and reveal_key = v_key
    ) then
      if v_uid is null or not public.app_active_account_v4(v_uid) then
        return '{"error":"sign_in_required"}';
      end if;
      perform public.app_lock_guest_v4(v_owner);
      select coalesce(sum(balance), 0) into v_total_bal
      from public.point_sources(v_owner) where balance > 0;
      if v_total_bal < v_rev.credit_cost then
        return '{"error":"trial_limit_reached"}';
      end if;

      select * into v_src from public.point_sources(v_owner)
      where balance >= v_rev.credit_cost
      order by expiry nulls last, paid, pack, award
      limit 1;
      if not found then
        -- Fallback to first available source if split across sources.
        select * into v_src from public.point_sources(v_owner)
        where balance > 0
        order by expiry nulls last, paid, pack, award
        limit 1;
      end if;
      if v_src.pack is not null then
        perform 1 from public.purchases where id = v_src.pack and status = 'paid' for update;
        if not found then return '{"error":"trial_limit_reached"}'; end if;
      end if;

      insert into public.reveal_unlocks(letter_id, reveal_key, owner_key, credits_spent, purchase_id, award_id)
      values (v_letter_id, v_key, v_owner, v_rev.credit_cost, v_src.pack, v_src.award)
      on conflict (letter_id, reveal_key) do nothing;
    end if;

    update public.letters
    set reveal_key = v_key, reveal_config = v_cfg, updated_at = now()
    where id = v_letter_id;

    return jsonb_build_object('ok', true, 'revealKey', v_key, 'creditCost', v_rev.credit_cost);
  end if;

  if p_action = 'get_by_token_hash' then
    select l.reveal_key as "revealKey", l.reveal_config as "revealConfig"
    into v_src
    from public.letter_access_tokens t
    join public.letters l on l.id = t.letter_id
    where t.token_hash = p_payload->>'hash' and t.revoked_at is null;
    if not found then return '{}'::jsonb; end if;
    return jsonb_build_object('revealKey', v_src."revealKey", 'revealConfig', v_src."revealConfig");
  end if;

  if p_action = 'admin_summary' then
    v_admin := (p_payload->>'admin')::uuid;
    if v_admin is null or not exists(
      select 1 from public.admin_roles where user_id = v_admin and role in ('super_admin','moderator','finance')
    ) then
      return '{"error":"admin_required"}';
    end if;
    return jsonb_build_object(
      'totalReveals', (select count(*) from public.reveal_catalogue where active),
      'flagshipCount', (select count(*) from public.reveal_catalogue where active and is_flagship),
      'unlockedLetters', (select count(*) from public.reveal_unlocks),
      'pointsSpent', (select coalesce(sum(credits_spent), 0) from public.reveal_unlocks),
      'byDirection', coalesce((
        select jsonb_agg(row_to_json(t)) from (
          select rc.direction, count(distinct rc.key) as catalogue_count, count(l.id) as letter_uses
          from public.reveal_catalogue rc
          left join public.letters l on l.reveal_key = rc.key
          group by rc.direction order by letter_uses desc, rc.direction
        ) t
      ), '[]'::jsonb),
      'topReveals', coalesce((
        select jsonb_agg(row_to_json(t)) from (
          select rc.key, rc.name, rc.direction, rc.tier, rc.credit_cost,
                 count(l.id) as uses
          from public.reveal_catalogue rc
          left join public.letters l on l.reveal_key = rc.key
          group by rc.key, rc.name, rc.direction, rc.tier, rc.credit_cost
          order by uses desc, rc.number asc
          limit 10
        ) t
      ), '[]'::jsonb)
    );
  end if;

  return '{"error":"invalid_action"}';
end $$;

revoke execute on function public.app_reveals_v25(text, jsonb) from public, anon, authenticated;
grant execute on function public.app_reveals_v25(text, jsonb) to service_role;
notify pgrst, 'reload schema';
