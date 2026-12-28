-- CHỈ ĐỌC. Dấu vân tay dữ liệu hiện có: chạy TRƯỚC và SAU migration, hai kết quả phải giống nhau (trừ khi có người đang soạn).
select 'musicxml_library' as bang, count(*), md5(coalesce(string_agg(id::text||content_hash||title, '' order by id), '')) from public.musicxml_library
union all select 'music_xml_versions', count(*), md5(coalesce(string_agg(id::text||content_hash, '' order by id), '')) from public.music_xml_versions
union all select 'music_xml_current', count(*), md5(coalesce(string_agg(musicxml_id::text||version_id::text, '' order by musicxml_id), '')) from public.music_xml_current
union all select 'music_works', count(*), md5(coalesce(string_agg(id::text||title||status, '' order by id), '')) from public.music_works
union all select 'music_work_items', count(*), md5(coalesce(string_agg(work_id::text||coalesce(musicxml_id::text,'')||coalesce(chord_sheet_id::text,''), '' order by work_id::text||coalesce(musicxml_id::text,'')||coalesce(chord_sheet_id::text,'')), '')) from public.music_work_items
union all select 'music_arrangements', count(*), md5(coalesce(string_agg(id::text||name||coalesce(archived_at::text,''), '' order by id), '')) from public.music_arrangements
union all select 'music_arrangement_versions', count(*), md5(coalesce(string_agg(id::text||project_hash, '' order by id), '')) from public.music_arrangement_versions
order by 1;
