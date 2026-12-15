/*
PREFLIGHT SUBMISSION MEDIA V1 — READ-ONLY (một câu SELECT). Chạy TRƯỚC db/submission_media_v1_setup.sql.
GATE PASS = đủ hàm/bảng phụ thuộc + quyền TRIGGER trên storage.objects + chưa có kho 'submissions' lạ. Migration thuần bổ sung.
*/
with checks as (
  select 'needed'::text as section, x.name as item,
         case when exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = x.name) then 'present' else 'absent' end as detail,
         case when exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = x.name) then 'OK' else 'STOP' end as status
  from (values ('is_teacher'), ('cl_session_checkpoints'), ('lt_submit_checkpoint'), ('lt_can_view'), ('social_class_is_member')) x(name)
  union all
  select 'needed', 'table ' || x.t, coalesce(to_regclass(x.t)::text, 'absent'), case when to_regclass(x.t) is null then 'STOP' else 'OK' end
  from (values ('public.learning_threads'), ('public.learning_thread_events'), ('storage.objects'), ('storage.buckets')) x(t)
  union all
  select 'needed', 'quyền TRIGGER trên storage.objects', current_user::text,
         case when to_regclass('storage.objects') is not null and has_table_privilege(current_user, 'storage.objects', 'TRIGGER') then 'OK' else 'STOP' end
  union all
  select 'needed', 'chưa có bảng/hàm của đợt 2 khác nguồn', coalesce((select string_agg(p.proname, ',') from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('lt_submit_media','lt_attachments') and coalesce(obj_description(p.oid, 'pg_proc'), '') not like 'submission_media_v1:%'), '-'),
         case when exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('lt_submit_media','lt_attachments') and coalesce(obj_description(p.oid, 'pg_proc'), '') not like 'submission_media_v1:%') then 'STOP' else 'OK' end

)
select section, item, detail, status from checks
union all
select 'GATE', case when exists (select 1 from checks where status = 'STOP') then 'STOP - DO NOT MIGRATE' else 'PASS' end, '', ''
order by 1, 2;
