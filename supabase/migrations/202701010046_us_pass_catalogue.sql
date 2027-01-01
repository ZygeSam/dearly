-- Seed the US book only where missing. Do not reactivate disabled markets.
with created as (
 insert into public.price_books(market,currency,active) values('US','USD',true)
 on conflict(market,currency) do nothing returning id
)
insert into public.price_versions(price_book_id,product_code,amount_minor,duration_days,enabled,effective_from)
select b.id,o.code,o.usd,case o.months when 12 then 365 when 3 then 90 else 30 end,true,now()
from created b cross join public.membership_offers o;
