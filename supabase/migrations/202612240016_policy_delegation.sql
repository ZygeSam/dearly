-- Repair the recursive wrapper in 005 for both existing and fresh databases.
create or replace function public.app_policy_v5() returns jsonb language sql stable set search_path=public,pg_temp as $$
 select app_policy_v4()
$$;
