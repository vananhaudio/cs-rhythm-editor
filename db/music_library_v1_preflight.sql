-- CHỈ ĐỌC. Chạy trước migration: prod-db.py query db/music_library_v1_preflight.sql
-- Mọi dòng 'check' phải ok = t. Dòng 'count' là mốc để đối chiếu sau chuyển đổi.
select * from (
  select 'check' as kind, 'đủ bảng nền' as item, (to_regclass('public.musicxml_library') is not null and to_regclass('public.chord_sheets') is not null
     and to_regclass('public.nhipphach_scores') is not null and to_regclass('public.tool_capabilities') is not null
     and to_regclass('public.teamlab_band_members') is not null) as ok, null::text as value
  union all select 'check', 'đủ hàm nền', (to_regprocedure('public.chord_fold_vi(text)') is not null and to_regprocedure('public.chordlib_can(text)') is not null
     and to_regprocedure('public.nhipphach_can(text)') is not null and to_regprocedure('public.musicxml_library_can_write()') is not null
     and to_regprocedure('public.teamlab_is_any_music_editor()') is not null and to_regprocedure('public.teamlab_is_band_editor(uuid)') is not null), null
  union all select 'check', 'không trùng tên object lạ', not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace
     and p.proname like 'music\_%' and coalesce(obj_description(p.oid, 'pg_proc'), '') <> 'music_library_v1'), null
  union all select 'check', 'mã băm kho = sha256 nội dung', not exists (select 1 from public.musicxml_library
     where content_hash <> encode(sha256(convert_to(musicxml_text, 'UTF8')), 'hex')), null
  union all select 'count', 'musicxml_library', true, count(*)::text from public.musicxml_library
  union all select 'count', 'musicxml dấu vân tay (id:băm)', true, md5(string_agg(id::text || content_hash, ',' order by id)) from public.musicxml_library
  union all select 'count', 'chord_sheets', true, count(*)::text from public.chord_sheets
  union all select 'count', 'chord_sheet_versions', true, count(*)::text from public.chord_sheet_versions
  union all select 'count', 'chord dấu vân tay', true, md5(string_agg(id::text || text_hash, ',' order by id)) from public.chord_sheet_versions
  union all select 'count', 'policy musicxml_library', true, count(*)::text from pg_policies where tablename = 'musicxml_library'
) x order by kind, item;
