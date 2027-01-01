-- Only provider tokens and masked destinations persist. Freeze each destination at reservation.
create table public.payout_accounts(
 member uuid primary key references public.ambassadors(user_id) on delete cascade,
 bank text not null, holder text not null, last4 text not null check(last4 ~ '^[0-9]{4}$'),
 recipient text not null check(recipient ~ '^RCP_[a-zA-Z0-9]+$'), mode text not null check(mode in ('test','live')),
 changed_at timestamptz default now() not null
);
create table public.payout_transfers(
 payout uuid primary key references public.referral_payouts(id),
 recipient text not null,mode text not null,bank text not null,last4 text not null,
 ref text unique not null,state text not null default 'reserved' check(state in ('reserved','submitted','otp','pending','success','failed','reversed','cancelled')),
 transfer_code text, fee_minor bigint,updated_at timestamptz default now() not null
);
create table public.hosted_checkouts(
 reference text primary key references public.purchases(paystack_reference),
 provider text not null check(provider in ('stripe','bachs')),session_id text unique not null,
 proof jsonb,created_at timestamptz default now() not null
);
alter table public.payout_accounts enable row level security;
alter table public.payout_transfers enable row level security;
alter table public.hosted_checkouts enable row level security;
revoke all on public.payout_accounts,public.payout_transfers,public.hosted_checkouts from public,anon,authenticated,service_role;
create function public.app_money_v43(p_action text,p_payload jsonb) returns jsonb language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare u uuid:=(p_payload->>'userId')::uuid; adm uuid:=(p_payload->>'admin')::uuid;
 b public.payout_accounts%rowtype; p public.referral_payouts%rowtype; tr public.payout_transfers%rowtype;
 h public.hosted_checkouts%rowtype; v jsonb; st text:=p_payload->>'state'; refid text:=p_payload->>'reference';
