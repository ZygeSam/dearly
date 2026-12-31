-- Optional, one-time extension per active Wax-Sealed Letter.
create table public.point_awards (
 id uuid primary key, owner_key text not null, points integer not null check(points between 1 and 1000),
 created_at timestamptz not null default now(), expires_at timestamptz not null check(expires_at>created_at)
);
create index award_owner on public.point_awards(owner_key,expires_at);
create table public.point_uses (
 letter_id uuid references public.letters(id), kind text check(kind in ('letter','extension')),
 purchase_id uuid references public.purchases(id), award_id uuid references public.point_awards(id),
 used_at timestamptz not null default now(), previous_expiry timestamptz,
 primary key(letter_id,kind),check(num_nonnulls(purchase_id,award_id)=1),
 check(purchase_id is null or kind='extension')
);
create index award_uses on public.point_uses(award_id);
create index extension_uses on public.point_uses(purchase_id);
alter table public.point_awards enable row level security;
alter table public.point_uses enable row level security;
revoke all on public.point_awards,public.point_uses from public,anon,authenticated;
grant select,insert on public.point_awards,public.point_uses to service_role;

create function public.point_sources(p_owner text)
returns table(pack uuid,award uuid,balance bigint,expiry timestamptz,paid timestamptz,days int)
language sql stable security definer set search_path=pg_catalog,public,pg_temp as $$
 select null::uuid,a.id,a.points-(select count(*) from public.point_uses where award_id=a.id),a.expires_at,null::timestamptz,7
 from public.point_awards a where a.owner_key=p_owner and a.expires_at>now()
 union all
 select p.id,null::uuid,p.credits-(select count(*) from public.credit_spend where purchase_id=p.id)
 -(select count(*) from public.point_uses where purchase_id=p.id),null::timestamptz,p.paid_at,p.duration_days
 from public.purchases p where p.owner_key=p_owner and p.status='paid' and p.credits>0
$$;

create function public.app_wallet_v13(p_owner text) returns jsonb
language sql stable security definer set search_path=pg_catalog,public,pg_temp as $$
 with sources as (select * from public.point_sources(p_owner) where balance>0),
 packs as (select id,credits,paid_at,status,updated_at from public.purchases where owner_key=p_owner and credits>0 and paid_at is not null),
 awards as (select * from public.point_awards where owner_key=p_owner),
 uses as (select used_at as stamp,kind,purchase_id,award_id from public.point_uses where purchase_id in(select id from packs) or award_id in(select id from awards)
   union all select used_at,'letter',purchase_id,null::uuid from public.credit_spend where purchase_id in(select id from packs)),
 activity as (
 select paid_at as stamp,'purchase' as kind,credits as delta from packs
 union all select created_at,'bonus',points from awards
 union all select stamp,kind,-1 from uses
 union all select expires_at,'expired',(select count(*) from uses where award_id=a.id)-points from awards a where expires_at<=now()
 union all select updated_at,status,(select count(*) from uses where purchase_id=p.id)-credits from packs p
   where status in ('refunded','disputed','reversed') order by stamp desc limit 30
 )
 select jsonb_build_object('points',coalesce(sum(balance),0),'bonus',coalesce(sum(balance) filter(where award is not null),0),
   'awards',coalesce(jsonb_agg(jsonb_build_object('balance',balance,'expiry',expiry) order by expiry) filter(where award is not null),'[]'),
   'history',coalesce((select jsonb_agg(jsonb_build_object('date',stamp,'kind',kind,'delta',delta) order by stamp desc) from activity),'[]'),
   'pending',(select jsonb_build_object('reference',paystack_reference,'points',credits,'price',price_version_id)
     from public.purchases where owner_key=p_owner and letter_id is null and status='pending')) from sources
$$;
-- Keep existing callers on the same authoritative balance, including older app instances.
create or replace function public.app_wallet_v10(p_owner text) returns jsonb language sql stable
set search_path=pg_catalog,public,pg_temp as $$ select public.app_wallet_v13(p_owner) $$;
create or replace function public.app_credit_usage_v9(p_owner text,p_limit integer,p_trial_owner text)
returns jsonb language plpgsql stable set search_path=pg_catalog,public,pg_temp as $$
declare v jsonb; n bigint;
begin
 v:=public.app_trial_usage_v7(p_owner,p_limit,p_trial_owner);
 if v ? 'error' or p_owner is null then return v; end if;
 select sum(balance) into n from public.point_sources(p_owner);
 return case when n>0 then v||jsonb_build_object('credits',n) else v end;
