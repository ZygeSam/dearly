-- Replace future USD prices only. Preserve existing order snapshots.
update public.membership_offers set usd=case months when 3 then monthly*27/10 else monthly*96/10 end
from (values ('Basic',100),('Standard',500),('Premium',1000)) rates(label,monthly)
where title=label and months in (3,12);
update public.price_versions v set enabled=false from public.price_books b,public.membership_offers o
where b.id=v.price_book_id and o.code=v.product_code and b.currency='USD' and b.active and o.months in (3,12) and v.enabled;
insert into public.price_versions(price_book_id,product_code,amount_minor,duration_days,enabled,effective_from)
select b.id,o.code,o.usd,case o.months when 12 then 365 when 3 then 90 else 30 end,true,now()
from public.price_books b cross join public.membership_offers o where b.currency='USD' and b.active
and not exists(select 1 from public.price_versions v where v.price_book_id=b.id and v.product_code=o.code and v.enabled);
-- USD transfers remain unavailable until a USD payout rail is configured.
alter table public.referral_payouts add constraint usd_payout_floor check(currency <> 'USD' or amount_minor >= 500) not valid;
