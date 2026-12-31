-- Run only on a disposable sandbox after migration 014. Never updates an existing book.
begin;
insert into public.products(code,template_key,credits,amount_minor,currency,active)
values ('frosted-window','frosted-window',0,100000,'NGN',true),('christmas-tree','christmas-tree',0,150000,'NGN',true),('wax-single','wax-seal',1,75000,'NGN',true),('wax-five','wax-seal',5,300000,'NGN',true),('wax-fifteen','wax-seal',15,750000,'NGN',true);
insert into public.price_books(market,currency,active) values('NG','NGN',true);
insert into public.price_versions(price_book_id,product_code,amount_minor,duration_days,enabled,effective_from)
select b.id,p.code,p.amount_minor,30,true,now() from public.products p cross join public.price_books b
where b.market='NG' and b.currency='NGN' and p.code in ('frosted-window','christmas-tree','wax-single','wax-five','wax-fifteen');
commit;
