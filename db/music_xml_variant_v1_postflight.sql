-- CHỈ ĐỌC. Sau migration.
select jsonb_build_object(
  'bang', to_regclass('public.music_xml_variants') is not null,
  'rls', (select relrowsecurity from pg_class where oid = to_regclass('public.music_xml_variants')),
  'so_dong', (select count(*) from public.music_xml_variants),
  'quyen_bang_anon_auth', has_table_privilege('anon','public.music_xml_variants','select') or has_table_privilege('authenticated','public.music_xml_variants','select'),
  'ham', (select jsonb_agg(jsonb_build_object('ten', p.proname, 'anon', has_function_privilege('anon', p.oid, 'execute'), 'auth', has_function_privilege('authenticated', p.oid, 'execute'), 'definer', p.prosecdef) order by p.proname)
          from pg_proc p where p.proname like 'music\_xml\_variant\_%')
) as kiem_sau;