begin
 if p_action='unsettled' then
  return (select coalesce(jsonb_agg(ref),'[]'::jsonb) from (select ref from public.payout_transfers where mode=p_payload->>'mode' and state in ('submitted','pending','otp') order by updated_at limit 12)t);
 end if;
 if p_action='bind' then
  if p_payload->>'provider' not in ('stripe','bachs') or refid not like 'dearly-'||(p_payload->>'provider')||'-%' or not exists(select 1 from public.purchases where paystack_reference=refid and status='pending') then return '{"error":"invalid_input"}';end if;
  insert into public.hosted_checkouts(reference,provider,session_id) values(refid,p_payload->>'provider',p_payload->>'session') on conflict(reference) do nothing;
  if not exists(select 1 from public.hosted_checkouts where reference=refid and session_id=p_payload->>'session') then return '{"error":"idempotency_conflict"}';end if;
  return '{"ok":true}';
 elsif p_action in ('session','proof') then
  select * into h from public.hosted_checkouts where (reference=refid or session_id=p_payload->>'session') and provider=p_payload->>'provider' for update;
  if not found then return '{"error":"not_found"}';end if;
  select jsonb_build_object('reference',h.reference,'session',h.session_id,'amount',amount_minor,'currency',currency,'orderId',id,'letterId',coalesce(letter_id::text,'wallet')) into v from public.purchases where paystack_reference=h.reference;
  if p_action='proof' then
   if p_payload->>'session' is distinct from h.session_id or p_payload->>'amount' is distinct from v->>'amount' or p_payload->>'currency' is distinct from v->>'currency' or coalesce(p_payload->>'transactionId','')='' or (h.proof is not null and h.proof->>'transactionId' is distinct from p_payload->>'transactionId') then return '{"error":"verification_mismatch"}';end if;
   h.proof:=jsonb_build_object('transactionId',p_payload->>'transactionId','status','success');
   update public.hosted_checkouts set proof=h.proof where reference=h.reference;
  end if;
  return v||coalesce(h.proof,'{}');
 end if;
 if p_action in ('account','save','remove','reserve') then
  if u is null or not public.app_active_account_v4(u) or not exists(select 1 from public.ambassadors where user_id=u and status='active') then return '{"error":"forbidden"}';end if;
  perform pg_advisory_xact_lock(hashtextextended('payout:'||u||':NGN',19));
  select * into b from public.payout_accounts where member=u for update;
  if p_action='account' then
   return jsonb_build_object('bank',b.bank,'holder',b.holder,'last4',b.last4,'mode',b.mode,'changedAt',b.changed_at);
  elsif p_action='reserve' then
   if b.member is null or b.mode is distinct from p_payload->>'mode' or p_payload->>'currency' is distinct from 'NGN' or b.changed_at is distinct from (p_payload->>'changedAt')::timestamptz then return '{"error":"invalid_state"}';end if;
   v:=public.app_referrals_v19('request_payout',p_payload);
   if v?'error' then return v;end if;
   insert into public.payout_transfers(payout,recipient,mode,bank,last4,ref) values((v->>'id')::uuid,b.recipient,b.mode,b.bank,b.last4,'dearly-'||(v->>'id'));
   return v;
  end if;
  if exists(select 1 from public.referral_payouts where ambassador_user_id=u and status in ('requested','approved')) then return '{"error":"invalid_state"}';end if;
  if p_action='remove' then delete from public.payout_accounts where member=u;return '{"ok":true}';end if;
  insert into public.payout_accounts(member,bank,holder,last4,recipient,mode) values(u,p_payload->>'bank',p_payload->>'holder',p_payload->>'last4',p_payload->>'recipient',p_payload->>'mode')
  on conflict(member) do update set bank=excluded.bank,holder=excluded.holder,last4=excluded.last4,recipient=excluded.recipient,mode=excluded.mode,changed_at=clock_timestamp();
  return '{"ok":true}';
 end if;
 if p_action in ('admin','send','check','reject') then
  if not exists(select 1 from public.admin_roles where user_id=adm and role in ('super_admin','finance')) then return '{"error":"admin_required"}';end if;
  if p_action='admin' then
   v:=public.app_referrals_v19('admin_list',p_payload);
   return v||jsonb_build_object('payouts',coalesce((select jsonb_agg(x||jsonb_build_object('bank',t.bank,'last4',t.last4,'transferState',t.state,'feeMinor',t.fee_minor,'mode',t.mode) order by n) from jsonb_array_elements(v->'payouts') with ordinality a(x,n) left join public.payout_transfers t on t.payout=(x->>'id')::uuid),'[]'::jsonb));
  end if;
 elsif p_action not in ('lookup','settle') then return '{"error":"invalid_input"}';end if;
 select * into tr from public.payout_transfers where payout=(p_payload->>'id')::uuid or ref=refid for update;
 if not found then return '{"error":"not_found"}';end if;
 select * into p from public.referral_payouts where id=tr.payout for update;
 if p_action='reject' then
  if tr.state<>'reserved' then return '{"error":"invalid_state"}';end if;
  v:=public.app_referrals_v19('process_payout',jsonb_build_object('id',p.id,'status','rejected','admin',adm));
  if not(v?'error') then update public.payout_transfers set state='cancelled' where payout=p.id;end if;
  return v;
 end if;
 if tr.mode is distinct from p_payload->>'mode' then return '{"error":"invalid_state"}';end if;
 if p_action='send' then
  if tr.state<>'reserved' or p.status<>'requested' or not public.app_active_account_v4(p.ambassador_user_id) or not exists(select 1 from public.ambassadors where user_id=p.ambassador_user_id and status='active') then return '{"error":"invalid_state"}';end if;
  perform pg_advisory_xact_lock(hashtextextended('payout:'||p.ambassador_user_id||':NGN',19));
  if (select coalesce(sum(commission_minor),0) from public.commission_ledger where ambassador_user_id=p.ambassador_user_id and currency='NGN' and entry_type in ('accrual','adjustment') and status in ('approved','available')) <
     (select coalesce(sum(amount_minor),0) from public.referral_payouts where ambassador_user_id=p.ambassador_user_id and currency='NGN' and status in ('requested','approved','paid')) then return '{"error":"insufficient_commission_balance"}';end if;
  v:=public.app_referrals_v19('process_payout',jsonb_build_object('id',p.id,'status','approved','admin',adm));
  if v?'error' then return v;end if;
  update public.payout_transfers set state='submitted',updated_at=now() where payout=p.id;
 elsif p_action='settle' then
  if refid is distinct from tr.ref or p_payload->>'amount' is distinct from p.amount_minor::text or p_payload->>'currency' is distinct from 'NGN' or p_payload->>'recipient' is distinct from tr.recipient or st is null or st not in ('otp','pending','success','failed','reversed') or tr.state in ('reserved','cancelled') then return '{"error":"verification_mismatch"}';end if;
  if tr.state=st or tr.state in ('failed','reversed') or (tr.state='success' and st<>'reversed') then return jsonb_build_object('state',tr.state);end if;
  update public.payout_transfers set state=st,transfer_code=coalesce(p_payload->>'transferCode',transfer_code),fee_minor=coalesce((p_payload->>'fee')::bigint,fee_minor),updated_at=now() where payout=p.id;
  if st in ('failed','reversed','success') then
   update public.referral_payouts set status=case when st='success' then 'paid' else 'rejected' end,reference=tr.ref,processed_at=now() where id=p.id;
   if st='success' then
    insert into public.commission_ledger(event_key,ambassador_user_id,payout_id,commission_minor,currency,entry_type,status) values('payout:'||p.id,p.ambassador_user_id,p.id,-p.amount_minor,p.currency,'payout','paid') on conflict(event_key) do nothing;
   else update public.commission_ledger set status='reversed' where payout_id=p.id and entry_type='payout';end if;
   insert into public.admin_audit_logs(admin_user_id,action,target_type,target_id,metadata) values(p.processed_by,'paystack_'||st,'referral_payout',p.id,jsonb_build_object('reference',tr.ref,'amount',p.amount_minor));
  end if;
  return jsonb_build_object('state',st);
 end if;
 return jsonb_build_object('reference',tr.ref,'recipient',tr.recipient,'amount',p.amount_minor,'state',tr.state,'code',tr.transfer_code);
end $$;
revoke all on function public.app_money_v43(text,jsonb) from public,anon,authenticated;
grant execute on function public.app_money_v43(text,jsonb) to service_role;
