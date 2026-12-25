-- Gỡ music_arrangement_release_v1. TeamLab khi đó chỉ còn ẩn "Bản có nhạc đệm" với người không quản trị;
-- Track đã nạp là bản sao nên không mất. KHÔNG begin/commit.
set local lock_timeout = '3s';
drop function if exists public.music_release_catalog(uuid, text);
drop function if exists public.music_release_get(uuid, uuid);
drop function if exists public.music_release_set(uuid, uuid);
drop function if exists public.music_release_state(uuid);
drop function if exists public.music_release_current_rows();
drop function if exists public.music_release_can_use(uuid);
drop table if exists public.music_arrangement_releases;
notify pgrst, 'reload schema';
