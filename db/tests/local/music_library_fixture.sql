-- Fixture cho cluster PostgreSQL TẠM (scripts/test-music-library-db.sh). KHÔNG chạy trên production.
-- Nạp SAU social_fixture → community_setup → chord_library_fixture → nhipphach_capabilities_setup.
-- Dựng phần TeamLab tối thiểu + bỏ kho MusicXML thế thân để script nạp ĐÚNG migration thật của TeamLab.

-- Như Supabase: hàm/bảng mới trong public mặc định cấp cho anon/authenticated → migration phải tự thu.
alter default privileges in schema public grant execute on functions to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated;

drop table public.musicxml_library;

create table public.teamlab_bands (id uuid primary key, name text not null);
create table public.teamlab_band_members (band_id uuid references public.teamlab_bands(id) on delete cascade, user_id uuid, project_id uuid);
create table public.teamlab_band_roles (band_id uuid references public.teamlab_bands(id) on delete cascade, user_id uuid, role text);
create table public.teamlab_project_members (project_id uuid, user_id uuid, role text);
alter table public.teamlab_bands enable row level security;
alter table public.teamlab_band_members enable row level security;
alter table public.teamlab_band_roles enable row level security;
alter table public.teamlab_project_members enable row level security;
-- Bản sao thân hàm production (đối chiếu 24/12/2026).
create function public.teamlab_is_band_editor(p_band_id uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select p_band_id is not null and exists (select 1 from public.teamlab_band_roles r join public.app_users u on u.id = r.user_id
    where r.band_id = p_band_id and r.user_id = auth.uid() and r.role in ('music_editor', 'leader') and u.status = 'active');
$$;
grant execute on function public.teamlab_is_band_editor(uuid) to authenticated;

-- Người thử: X admin (chord fixture) · T thầy/giáo viên · A, B, C, N học sinh · E biên tập Band 1 ·
-- M thành viên Band 1 · O thành viên Band 2.
insert into auth.users (id, email) values
  ('e1e1e1e1-0000-4000-8000-0000000000e1', 'e@test.local'),
  ('a1a1a1a1-0000-4000-8000-0000000000a1', 'm@test.local'),
  ('0b0b0b0b-0000-4000-8000-0000000000b2', 'o@test.local');
insert into public.app_users (id, role, name, email) values
  ('e1e1e1e1-0000-4000-8000-0000000000e1', 'student', 'Biên tập', 'e@test.local'),
  ('a1a1a1a1-0000-4000-8000-0000000000a1', 'student', 'Thành viên 1', 'm@test.local'),
  ('0b0b0b0b-0000-4000-8000-0000000000b2', 'student', 'Thành viên 2', 'o@test.local');
insert into public.teamlab_bands values
  ('b1000000-0000-4000-8000-000000000001', 'Band 1'), ('b2000000-0000-4000-8000-000000000002', 'Band 2');
insert into public.teamlab_band_members (band_id, user_id) values
  ('b1000000-0000-4000-8000-000000000001', 'e1e1e1e1-0000-4000-8000-0000000000e1'),
  ('b1000000-0000-4000-8000-000000000001', 'a1a1a1a1-0000-4000-8000-0000000000a1'),
  ('b2000000-0000-4000-8000-000000000002', '0b0b0b0b-0000-4000-8000-0000000000b2');
insert into public.teamlab_band_roles values
  ('b1000000-0000-4000-8000-000000000001', 'e1e1e1e1-0000-4000-8000-0000000000e1', 'music_editor');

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

-- Bản giả my_learning_state (production: db/learning_state_setup.sql): nhipphach_can chỉ đọc 'mode'.
create function public.my_learning_state() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('mode', (select case when u.role in ('teacher', 'admin') then 'teacher' else 'student' end
                                       from public.app_users u where u.id = auth.uid()));
$$;
grant execute on function public.my_learning_state() to authenticated;
