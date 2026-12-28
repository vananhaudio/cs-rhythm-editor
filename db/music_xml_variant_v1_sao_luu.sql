-- CHỈ ĐỌC. Xuất các bảng thư viện thành một giá trị JSON để giữ trước migration:
--   prod-db.py query db/music_xml_variant_v1_sao_luu.sql > <thư mục sao lưu NGOÀI Git>/thu-vien.txt
select jsonb_build_object(
  'musicxml_library', (select jsonb_agg(t order by t.id) from public.musicxml_library t),
  'music_works', (select jsonb_agg(t order by t.id) from public.music_works t),
  'music_work_items', (select jsonb_agg(to_jsonb(t)) from public.music_work_items t),
  'music_xml_versions', (select jsonb_agg(t order by t.id) from public.music_xml_versions t),
  'music_xml_current', (select jsonb_agg(t order by t.musicxml_id) from public.music_xml_current t),
  'music_product_access', (select jsonb_agg(to_jsonb(t)) from public.music_product_access t),
  'music_arrangements', (select jsonb_agg(t order by t.id) from public.music_arrangements t),
  'music_arrangement_versions', (select jsonb_agg(t order by t.id) from public.music_arrangement_versions t)
)::text as sao_luu;
