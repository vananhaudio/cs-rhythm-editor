/*
PREFLIGHT SUBMISSION RUBRIC V1 — READ-ONLY. Chạy TRƯỚC db/submission_rubric_v1_setup.sql. GATE PASS = đủ hàm/bảng phụ thuộc. Thuần bổ sung.
*/
with checks as (
  select 'needed'::text as section, x.name as item,
         case when exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = x.name) then 'present' else 'absent' end as detail,
         case when exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = x.name) then 'OK' else 'STOP' end as status
  from (values ('is_teacher'), ('lt_respond'), ('lt_can_view'), ('social_class_is_member')) x(name)
  union all
  select 'needed', 'table ' || x.t, coalesce(to_regclass('public.' || x.t)::text, 'absent'), case when to_regclass('public.' || x.t) is null then 'STOP' else 'OK' end
  from (values ('learning_threads'), ('learning_thread_events'), ('class_lesson_content'), ('class_sessions')) x(t)
  union all
  select 'needed', 'lt_respond đúng chữ ký 9 tham số', coalesce(to_regprocedure('public.lt_respond(uuid,text,text,text,bigint[],jsonb,text,text,text)')::text, 'absent'),
         case when to_regprocedure('public.lt_respond(uuid,text,text,text,bigint[],jsonb,text,text,text)') is null then 'STOP' else 'OK' end
  union all
  select 'counts', 'đã có bảng điểm', coalesce(to_regclass('public.learning_grades')::text, '-'), 'INFO'
)
select section, item, detail, status from checks
union all
select 'GATE', case when exists (select 1 from checks where status = 'STOP') then 'STOP - DO NOT MIGRATE' else 'PASS' end, '', ''
order by 1, 2;
