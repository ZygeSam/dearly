-- Preserve the original 40 keys, prices, unlocks and permissions.
alter table public.reveal_catalogue drop constraint reveal_catalogue_number_check,
add constraint reveal_catalogue_number_check check(number between 1 and 81);
insert into public.reveal_catalogue(key,number,name,direction,tier,credit_cost,is_flagship,tagline,interaction_label) values
('a-thousand-roses',41,'A Thousand Roses','romantic','signature',1,false,'Open a moonlit garden and press a rose between the pages.','Unlock the garden'),
('north-pole-express',42,'North Pole Express','cinematic','signature',1,false,'A Christmas journey to a snowbound station and a parcel in your name.','Punch my ticket'),
('museum-of-kindness',43,'The Museum of Kindness','magical','signature',1,false,'Discover three quiet acts of kindness in a private gallery.','Explore the exhibits');
notify pgrst, 'reload schema';
