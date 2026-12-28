-- CHỈ ĐỌC. Sao lưu trước migration: prod-db.py query db/music_library_v1_backup.sql > <tệp ngoài repo>
-- Mỗi dòng kết quả: một JSON {t: bảng, r: dòng}. Tệp chứa dữ liệu thật — không đưa vào git.
select json_build_object('t', 'musicxml_library', 'r', to_jsonb(x))::text from public.musicxml_library x
union all select json_build_object('t', 'chord_sheets', 'r', to_jsonb(x))::text from public.chord_sheets x
union all select json_build_object('t', 'chord_sheet_versions', 'r', to_jsonb(x))::text from public.chord_sheet_versions x
union all select json_build_object('t', '_count', 'r', json_build_object('musicxml_library', (select count(*) from public.musicxml_library),
  'chord_sheets', (select count(*) from public.chord_sheets), 'chord_sheet_versions', (select count(*) from public.chord_sheet_versions)))::text;
