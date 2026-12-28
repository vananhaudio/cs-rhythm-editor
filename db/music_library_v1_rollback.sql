-- Rollback music_library_v1. Kho MusicXML giữ NGUYÊN nội dung đang hiện hành; kho hợp âm không bị đụng.
-- CHẶN khi đã có dữ liệu do người tạo (tác phẩm, phiên bản ≥ 2, giới hạn quyền): xuất dữ liệu trước, rồi chạy
-- với  set music.rollback_force = 'yes';  trong cùng phiên. KHÔNG tự begin/commit.
-- LƯU Ý: gỡ giới hạn quyền = sản phẩm private/band trở lại xem được như thường → ép buộc phải xử lý trước.
-- TRƯỚC tệp này chạy db/music_library_v1_rollback_policies.sql (transaction riêng).
set local lock_timeout = '5s';
do $$ begin
  if exists (select 1 from pg_policies where policyname like 'music\_access%') then
    raise exception 'music_library_v1 rollback: chạy rollback_policies trước';
  end if;
end $$;

do $$
declare n bigint := 0;
begin
  if to_regclass('public.music_works') is null then return; end if;
  if exists (select 1 from public.music_product_access) then
    raise exception 'music_library_v1 rollback CHẶN: còn sản phẩm đang giới hạn quyền (gỡ rollback sẽ làm lộ). Đặt lại system hoặc lưu kho trước';
  end if;
  execute 'select (select count(*) from public.music_works) + (select count(*) from public.music_xml_versions where version_number > 1)' into n;
  if n > 0 and coalesce(current_setting('music.rollback_force', true), '') <> 'yes' then
    raise exception 'music_library_v1 rollback CHẶN: có % dòng dữ liệu người tạo — xuất trước rồi đặt music.rollback_force', n;
  end if;
end $$;

-- Trả nguyên văn các hàm hợp âm. Hàm đã bị sửa tiếp sau khi vá → CHẶN (không ghi đè việc của người khác).
do $$
declare r record; v_md5 text;
begin
  if to_regclass('public.music_function_patches') is null then return; end if;
  for r in select * from public.music_function_patches loop
    select md5(p.prosrc) into v_md5 from pg_proc p where p.oid = to_regprocedure(r.signature);
    if v_md5 is null or v_md5 = r.original_md5 then continue; end if;
    if v_md5 <> r.patched_md5 then
      raise exception 'music_library_v1 rollback CHẶN: % đã đổi sau khi vá', r.signature;
    end if;
    execute r.original_def;
  end loop;
end $$;

lock table public.musicxml_library in access exclusive mode;
drop trigger if exists music_xml_first_version on public.musicxml_library;
drop trigger if exists music_xml_lock on public.musicxml_library;

drop table if exists public.music_match_decisions, public.music_events, public.music_product_access,
  public.music_xml_current, public.music_xml_versions, public.music_work_items, public.music_works,
  public.music_function_patches;

do $$
declare f record;
begin
  for f in select p.oid::regprocedure::text as sig from pg_proc p
            where p.pronamespace = 'public'::regnamespace and obj_description(p.oid, 'pg_proc') = 'music_library_v1' loop
    execute format('drop function %s', f.sig);
  end loop;
end $$;

delete from public.tool_capabilities where tool_id = 'music_library';
delete from public.edu_tools where id = 'music_library';
notify pgrst, 'reload schema';
