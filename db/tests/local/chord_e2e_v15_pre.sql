-- Nền tối thiểu cho V1.5 ở bước e2e (cluster TẠM): trích từ db/tests/chord_band_owner/00_pre.sql.
\set ON_ERROR_STOP on
create table public.teamlab_band_roles (band_id uuid, user_id uuid, role text);
create function public.teamlab_is_any_music_editor() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.teamlab_band_roles r join public.app_users u on u.id = r.user_id
                  where r.user_id = auth.uid() and r.role in ('music_editor', 'leader') and u.status = 'active') $$;
revoke all on function public.teamlab_is_any_music_editor() from public, anon;
grant execute on function public.teamlab_is_any_music_editor() to authenticated;
grant select on public.teamlab_band_roles to authenticated;


-- class_public_identity: bản production (account_avatar_v1) — authenticated KHÔNG gọi trực tiếp được.
alter table public.app_users add column if not exists avatar_url text;
create or replace function public.class_public_identity(p_user_id uuid)
returns table(name text, avatar_url text, role text, ht_member boolean)
language sql stable security definer set search_path to '' as $f$
  select coalesce(
           nullif(split_part(trim(s.display_name), '@', 1), ''),
           nullif(split_part(trim(s.full_name), '@', 1), ''),
           nullif(split_part(trim(au.name), '@', 1), ''),
           'Thành viên Class'),
         coalesce(s.avatar_url, au.avatar_url),
         case when au.role in ('teacher', 'admin') then 'teacher' else 'student' end,
         coalesce(s.ht_member, false)
  from (select p_user_id as uid) x
  left join lateral (
    select es.display_name, es.full_name, es.avatar_url, es.ht_member
    from public.edu_students es where es.user_id = x.uid
    order by es.enrolled_at desc nulls last limit 1
  ) s on true
  left join public.app_users au on au.id = x.uid;
$f$;