end $$;

create or replace function public.app_publish_letter_v9(p_owner text,p_id uuid,p_hash text,p_free_duration_seconds integer,p_trial_limit integer,p_trial_owner text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare v jsonb; src record;
begin
 v:=public.app_publish_letter_v7(p_owner,p_id,p_hash,p_free_duration_seconds,p_trial_limit,p_trial_owner);
 if v->>'error' is distinct from 'trial_limit_reached' then return v; end if;
 select * into src from public.point_sources(p_owner) where balance>0 order by expiry nulls last,paid,pack,award limit 1;
 if not found then return v; end if;
 if src.pack is not null then
   perform 1 from public.purchases where id=src.pack and status='paid' for update;
   if not found then return v; end if;
 end if;
 v:=public.app_publish_letter_v3(p_owner,p_id,p_hash,src.days*86400);
 if not(v ? 'error') then
   delete from public.free_trial_publications where letter_id=p_id;
   if src.pack is null then
     insert into public.point_uses(letter_id,award_id,kind) values(p_id,src.award,'letter');
   else insert into public.credit_spend(letter_id,purchase_id) values(p_id,src.pack); end if;
 end if;
 return v;
end $$;

create function public.app_extend_v13(p_owner text,p_id uuid,p_days integer)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare uid uuid:=public.app_owner_user_v4(p_owner); prior timestamptz; src record;
begin
 if uid is null or not public.app_active_account_v4(uid) or p_days is null or p_days not between 1 and 365 then return '{"error":"invalid_action"}'; end if;
 perform public.app_lock_guest_v4(p_owner);
 select expires_at into prior from public.letters where id=p_id and creator_user_id=uid and template_key='wax-seal'
   and status='published' and expires_at>now() for update;
 if not found then return '{"error":"not_found"}'; end if;
 if exists(select 1 from public.point_uses where letter_id=p_id and kind='extension') then return '{"error":"already_entitled"}'; end if;
 select * into src from public.point_sources(p_owner) where balance>0 order by expiry nulls last,paid,pack,award limit 1;
 if not found then return '{"error":"trial_limit_reached"}'; end if;
 if src.pack is not null then
   perform 1 from public.purchases where id=src.pack and status='paid' for update;
   if not found then return '{"error":"trial_limit_reached"}'; end if;
 end if;
 insert into public.point_uses(letter_id,kind,purchase_id,award_id,previous_expiry) values(p_id,'extension',src.pack,src.award,prior);
 update public.letters set expires_at=prior+make_interval(days=>p_days),updated_at=now() where id=p_id;
 return '{"ok":true}';
end $$;
create function public.reverse_extensions() returns trigger language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
begin
 update public.letters l set expires_at=u.previous_expiry,updated_at=now() from public.point_uses u
   where u.purchase_id=new.id and u.letter_id=l.id and l.status='published' and u.kind='extension';
 return new;
end $$;
create trigger reverse_extensions after update of status on public.purchases for each row
 when(old.status='paid' and new.status in ('refunded','disputed','reversed')) execute function public.reverse_extensions();

create function public.app_award_v13(p_admin uuid,p_payload jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare target uuid:=(p_payload->>'user')::uuid; award uuid:=(p_payload->>'id')::uuid;
begin
 if not exists(select 1 from public.admin_roles where user_id=p_admin and role='super_admin') then return '{"error":"admin_required"}'; end if;
 if not public.app_active_account_v4(target) then return '{"error":"not_found"}'; end if;
 insert into public.point_awards(id,owner_key,points,expires_at)
 values(award,'user:'||target,(p_payload->>'points')::int,(p_payload->>'expiry')::timestamptz) on conflict do nothing;
 if not found then return '{"error":"idempotency_conflict"}'; end if;
 insert into public.admin_audit_logs(admin_user_id,action,target_type,target_id,metadata)
 values(p_admin,'award','point_award',award,p_payload);
 return '{"ok":true}';
end $$;
revoke all on function public.reverse_extensions(),public.point_sources(text),public.app_wallet_v13(text),public.app_extend_v13(text,uuid,integer),public.app_award_v13(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.point_sources(text),public.app_wallet_v13(text),public.app_extend_v13(text,uuid,integer),public.app_award_v13(uuid,jsonb) to service_role;
notify pgrst,'reload schema';
