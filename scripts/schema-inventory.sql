select json_build_object(
'columns',(select json_agg(concat_ws('|',table_name,column_name,data_type,is_nullable)) from information_schema.columns where table_schema='public' and table_name<>'dearly_migrations'),
'rls',(select json_agg(tablename||'|'||rowsecurity::text) from pg_tables where schemaname='public' and tablename<>'dearly_migrations'),
'functions',(select json_agg(concat_ws('|',proname,pg_get_function_identity_arguments(p.oid),prosecdef::text)) from pg_proc p where pronamespace='public'::regnamespace and not exists(select from pg_depend d where d.classid='pg_proc'::regclass and d.objid=p.oid and d.deptype='e'))
) as inventory;
