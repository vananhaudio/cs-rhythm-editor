-- CHỈ ĐỌC. Chạy: prod-db.py query db/music_xml_variant_v1_preflight.sql  (trước migration)
select jsonb_build_object(
  'yeu_cau', (select jsonb_object_agg(n, to_regprocedure(n) is not null) from unnest(array[
     'public.music_require(text)','public.music_require_visible(text,uuid)','public.music_link(uuid,text,uuid)',
     'public.music_xml_can_see(uuid)','public.music_visible_products()','public.music_xml_version_get(uuid)','public.music_work_get(uuid)']) n),
  'mbo02', (select count(*) from pg_proc where proname like 'music\_arr\_%'),
  'bang_moi_da_co', to_regclass('public.music_xml_variants') is not null,
  'ham_moi_da_co', (select count(*) from pg_proc where proname like 'music\_xml\_variant\_%'),
  'cot_thu_vien', (select jsonb_agg(column_name order by ordinal_position) from information_schema.columns where table_schema='public' and table_name='musicxml_library'),
  'trigger_thu_vien', (select jsonb_agg(tgname order by tgname) from pg_trigger where tgrelid='public.musicxml_library'::regclass and not tgisinternal)
) as kiem_truoc;
