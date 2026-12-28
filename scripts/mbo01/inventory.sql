-- CHỈ ĐỌC: dấu vân tay cấu trúc, mỗi dòng "loại|đối tượng|md5". Chạy trên production và trên bản sao rồi so.
with ns as (select oid, nspname from pg_namespace where nspname in ('public', 'tva_private', 'mira_private')),
rel as (select c.*, format('%I.%I', n.nspname, c.relname) fq from pg_class c join ns n on n.oid = c.relnamespace
        where c.relkind in ('r', 'v') and not exists (select 1 from pg_depend d where d.objid = c.oid and d.deptype = 'e'))
select * from (
  select 'function' k, p.oid::regprocedure::text o, md5(p.prosrc || p.prosecdef::text || coalesce(array_to_string(p.proconfig, ','), '') || p.provolatile::text) h
    from pg_proc p join ns n on n.oid = p.pronamespace where p.prokind in ('f', 'p') and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  union all select 'function_grant', p.oid::regprocedure::text, md5(concat_ws(',', has_function_privilege('anon', p.oid, 'execute'),
      has_function_privilege('authenticated', p.oid, 'execute'), has_function_privilege('service_role', p.oid, 'execute')))
    from pg_proc p join ns n on n.oid = p.pronamespace where p.prokind in ('f', 'p') and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  union all select 'column', r.fq || '.' || a.attname, md5(concat_ws(',', format_type(a.atttypid, a.atttypmod), a.attnotnull, a.attgenerated, a.attidentity,
      coalesce(pg_get_expr(d.adbin, d.adrelid), ''), has_column_privilege('anon', r.oid, a.attnum, 'select'),
      has_column_privilege('authenticated', r.oid, a.attnum, 'select'), has_column_privilege('authenticated', r.oid, a.attnum, 'update')))
    from rel r join pg_attribute a on a.attrelid = r.oid and a.attnum > 0 and not a.attisdropped
    left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
  union all select 'table', r.fq, md5(concat_ws(',', r.relkind, r.relrowsecurity, has_table_privilege('anon', r.oid, 'select,insert,update,delete'),
      has_table_privilege('authenticated', r.oid, 'select'), has_table_privilege('authenticated', r.oid, 'insert'),
      has_table_privilege('authenticated', r.oid, 'update'), has_table_privilege('authenticated', r.oid, 'delete'))) from rel r
  union all select 'constraint', r.fq || '.' || c.conname, md5(pg_get_constraintdef(c.oid)) from pg_constraint c join rel r on r.oid = c.conrelid where c.contype <> 'n'
  union all select 'trigger', c.oid::regclass::text || '.' || t.tgname, md5(pg_get_triggerdef(t.oid) || t.tgenabled::text)
    from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_proc p on p.oid = t.tgfoid
   where not t.tgisinternal and (c.relnamespace in (select oid from ns) or (c.relnamespace::regnamespace::text in ('auth', 'storage') and p.pronamespace in (select oid from ns)))
  union all select 'policy', schemaname || '.' || tablename || '.' || policyname, md5(concat_ws(',', permissive, cmd, roles::text, qual, with_check))
    from pg_policies where schemaname in ('public', 'tva_private', 'mira_private') or (schemaname = 'storage' and tablename = 'objects')
) x order by 1, 2;
