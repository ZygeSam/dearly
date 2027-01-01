-- Retain only the number of pre-registration guest publications, not a guest credential.
create table public.signup_trial_usage (
 user_id uuid primary key references auth.users(id) on delete cascade,
 spent integer not null check(spent>=0)
);
alter table public.signup_trial_usage enable row level security;
revoke all on public.signup_trial_usage from public,anon,authenticated;
grant select on public.signup_trial_usage to service_role;

create function public.app_signup_trials_v51(p_user uuid,p_guest text) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 if not public.app_active_account_v4(p_user) then return '{"error":"sign_in_required"}';end if;
 insert into public.signup_trial_usage(user_id,spent)
 select u.id,(select count(*) from public.free_trial_publications f
  where f.owner_key=p_guest and f.published_at<=u.created_at)
 from auth.users u where u.id=p_user and u.created_at>=now()-interval '1 hour'
 and (p_guest is null or p_guest ~ '^[0-9a-f]{64}$')
 and not exists(select 1 from public.guest_claims where guest_key=p_guest and user_id<>p_user)
 on conflict(user_id) do nothing;
 return '{"ok":true}';
end $$;

alter function public.app_trial_usage_v7(text,integer,text) rename to trial_usage_before_v51;
create function public.app_trial_usage_v7(p_owner text,p_limit integer,p_trial_owner text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
 base jsonb:=public.trial_usage_before_v51(p_owner,p_limit,p_trial_owner);
 uid uuid:=public.app_owner_user_v4(p_owner);
 guest_used integer;
 total integer;
begin
 if uid is null or base?'error' or p_limit<=1 then return base;end if;
 -- Previously registered members can still have a guest ledger linked by a claim.
 select coalesce((select spent from public.signup_trial_usage where user_id=uid),
   (select count(*) from public.guest_claims c join public.free_trial_publications f on f.owner_key=c.guest_key
   join auth.users u on u.id=c.user_id where c.user_id=uid and f.published_at<=u.created_at))
 into guest_used;
 total:=least(p_limit,(base->>'used')::int+least(p_limit-1,guest_used));
 return jsonb_build_object('limit',p_limit,'used',total,'remaining',p_limit-total);
end $$;

create function public.app_referral_summary_v51(p_user uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare summary jsonb;
begin
 if not public.app_active_account_v4(p_user) then return '{"error":"sign_in_required"}';end if;
 summary:=public.app_referrals_v19('summary',jsonb_build_object('userId',p_user));
 return summary || (select jsonb_build_object('referredUsers',count(*),'lastReferralAt',max(attributed_at))
 from public.referral_attributions where referrer_user_id=p_user);
end $$;
revoke all on function public.app_signup_trials_v51(uuid,text),public.app_trial_usage_v7(text,integer,text),public.app_referral_summary_v51(uuid) from public,anon,authenticated;
grant execute on function public.app_signup_trials_v51(uuid,text),public.app_trial_usage_v7(text,integer,text),public.app_referral_summary_v51(uuid) to service_role;
notify pgrst,'reload schema';
