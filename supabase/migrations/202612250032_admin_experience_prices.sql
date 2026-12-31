-- v28 management with explicit experience prices for all catalogue tiers.
create or replace function public.app_management_v27(p_admin uuid,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare
 op text:=coalesce(p_payload->>'op','report'); c text:=p_payload->>'currency';
 first_day date:=(p_payload->>'from')::date;last_day date:=(p_payload->>'to')::date;
 root boolean;finance boolean;analyst boolean; target uuid; report jsonb; prior jsonb;
begin
 perform set_config('TimeZone','UTC',true);
 select coalesce(bool_or(role='super_admin'),false),coalesce(bool_or(role in ('super_admin','finance')),false),
 coalesce(bool_or(role in ('super_admin','analyst')),false) into root,finance,analyst from public.admin_roles where user_id=p_admin;
 if not (case when op='insights' then analyst when op in ('budget','asset','report','reconcile') then finance else root end) then return '{"error":"admin_required"}';end if;
 if first_day is null or last_day is null or last_day<first_day or last_day-first_day>366 or c is null or c !~ '^[A-Z]{3}$' then return '{"error":"invalid_input"}';end if;
 if op='experience' then
   select to_jsonb(r) into prior from public.reveal_catalogue r where key=p_payload->>'key' for update;
   if prior is null then return '{"error":"invalid_input"}'; end if;
   if coalesce(p_payload->>'cost','') not in ('10','15','20') then return '{"error":"invalid_input"}'; end if;
   update public.reveal_catalogue set tier=p_payload->>'tier',credit_cost=(p_payload->>'cost')::int where key=p_payload->>'key';
 elsif op='addon' then
   select to_jsonb(r) into prior from public.addon_catalogue r where code=p_payload->>'code' for update;
   if prior is null then return '{"error":"invalid_input"}'; end if;
   update public.addon_catalogue set credit_cost=(p_payload->>'cost')::int,updated_at=now() where code=p_payload->>'code';
 elsif op='rule' then
   select to_jsonb(r) into prior from public.reward_rules r where event_code=p_payload->>'event' for update;
   if prior is null then return '{"error":"invalid_input"}';end if;
   update public.reward_rules set points=(p_payload->>'points')::int,daily_limit=(p_payload->>'limit')::int where event_code=p_payload->>'event';
   if p_payload->>'event' in ('challenge_7d','challenge_30d') then
     update public.challenges set xp_reward=(p_payload->>'points')::int where (goal_days>=30)=(p_payload->>'event'='challenge_30d');
   end if;
 elsif op='challenge' then
   select to_jsonb(ch) into prior from public.challenges ch where code=p_payload->>'code' for update;
   if prior is null then return '{"error":"invalid_input"}';end if;
   update public.challenges set promo_points_reward=(p_payload->>'points')::int,active=(p_payload->>'active')::boolean where code=p_payload->>'code';
 elsif op='commission' then
   select to_jsonb(r) into prior from public.referral_settings r where id=1 for update;
   update public.referral_settings set direct_bps=(p_payload->>'bps')::int,hold_days=(p_payload->>'hold')::int,
   attribution_days=(p_payload->>'days')::int,updated_at=now() where id=1;
 elsif op='asset' then
   target:=(p_payload->>'expense')::uuid;
   if not exists(select from public.finance_expenses where id=target and kind='capex' and currency=c) then return '{"error":"invalid_input"}';end if;
   select to_jsonb(a) into prior from public.asset_terms a where expense_id=target;
   insert into public.asset_terms values(target,(p_payload->>'months')::int)
    on conflict(expense_id) do update set months=excluded.months;
 elsif op='budget' then
   select to_jsonb(b) into prior from public.monthly_budgets b where currency=c and period=date_trunc('month',first_day)::date;
   insert into public.monthly_budgets values(c,date_trunc('month',first_day)::date,(p_payload->>'amount')::bigint)
    on conflict(currency,period) do update set amount_minor=excluded.amount_minor;
 elsif op='insights' then
   return jsonb_build_object('events',coalesce((select jsonb_agg(t) from (select event_name,count(*) as events from public.analytics_events where created_at>=first_day and created_at<last_day+1 group by event_name order by events desc)t),'[]'),
   'customers',coalesce((select jsonb_agg(t) from (select left(md5(owner_key),12) as member,count(*) orders,sum(amount_minor) sales_minor,
    max(paid_at)::date last_purchase,sum(credits) credits from public.purchases where funding_source='external' and status='paid' and currency=c
    and paid_at>=first_day and paid_at<last_day+1 group by owner_key order by orders desc,sales_minor desc limit 50)t),'[]'));
 elsif op='reconcile' then
   return jsonb_build_object('orders',coalesce((select jsonb_agg(t) from (select paystack_reference as reference,amount_minor,currency,status,transaction_id,credits,id
   from public.purchases where funding_source='external' and currency=c and paystack_reference like 'dearly-%' and paystack_reference not like 'dearly-flutterwave-%' and created_at>=first_day and created_at<last_day+1 order by created_at desc,id limit 1001)t),'[]'));
 elsif op not in ('controls','report') then return '{"error":"invalid_action"}';
 end if;
 if op in ('experience','addon','rule','commission','asset','budget','challenge') then
   insert into public.admin_audit_logs(admin_user_id,action,target_type,target_id,metadata)
   values(p_admin,'change_'||op,op,coalesce(target,p_admin),jsonb_build_object('before',prior,'after',p_payload));
 end if;
 if op in ('experience','addon','rule','commission','controls','challenge') then
 return jsonb_build_object('experiences',(select jsonb_agg(t order by name) from (select key,name,tier,credit_cost from public.reveal_catalogue)t),'addons',(select jsonb_agg(t order by name) from (select code,name,credit_cost from public.addon_catalogue)t),'rules',(select jsonb_agg(r order by event_code) from public.reward_rules r),
 'challenges',(select jsonb_agg(ch order by code) from public.challenges ch), 'rates',(select to_jsonb(r) from public.referral_settings r where id=1),
 'audit',coalesce((select jsonb_agg(t) from (select created_at,admin_user_id as actor,action,target_type,target_id as target from public.admin_audit_logs where created_at>=first_day and created_at<last_day+1 order by created_at desc limit 100)t),'[]'));
 end if;
 with expenses as (
 select coalesce(sum(amount_minor) filter(where kind='opex'),0) opex,coalesce(sum(amount_minor) filter(where kind='cost'),0) direct,coalesce(sum(amount_minor) filter(where kind='capex'),0) capex from public.finance_expenses where currency=c and incurred between first_day and last_day
 ), orders as (
 select count(*) as paid_orders,coalesce(sum(amount_minor),0) sales,coalesce(sum(amount_minor) filter(where credits=0 or product_code in(select code from public.membership_offers)),0) direct_sales
 from public.purchases where currency=c and funding_source='external' and status='paid' and paid_at>=first_day and paid_at<last_day+1
 ), uses as (
 select purchase_id,used_at,units from public.letter_debits union all select purchase_id,used_at,1 from public.credit_spend union all select purchase_id,used_at,1 from public.point_uses
 union all select purchase_id,used_at,1 from public.addon_uses union all select purchase_id,unlocked_at,credits_spent from public.reveal_unlocks
 ), packs as (
 select p.id,p.amount_minor,p.credits,coalesce(sum(u.units),0) as used,coalesce(sum(u.units) filter(where u.used_at<first_day),0) as prev
 from public.purchases p join uses u on u.purchase_id=p.id where p.currency=c and p.credits>0 and p.status='paid' and u.used_at<last_day+1 group by p.id
 ), rev as (
 select coalesce(sum(floor(amount_minor::numeric*least(used,credits)/credits)-floor(amount_minor::numeric*least(prev,credits)/credits)),0) redeemed from packs
 ), plan as (
 select coalesce(sum(b.amount_minor::numeric*(least(last_day+1,(period+interval '1 month')::date)-greatest(period,first_day))/((period+interval '1 month')::date-period)),0) planned from public.monthly_budgets b where currency=c and period<=last_day and (period+interval '1 month')::date>first_day
 ), assets as (
 select e.id as expense,e.description,e.incurred,e.amount_minor,a.months,
 (extract(year from age(date_trunc('month',last_day),date_trunc('month',e.incurred)))*12+extract(month from age(date_trunc('month',last_day),date_trunc('month',e.incurred)))+1) elapsed,
 (extract(year from age(date_trunc('month',first_day),date_trunc('month',e.incurred)))*12+extract(month from age(date_trunc('month',first_day),date_trunc('month',e.incurred)))) previous
 from public.finance_expenses e left join public.asset_terms a on a.expense_id=e.id where kind='capex' and currency=c and incurred<=last_day
 ), schedule as (
 select expense,description,incurred,months,amount_minor,
 case when months is not null then amount_minor-floor(amount_minor*least(elapsed,months)/months) end book_minor,
 case when months is not null then floor(amount_minor*least(elapsed,months)/months)-floor(amount_minor*greatest(0,least(previous,months))/months) end charge_minor from assets
 ), totals as (
 select *,direct_sales+redeemed revenue,
 (select coalesce(sum(charge_minor),0) from schedule) depreciation,
 (select coalesce(sum(commission_minor),0) from public.commission_ledger where currency=c and entry_type='accrual' and status in ('pending','approved','available','paid') and created_at>=first_day and created_at<last_day+1) commissions,
 (select coalesce(sum(amount_minor),0) from public.referral_payouts where currency=c and status='paid' and processed_at>=first_day and processed_at<last_day+1) payouts
 from expenses cross join orders cross join rev cross join plan
 )
 select jsonb_build_object('metrics',jsonb_build_object('orders',paid_orders,'sales_minor',sales,'revenue_minor',revenue,'opex_minor',opex,'direct_minor',direct,'capex_minor',capex,'depreciation_minor',depreciation,'commissions_minor',commissions,'payouts_minor',payouts,'operatingProfit_minor',revenue-direct-opex-depreciation-commissions,'cashMovementEstimate_minor',sales-opex-direct-capex-payouts,'opexBudget_minor',round(planned),'budgetRemaining_minor',round(planned)-opex,'salesForecast30Days_minor',round(sales*30.0/(last_day-first_day+1))),
 'assets',coalesce((select jsonb_agg(t order by incurred desc) from schedule t),'[]')) into report from totals;
 return report;
end $$;
