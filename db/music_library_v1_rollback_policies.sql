-- Bước 1 của rollback: gỡ 3 policy (transaction riêng). Cùng điều kiện CHẶN như bước 2. Idempotent.
set local lock_timeout = '3s';
do $$
declare n bigint := 0;
begin
  if to_regclass('public.music_works') is null then return; end if;  -- chưa cài
  if exists (select 1 from public.music_product_access) then
    raise exception 'music_library_v1 rollback CHẶN: còn sản phẩm đang giới hạn quyền (gỡ rollback sẽ làm lộ). Đặt lại system hoặc lưu kho trước';
  end if;
  execute 'select (select count(*) from public.music_works) + (select count(*) from public.music_xml_versions where version_number > 1)' into n;
  if n > 0 and coalesce(current_setting('music.rollback_force', true), '') <> 'yes' then
    raise exception 'music_library_v1 rollback CHẶN: có % dòng dữ liệu người tạo — xuất trước rồi đặt music.rollback_force', n;
  end if;
  perform 1;
  drop policy if exists music_access_chord_files on storage.objects;
  drop policy if exists music_access_read on public.musicxml_library;
  drop policy if exists music_access_update on public.musicxml_library;
end $$;

