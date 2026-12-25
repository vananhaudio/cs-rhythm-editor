-- MBO 02: kiểm TRƯỚC migration (chỉ đọc). Cột `dat` phải toàn true ở phần "yeu_cau" và "chua_co".
select 'yeu_cau' as nhom, x.ten, x.ok as dat from (values
  ('bang music_works', to_regclass('public.music_works') is not null),
  ('bang music_work_items', to_regclass('public.music_work_items') is not null),
  ('bang music_xml_versions', to_regclass('public.music_xml_versions') is not null),
  ('bang musicxml_library', to_regclass('public.musicxml_library') is not null),
  ('ham music_require', to_regprocedure('public.music_require(text)') is not null),
  ('ham music_require_visible', to_regprocedure('public.music_require_visible(text,uuid)') is not null),
  ('ham music_xml_can_see', to_regprocedure('public.music_xml_can_see(uuid)') is not null),
  ('ham music_append_only', to_regprocedure('public.music_append_only()') is not null)) x(ten, ok)
union all
select 'chua_co', 'bang/ham music_arr*', not exists (select 1 from pg_class where relname like 'music\_arrangement%')
   and not exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname like 'music\_arr\_%');
-- Mốc để so sau migration: các đối tượng MBO 01 không được đổi.
select (select md5(string_agg(pg_get_functiondef(p.oid), '' order by p.oid::regprocedure::text)) from pg_proc p
         where p.pronamespace = 'public'::regnamespace and p.proname like 'music\_%' and p.proname not like 'music\_arr\_%') as moc_ham,
       (select count(*) from pg_policies where schemaname in ('public','storage')) as moc_policy,
       (select count(*) from public.music_works) as tac_pham, (select count(*) from public.music_work_items) as lien_ket,
       (select count(*) from public.music_xml_versions) as phien_ban_xml;
-- Sức máy lúc này.
select current_setting('server_version') as pg, current_setting('shared_buffers') as shared_buffers,
       pg_size_pretty(pg_database_size(current_database())) as kich_thuoc_db,
       (select count(*) from pg_stat_activity where state <> 'idle' and xact_start < now() - interval '30 seconds') as giao_dich_lau;
