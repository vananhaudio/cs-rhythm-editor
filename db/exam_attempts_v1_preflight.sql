/*
PREFLIGHT EXAM ATTEMPTS V1 — READ-ONLY (một câu SELECT). Chạy TRƯỚC db/exam_attempts_v1_setup.sql.
GATE PASS = đủ hàm/bảng phụ thuộc (migration thuần bổ sung, không thay hàm nào). Mục 'counts' = thống kê gộp, không dữ liệu cá nhân.
*/
with checks as (
  select 'needed'::text as section, x.name as item,
         case when exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = x.name) then 'present' else 'absent' end as detail,
         case when exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = x.name) then 'OK' else 'STOP' end as status
  from (values ('is_teacher'), ('cl_session_checkpoints'), ('lsp_sync'), ('class_public_identity')) x(name)
  union all
  select 'needed', x.sig, coalesce(to_regprocedure(x.sig)::text, 'absent'), case when to_regprocedure(x.sig) is null then 'STOP' else 'OK' end
  from (values ('tva_private.can_read_class_curriculum(uuid)'), ('tva_private.lesson_session_released(uuid)')) x(sig)
  union all
  select 'needed', 'table ' || x.t, coalesce(to_regclass('public.' || x.t)::text, 'absent'), case when to_regclass('public.' || x.t) is null then 'STOP' else 'OK' end
  from (values ('class_checkpoint_keys'), ('learning_checkpoint_passes'), ('learning_session_progress'), ('class_sessions'), ('class_lesson_content'), ('class_schedule')) x(t)
  union all
  select 'counts', 'đã có bảng lượt làm', coalesce(to_regclass('public.learning_exam_attempts')::text, '-'), 'INFO'
)
select section, item, detail, status from checks
union all
select 'GATE', case when exists (select 1 from checks where status = 'STOP') then 'STOP - DO NOT MIGRATE' else 'PASS' end, '', ''
order by 1, 2;
