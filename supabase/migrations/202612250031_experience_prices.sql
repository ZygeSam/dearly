-- Catalogue prices only. Existing purchases, balances, plan exemptions and unlocks are unchanged.
update public.reveal_catalogue
set credit_cost = case
  when key in ('a-thousand-roses','north-pole-express','museum-of-kindness') then 20
  when key in ('wipe-to-discover','break-the-seal','christmas-tree','christmas-village',
    'christmas-aurora','christmas-sleigh','christmas-workshop','christmas-star',
    'christmas-post','christmas-market','christmas-globe','christmas-deer',
    'christmas-candle','christmas-cabin','christmas-bell') then 15
  else 10
end
where number between 1 and 63;
notify pgrst, 'reload schema';
