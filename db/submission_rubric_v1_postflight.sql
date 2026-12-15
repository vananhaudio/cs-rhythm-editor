/*
POSTFLIGHT SUBMISSION RUBRIC V1 — READ-ONLY. Chạy SAU setup. GATE PASS = đủ object · bảng bật RLS không policy không grant · lt_grade/lt_grades chỉ authenticated ·
cl_checkpoint_rubric không cấp cho ai · MỌI rubric đã xuất bản đều hợp lệ (nếu sai thì lt_grade từ chối bài đó → STOP để sửa nội dung).
*/
with rub as (
  select s.id as session_id, x.b ->> 'id' as cp, x.b -> 'rubric' as r
  from public.class_sessions s join public.class_lesson_content c on c.session_id = s.id and c.status = 'published'
  cross join lateral jsonb_array_elements(c.blocks) x(b)
  where jsonb_typeof(x.b) = 'object' and x.b ->> 'kind' = 'checkpoint' and x.b ? 'rubric'
), fn(sig, auth_ok) as (
  values ('public.lt_grade(uuid,jsonb,text,text,bigint[],jsonb,text,text,text)', true), ('public.lt_grades(uuid)', true), ('public.cl_checkpoint_rubric(uuid,integer,text)', false)
), checks as (
  select 'object'::text as section, f.sig as item, case when to_regprocedure(f.sig) is not null then 'present' else 'absent' end as detail,
         case when to_regprocedure(f.sig) is not null then 'OK' else 'STOP' end as status from fn f
  union all
  select 'object', 'table learning_grades', coalesce(to_regclass('public.learning_grades')::text, 'absent'),
         case when to_regclass('public.learning_grades') is not null and (select relrowsecurity from pg_class where oid = to_regclass('public.learning_grades'))
               and not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'learning_grades') then 'OK' else 'STOP' end
  union all
  select 'grant', 'bảng learning_grades cấp cho anon/authenticated', (select count(*) from information_schema.role_table_grants where table_schema = 'public' and table_name = 'learning_grades' and grantee in ('anon','authenticated','PUBLIC'))::text,
         case when exists (select 1 from information_schema.role_table_grants where table_schema = 'public' and table_name = 'learning_grades' and grantee in ('anon','authenticated','PUBLIC')) then 'STOP' else 'OK' end
  union all
  select 'grant', f.sig || ': anon ✗ · authenticated ' || case when f.auth_ok then '✓' else '✗' end,
         coalesce(has_function_privilege('anon', to_regprocedure(f.sig), 'execute')::text || ' / ' || has_function_privilege('authenticated', to_regprocedure(f.sig), 'execute')::text, 'absent'),
         case when to_regprocedure(f.sig) is not null and not has_function_privilege('anon', to_regprocedure(f.sig), 'execute')
               and has_function_privilege('authenticated', to_regprocedure(f.sig), 'execute') = f.auth_ok then 'OK' else 'STOP' end from fn f
  union all
  select 'rubric', r.cp || ' @ ' || r.session_id, case when jsonb_typeof(r.r) = 'array' then jsonb_array_length(r.r)::text || ' tiêu chí' else 'KHÔNG phải danh sách' end,
         case when jsonb_typeof(r.r) = 'array' and jsonb_array_length(r.r) between 1 and 10
               and not exists (select 1 from jsonb_array_elements(r.r) c where jsonb_typeof(c) <> 'object' or jsonb_typeof(c -> 'id') <> 'string' or jsonb_typeof(c -> 'ten') <> 'string' or jsonb_typeof(c -> 'diem') <> 'number'
                                 or (c ->> 'id') !~ '^[0-9A-Za-z][0-9A-Za-z_-]{0,15}$' or (c ->> 'diem') !~ '^[1-9][0-9]{0,2}$')
               and (select count(distinct c ->> 'id') from jsonb_array_elements(r.r) c) = jsonb_array_length(r.r) then 'OK' else 'STOP' end from rub r
  union all
  select 'counts', 'bài có rubric xuất bản / dòng chấm', (select count(*) from rub)::text || ' / ' || coalesce((select count(*) from public.learning_grades)::text, '-'), 'INFO'
)
select section, item, detail, status from checks
union all
select 'GATE', case when exists (select 1 from checks where status = 'STOP') then 'STOP - DO NOT USE' else 'PASS' end, '', ''
order by 1, 2;
