-- Gỡ music_xml_variant_v1: bỏ 2 hàm. Bảng nguồn gốc và các bản nhạc đã tạo được GIỮ (không mất dữ liệu);
-- bảng chỉ bị xoá khi còn rỗng. KHÔNG begin/commit.
set local lock_timeout = '3s';
drop function if exists public.music_xml_variant_create(uuid, text, text, jsonb);
drop function if exists public.music_xml_variant_list(uuid);
do $$ begin
  if to_regclass('public.music_xml_variants') is not null and not exists (select 1 from public.music_xml_variants) then
    drop table public.music_xml_variants;
  end if;
end $$;
notify pgrst, 'reload schema';
