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
  union all select 'check', '14 hàm hợp âm đúng bản đã đối chiếu', not exists (select 1 from (values
      ('public.chord_sheet_search(text,integer)','abb79dc45b8d1aa538f0785aa1352e46'),
      ('public.chord_sheet_get(uuid)','31c888bf77e601af0068a5bb04543c2d'),
      ('public.chord_sheet_contribute(text,text,text,jsonb,integer,jsonb,uuid,uuid,uuid,jsonb)','82eace4c719a1bf2112e52c8236c23bc'),
      ('public.chord_sheet_approve(uuid,uuid)','e8536f6c290aaef11348651a4fcc0794'),
      ('public.chord_sheet_reject(uuid,text)','24ce4fe657ccba1514a1226fff69ea31'),
      ('public.chord_sheet_archive(uuid)','a07b32b334a48c569a74b840c3c61d10'),
      ('public.chord_sheet_update_info(uuid,text,text)','d91360477d59603060e7a908e2464237'),
      ('public.chordlib_can_anchors(uuid)','ba8f35b794b0417a9039663243bc25d2'),
      ('public.chord_extraction_begin(uuid,integer,text,text,boolean)','7149e439ac64a21060f78fc8ab083b54'),
      ('public.chord_extraction_list(uuid)','b98c5a3dce9a417de0970f4b818f3857'),
      ('public.chord_extraction_get(uuid)','94a1ef193d9da7ce38bb79fa9e3f00de'),
      ('public.chord_share_ok(uuid)','5413b39855eddf19829fe5c14c6679b8'),
      ('public.social_share_chord_sheet(uuid)','71234dc8283ab588ffce20d457154d26'),
      ('public.chord_video_export_eval(uuid,uuid,text)','437c5e0dc663fde32775224a0e7b1a17')) t(sig, m) where (select md5(p.prosrc) from pg_proc p where p.oid = to_regprocedure(t.sig)) is distinct from t.m), null
  union all select 'count', 'musicxml_library', true, count(*)::text from public.musicxml_library
  union all select 'count', 'musicxml dấu vân tay (id:băm)', true, md5(string_agg(id::text || content_hash, ',' order by id)) from public.musicxml_library
  union all select 'count', 'chord_sheets', true, count(*)::text from public.chord_sheets
  union all select 'count', 'chord_sheet_versions', true, count(*)::text from public.chord_sheet_versions
  union all select 'count', 'chord dấu vân tay', true, md5(string_agg(id::text || text_hash, ',' order by id)) from public.chord_sheet_versions
  union all select 'count', 'policy musicxml_library', true, count(*)::text from pg_policies where tablename = 'musicxml_library'
) x order by kind, item;
