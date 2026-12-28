-- MBO 02: kiểm SAU migration (chỉ đọc). `dat` phải toàn true; `moc_*` phải trùng bản preflight.
select x.ten, x.ok as dat from (values
  ('2 bang moi, RLS bat', (select count(*) = 2 from pg_class where relname in ('music_arrangements','music_arrangement_versions') and relrowsecurity)),
  ('0 policy tren bang moi', not exists (select 1 from pg_policies where tablename like 'music\_arrangement%')),
  ('authenticated khong doc/ghi bang', not has_table_privilege('authenticated','public.music_arrangements','select,insert,update,delete')
       and not has_table_privilege('authenticated','public.music_arrangement_versions','select,insert,update,delete')),
  ('anon khong co quyen bang', not has_table_privilege('anon','public.music_arrangement_versions','select,insert,update,delete')),
  ('anon goi 0 ham', not exists (select 1 from pg_proc p where p.proname like 'music\_arr\_%' and has_function_privilege('anon', p.oid, 'execute'))),
  ('authenticated goi dung 6 ham', (select count(*) = 6 from pg_proc p where p.proname like 'music\_arr\_%' and has_function_privilege('authenticated', p.oid, 'execute'))),
  ('trigger chong sua/xoa', (select count(*) = 2 from pg_trigger where tgrelid = 'public.music_arrangement_versions'::regclass and not tgisinternal))) x(ten, ok);
select (select md5(string_agg(pg_get_functiondef(p.oid), '' order by p.oid::regprocedure::text)) from pg_proc p
         where p.pronamespace = 'public'::regnamespace and p.proname like 'music\_%' and p.proname not like 'music\_arr\_%') as moc_ham,
       (select count(*) from pg_policies where schemaname in ('public','storage')) as moc_policy,
       (select count(*) from public.music_works) as tac_pham, (select count(*) from public.music_work_items) as lien_ket,
       (select count(*) from public.music_xml_versions) as phien_ban_xml;
