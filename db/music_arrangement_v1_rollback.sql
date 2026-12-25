-- Gỡ music_arrangement_v1. TỰ CHẶN khi đã có bản phối (dữ liệu người làm ra không bị xoá bằng rollback).
-- KHÔNG begin/commit.
set local lock_timeout = '3s';
do $c$ begin
  if to_regclass('public.music_arrangements') is not null and exists (select 1 from public.music_arrangements) then
    raise exception 'đã có bản phối — không gỡ; chỉ tắt ở Music Composer';
  end if;
end $c$;
drop function if exists public.music_arr_create(uuid, text, text, text, text, uuid, text, text, jsonb);
drop function if exists public.music_arr_save(uuid, uuid, text, text, text, uuid, uuid, text, text, jsonb);
drop function if exists public.music_arr_list(uuid);
drop function if exists public.music_arr_get(uuid);
drop function if exists public.music_arr_update(uuid, text, boolean);
drop function if exists public.music_arr_counts();
drop function if exists public.music_arr_insert(uuid, uuid, uuid, text, text, text, text, jsonb, text);
drop function if exists public.music_arr_lock(uuid);
drop function if exists public.music_arr_source(uuid, uuid);
drop function if exists public.music_arr_root(uuid);
drop table if exists public.music_arrangement_versions;
drop table if exists public.music_arrangements;
notify pgrst, 'reload schema';
