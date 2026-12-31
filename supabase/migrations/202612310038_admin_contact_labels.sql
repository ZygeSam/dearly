-- Resolve only identities already in the corresponding authorised report.
create function public.app_contact_labels_v38(p_admin uuid,p_payload jsonb)
returns jsonb language sql stable security definer set search_path=pg_catalog,public,pg_temp as $$
 with roles as (select role from public.admin_roles where user_id=p_admin),
 contacts as (
 select a.user_id as id,a.user_id as member from public.ambassadors a
 where exists(select from roles where role in ('finance','super_admin'))
 and a.user_id in (select value::uuid from jsonb_array_elements_text(p_payload->'ambassadors'))
 union all
 select p.id,public.app_owner_user_v4(p.owner_key) from public.purchases p
 where exists(select from roles where role in ('finance','super_admin'))
 and p.id in (select value::uuid from jsonb_array_elements_text(p_payload->'purchases'))
 union all
 select l.id,l.creator_user_id from public.letters l
 where exists(select from roles where role='super_admin')
 and l.id in (select value::uuid from jsonb_array_elements_text(p_payload->'letters'))
 )
 select coalesce(jsonb_object_agg(c.id,u.email),'{}'::jsonb)
 from contacts c join auth.users u on c.member=u.id where u.deleted_at is null
$$;
revoke all on function public.app_contact_labels_v38(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.app_contact_labels_v38(uuid,jsonb) to service_role;
