/*
POSTFLIGHT EXAM ATTEMPTS V1 — READ-ONLY (một câu SELECT). Chạy SAU db/exam_attempts_v1_setup.sql.
GATE PASS = đủ object · bảng bật RLS, không policy, không grant cho anon/authenticated · 4 RPC chỉ authenticated
· mọi câu kiểm tra (accepts 'exam') đã xuất bản đều có đáp án hợp lệ (đúng mode, đáp án ⊂ lựa chọn) và điểm hợp lệ. Không in đáp án.
*/
with exam as (
  select s.id as session_id, x.b ->> 'id' as cp, x.b -> 'quiz' ->> 'mode' as mode, x.b -> 'exam' ->> 'points' as points,
         array(select o ->> 'id' from jsonb_array_elements(case when jsonb_typeof(x.b -> 'quiz' -> 'options') = 'array' then x.b -> 'quiz' -> 'options' else '[]'::jsonb end) o) as opts
  from public.class_sessions s join public.class_lesson_content c on c.session_id = s.id and c.status = 'published'
  cross join lateral jsonb_array_elements(c.blocks) x(b)
  where jsonb_typeof(x.b) = 'object' and x.b ->> 'kind' = 'checkpoint' and jsonb_typeof(x.b -> 'accepts') = 'array' and x.b -> 'accepts' ? 'exam'
), fn(sig) as (
  values ('public.lt_answer_exam(uuid,integer,text,text[])'), ('public.lt_exam_state(uuid,integer)'),
         ('public.lt_exam_results(uuid,integer)'), ('public.lt_exam_reopen(uuid,uuid,integer,text)')
), checks as (
  select 'object'::text as section, f.sig as item, case when to_regprocedure(f.sig) is not null then 'present' else 'absent' end as detail,
         case when to_regprocedure(f.sig) is not null then 'OK' else 'STOP' end as status from fn f
  union all
  select 'object', 'table learning_exam_attempts', coalesce(to_regclass('public.learning_exam_attempts')::text, 'absent'),
         case when to_regclass('public.learning_exam_attempts') is not null
               and (select relrowsecurity from pg_class where oid = to_regclass('public.learning_exam_attempts'))
               and not exists (select 1 from pg_policies where tablename = 'learning_exam_attempts') then 'OK' else 'STOP' end
  union all
  select 'object', 'cột class_checkpoint_keys.reference', case when exists (select 1 from information_schema.columns where table_name = 'class_checkpoint_keys' and column_name = 'reference') then 'present' else 'absent' end,
         case when exists (select 1 from information_schema.columns where table_name = 'class_checkpoint_keys' and column_name = 'reference') then 'OK' else 'STOP' end
  union all
  select 'grant', 'bảng lượt làm cấp cho anon/authenticated',
         (select count(*) from information_schema.role_table_grants where table_name = 'learning_exam_attempts' and grantee in ('anon', 'authenticated', 'PUBLIC'))::text,
         case when exists (select 1 from information_schema.role_table_grants where table_name = 'learning_exam_attempts' and grantee in ('anon', 'authenticated', 'PUBLIC')) then 'STOP' else 'OK' end
  union all
  select 'grant', f.sig || ': anon ✗ · authenticated ✓',
         coalesce(has_function_privilege('anon', to_regprocedure(f.sig), 'execute')::text || ' / ' || has_function_privilege('authenticated', to_regprocedure(f.sig), 'execute')::text, 'absent'),
         case when to_regprocedure(f.sig) is not null and not has_function_privilege('anon', to_regprocedure(f.sig), 'execute')
               and has_function_privilege('authenticated', to_regprocedure(f.sig), 'execute') then 'OK' else 'STOP' end from fn f
  union all
  select 'exam_key', e.cp || ' @ ' || e.session_id, coalesce(k.mode || ' · ' || cardinality(k.correct)::text || ' đáp án đúng · ' || e.points || ' điểm', 'THIẾU đáp án'),
         case when k.session_id is not null and k.mode = e.mode and k.correct <@ e.opts and cardinality(e.opts) >= 2 and e.points ~ '^[0-9]{1,3}(\.[0-9]{1,2})?$' then 'OK' else 'STOP' end
  from exam e left join public.class_checkpoint_keys k on k.session_id = e.session_id and k.checkpoint_id = e.cp
  union all
  select 'counts', 'câu kiểm tra xuất bản / lượt làm còn hiệu lực', (select count(*) from exam)::text || ' / '
         || coalesce((select count(*) from public.learning_exam_attempts where voided_at is null)::text, '-'), 'INFO'
)
select section, item, detail, status from checks
union all
select 'GATE', case when exists (select 1 from checks where status = 'STOP') then 'STOP - DO NOT USE' else 'PASS' end, '', ''
order by 1, 2;
