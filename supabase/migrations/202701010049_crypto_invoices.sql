
create table public.crypto_invoices (
 reference text primary key references public.purchases(paystack_reference),
 invoice text unique not null,
 payment text unique,
 state text not null default 'waiting',
 updated_at timestamptz not null default now()
);
alter table public.crypto_invoices enable row level security;
revoke all on public.crypto_invoices from public,anon,authenticated;
create function public.app_crypto_v49(p_action text,p_payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 r text:=p_payload->>'reference';
 i text:=p_payload->>'invoice';
 t text:=p_payload->>'payment';
 s text:=p_payload->>'state';
 c public.crypto_invoices;
begin
 if r is null or r !~ '^dearly-nowpayments-[0-9a-f]{48}$' then return '{"error":"invalid_input"}';end if;
 if p_action='bind' then
   if i is null or i !~ '^[0-9]{1,32}$' or not exists(select 1 from public.purchases where paystack_reference=r and status='pending') then return '{"error":"invalid_input"}'; end if;
   insert into public.crypto_invoices(reference,invoice) values(r,i) on conflict do nothing;
 elsif p_action not in ('read','update') then return '{"error":"invalid_input"}';end if;
 select * into c from public.crypto_invoices where reference=r for update;
 if not found then return '{"error":"not_found"}';end if;
 if p_action!='read' and c.invoice is distinct from i then return '{"error":"verification_mismatch"}';end if;
 if p_action='update' then
   if t is null or t !~ '^[0-9]{1,32}$' or s is null or s not in ('waiting','confirming','confirmed','sending','partially_paid','failed','expired','finished','refunded','underpaid','overpaid') then return '{"error":"invalid_input"}';end if;
   if c.state in ('finished','overpaid','refunded') and (c.payment<>t or c.state='refunded' or s not in ('finished','overpaid','refunded')) then return to_jsonb(c); end if;
   update public.crypto_invoices set payment=t,state=s,updated_at=now() where reference=r returning * into c;
 end if;
 return to_jsonb(c);
end $$;
revoke all on function public.app_crypto_v49(text,jsonb) from public,anon,authenticated;
grant execute on function public.app_crypto_v49(text,jsonb) to service_role;
