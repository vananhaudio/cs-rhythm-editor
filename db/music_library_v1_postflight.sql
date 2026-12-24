-- CHỈ ĐỌC. Chạy sau migration; mọi dòng phải ok = t. So số liệu với preflight.
select * from (
  select 'mọi bản nhạc có đúng phiên bản hiện hành khớp nội dung' as item, not exists (
    select 1 from public.musicxml_library l
      left join public.music_xml_current c on c.musicxml_id = l.id
      left join public.music_xml_versions v on v.id = c.version_id
     where v.id is null or v.musicxml_text <> l.musicxml_text or v.content_hash <> l.content_hash or v.size_bytes <> l.size_bytes) as ok
  union all select 'mã băm mọi phiên bản đúng', not exists (select 1 from public.music_xml_versions
     where content_hash <> encode(sha256(convert_to(musicxml_text, 'UTF8')), 'hex'))
  union all select 'bảng music_* bật RLS, 0 policy', (select count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'
       and relname like 'music\_%' and relrowsecurity) = 8 and not exists (select 1 from pg_policies where tablename like 'music\_%')
  union all select 'anon không gọi được hàm music_*', not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace
       and (p.proname like 'music\_%' or p.proname = 'my_music_caps') and has_function_privilege('anon', p.oid, 'execute'))
  union all select 'khoá nội dung + phiên bản tự động đã gắn', (select count(*) from pg_trigger where tgrelid = 'public.musicxml_library'::regclass
       and tgname in ('music_xml_lock', 'music_xml_first_version')) = 2
  union all select '2 policy giới hạn là RESTRICTIVE', (select count(*) from pg_policies where tablename = 'musicxml_library'
       and policyname like 'music\_access%' and permissive = 'RESTRICTIVE') = 2
  union all select 'chưa sản phẩm nào bị giới hạn', not exists (select 1 from public.music_product_access)
  union all select '14 hàm hợp âm có lớp chặn đúng bản', (select count(*) from public.music_function_patches m
       join pg_proc p on p.oid = to_regprocedure(m.signature) where md5(p.prosrc) = m.patched_md5) = 14
  union all select 'không còn hàm hợp âm đọc bảng mà thiếu lớp chặn', not exists (select 1 from public.music_unguarded_chord_functions())
) x order by item;
