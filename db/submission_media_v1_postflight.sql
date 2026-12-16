/*
POSTFLIGHT SUBMISSION MEDIA V1 — READ-ONLY (một câu SELECT). Chạy SAU db/submission_media_v1_setup.sql.
GATE PASS = đủ object · 3 bảng bật RLS, không policy, không grant · kho RIÊNG TƯ đúng giới hạn · 3 policy kho + trigger · RPC chỉ authenticated.
Không in đường dẫn/tên tệp của học sinh.
*/
with fn(sig, auth_ok) as (
  values ('public.lt_submit_media(uuid,integer,text,text,jsonb,uuid,text)', true), ('public.lt_attachments(uuid)', true),
         ('public.submissions_prepare_account_deletion()', true), ('public.submissions_cancel_account_deletion()', true),
         ('public.sub_file_can_write(text,text)', true), ('public.sub_file_can_read(text)', true),
         ('public.sub_file_rule(uuid,text,text)', false), ('public.sub_ext_kind(text)', false)
), tb(t) as (values ('learning_attachments'), ('learning_media_submissions'), ('learning_media_release')), checks as (
  select 'object'::text as section, f.sig as item, case when to_regprocedure(f.sig) is not null then 'present' else 'absent' end as detail,
         case when to_regprocedure(f.sig) is not null then 'OK' else 'STOP' end as status from fn f
  union all
  select 'object', 'table ' || b.t, coalesce(to_regclass('public.' || b.t)::text, 'absent'),
         case when to_regclass('public.' || b.t) is not null and (select relrowsecurity from pg_class where oid = to_regclass('public.' || b.t))
               and not exists (select 1 from pg_policies where schemaname = 'public' and tablename = b.t) then 'OK' else 'STOP' end from tb b
  union all
  select 'grant', 'bảng ' || b.t || ' cấp cho anon/authenticated', (select count(*) from information_schema.role_table_grants where table_name = b.t and grantee in ('anon','authenticated','PUBLIC'))::text,
         case when exists (select 1 from information_schema.role_table_grants where table_name = b.t and table_schema = 'public' and grantee in ('anon','authenticated','PUBLIC')) then 'STOP' else 'OK' end from tb b
  union all
  select 'grant', f.sig || ': anon ✗ · authenticated ' || case when f.auth_ok then '✓' else '✗' end,
         coalesce(has_function_privilege('anon', to_regprocedure(f.sig), 'execute')::text || ' / ' || has_function_privilege('authenticated', to_regprocedure(f.sig), 'execute')::text, 'absent'),
         case when to_regprocedure(f.sig) is not null and not has_function_privilege('anon', to_regprocedure(f.sig), 'execute')
               and has_function_privilege('authenticated', to_regprocedure(f.sig), 'execute') = f.auth_ok then 'OK' else 'STOP' end from fn f
  union all
  select 'bucket', 'submissions riêng tư · 20 MB · chỉ ảnh/âm thanh',
         coalesce((select public::text || ' / ' || file_size_limit::text || ' / ' || cardinality(allowed_mime_types)::text from storage.buckets where id = 'submissions'), 'absent'),
         case when exists (select 1 from storage.buckets where id = 'submissions' and public = false and file_size_limit = 20971520
                            and allowed_mime_types <@ array['image/jpeg','image/png','image/webp','audio/mp4','audio/x-m4a','audio/m4a','audio/mpeg','audio/mp3','audio/aac','audio/x-aac','audio/wav','audio/x-wav','audio/wave','audio/webm','audio/ogg']) then 'OK' else 'STOP' end
  union all
  select 'storage', 'policy ' || p, case when exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = p) then 'present' else 'absent' end,
         case when exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = p) then 'OK' else 'STOP' end
  from (values ('submissions read'), ('submissions insert'), ('submissions delete')) v(p)
  union all
  select 'storage', 'trigger sub_file_guard_trg', case when exists (select 1 from pg_trigger where tgname = 'sub_file_guard_trg' and not tgisinternal) then 'present' else 'absent' end,
         case when exists (select 1 from pg_trigger where tgname = 'sub_file_guard_trg' and not tgisinternal) then 'OK' else 'STOP' end
  union all
  select 'storage', 'không policy rộng nào cho bucket submissions ngoài 3 policy',
         (select count(*) from pg_policies where schemaname = 'storage' and tablename = 'objects' and (qual like '%submissions%' or with_check like '%submissions%') and policyname not like 'submissions %')::text,
         case when exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and (qual like '%submissions%' or with_check like '%submissions%') and policyname not like 'submissions %') then 'STOP' else 'OK' end
  union all
  select 'counts', 'tệp đính kèm / lượt nộp có tệp / tệp trong kho', coalesce((select count(*) from public.learning_attachments)::text, '-') || ' / '
         || coalesce((select count(*) from public.learning_media_submissions)::text, '-') || ' / ' || (select count(*) from storage.objects where bucket_id = 'submissions')::text, 'INFO'
)
select section, item, detail, status from checks
union all
select 'GATE', case when exists (select 1 from checks where status = 'STOP') then 'STOP - DO NOT USE' else 'PASS' end, '', ''
order by 1, 2;
