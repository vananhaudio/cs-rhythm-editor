-- MBO 03 G2 · "Cho phép dùng" một phiên bản bản phối trong TeamLab. CHƯA chạy production.
-- Yêu cầu: music_library_v1 + music_arrangement_v1. CHỈ THÊM: 1 bảng nhật ký + 5 hàm music_release_*; không sửa gì sẵn có.
-- KHÔNG begin/commit (chạy qua prod-db.py migrate). Chạy lại được.
--
-- Quyền sử dụng THÀNH PHẨM khác quyền vào kho đang sản xuất:
--   * music_arr_* giữ nguyên (chỉ music_library/manage).
--   * Người dùng thành phẩm (Trưởng Band của đúng Band, hoặc quản trị) chỉ thấy phiên bản ĐANG được cho phép,
--     chỉ nhận tệp MIDI — không nhận dự án (project_text), lịch sử phiên bản, ghi chú hay nguồn gốc.
--   * Bản mới trong Music Composer KHÔNG tự thay bản đang cho phép.

set local lock_timeout = '3s';

do $pre$ begin
  if to_regclass('public.music_arrangement_versions') is null or to_regclass('public.teamlab_band_roles') is null then
    raise exception 'thiếu music_arrangement_v1 hoặc teamlab_band_roles';
  end if;
end $pre$;

-- Nhật ký chỉ thêm: dòng mới nhất của mỗi bản phối là trạng thái hiện hành (version_id null = ngừng dùng).
create table if not exists public.music_arrangement_releases (
  id             bigint generated always as identity primary key,
  arrangement_id uuid not null references public.music_arrangements(id),
  version_id     uuid references public.music_arrangement_versions(id),
  released_by    uuid not null,
  released_at    timestamptz not null default now()
);
create index if not exists music_arrangement_releases_idx on public.music_arrangement_releases (arrangement_id, id desc);
alter table public.music_arrangement_releases enable row level security;   -- không policy: chỉ đi qua hàm
revoke all on public.music_arrangement_releases from anon, authenticated;

drop trigger if exists music_arrangement_releases_immutable on public.music_arrangement_releases;
create trigger music_arrangement_releases_immutable before update or delete on public.music_arrangement_releases
  for each row execute function public.music_append_only();

-- Được dùng thành phẩm cho Band này: quản trị thư viện, hoặc Trưởng Band (vai 'leader') của CHÍNH Band đó.
-- Phó Band, biên tập nhạc, trưởng dự án, thành viên: không.
-- MBO 03 (Owner 26/12): quyền DÙNG thành phẩm thuộc Thư viện, KHÔNG phụ thuộc vai trong Band. Phiên bản đã "Cho phép dùng"
-- dùng được cho mọi tài khoản đang hoạt động (còn phải xem được tác phẩm nguồn). Sửa bài chung của Band là quyền của TeamLab.
-- p_band_id giữ để không đổi chữ ký; không còn tham gia quyết định.
create or replace function public.music_release_can_use(p_band_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.music_can('manage')
      or exists (select 1 from public.app_users u where u.id = auth.uid() and u.status = 'active');
$$;

-- Phiên bản đang được cho phép mà NGƯỜI GỌI được thấy (nội bộ).
create or replace function public.music_release_current_rows()
returns table (work_id uuid, work_title text, composer text, arrangement_id uuid, arrangement_name text,
               version_id uuid, version_number integer, released_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select w.id, w.title, w.composer, a.id, a.name, v.id, v.version_number, r.released_at
    from (select distinct on (x.arrangement_id) x.arrangement_id, x.version_id, x.released_at
            from public.music_arrangement_releases x order by x.arrangement_id, x.id desc) r
    join public.music_arrangements a on a.id = r.arrangement_id and a.archived_at is null
    join public.music_arrangement_versions v on v.id = r.version_id and v.arrangement_id = a.id and v.midi_base64 is not null
    join public.music_works w on w.id = public.music_arr_root(a.work_id) and w.status = 'active'
   where a.source_musicxml_id is null or public.music_xml_can_see(a.source_musicxml_id);
$$;

-- Danh mục thành phẩm cho một Band (không kèm nội dung). Không có quyền → danh sách rỗng.
create or replace function public.music_release_catalog(p_band_id uuid, p_query text default '')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_key text := coalesce(public.chord_fold_vi(coalesce(p_query, '')), '');
begin
  if auth.uid() is null then raise exception 'MUSIC_FORBIDDEN' using errcode = '42501'; end if;
  if not public.music_release_can_use(p_band_id) then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(to_jsonb(c) order by public.chord_fold_vi(c.work_title), c.arrangement_name)
    from public.music_release_current_rows() c
   where v_key = '' or position(v_key in public.chord_fold_vi(c.work_title)) > 0
      or position(v_key in coalesce(public.chord_fold_vi(c.composer), '')) > 0), '[]'::jsonb);
end $$;

-- Lấy tệp của ĐÚNG phiên bản đang được cho phép. Bản cũ, bản chưa cho phép, bản đã ngừng: không lấy được.
create or replace function public.music_release_get(p_band_id uuid, p_version_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare c record; v public.music_arrangement_versions%rowtype;
begin
  if auth.uid() is null or not public.music_release_can_use(p_band_id) then
    raise exception 'MUSIC_FORBIDDEN' using errcode = '42501';
  end if;
  select * into c from public.music_release_current_rows() x where x.version_id = p_version_id;
  if not found then raise exception 'MUSIC_NOT_FOUND: phiên bản này không (còn) được cho phép dùng' using errcode = 'P0002'; end if;
  select * into v from public.music_arrangement_versions where id = p_version_id;
  return jsonb_build_object('work_id', c.work_id, 'work_title', c.work_title, 'arrangement_id', c.arrangement_id,
    'name', c.arrangement_name, 'id', v.id, 'number', v.version_number, 'hash', v.project_hash,
    'midi_base64', v.midi_base64,
    'midi_sha256', encode(sha256(decode(v.midi_base64, 'base64')), 'hex'),
    'offset', coalesce((v.project_text::jsonb ->> 'offset')::numeric, 0));
end $$;

-- Cho phép (p_version_id) hoặc ngừng dùng (null). Chỉ music_library/manage.
create or replace function public.music_release_set(p_arrangement_id uuid, p_version_id uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare a public.music_arrangements%rowtype;
begin
  perform public.music_require('manage');
  a := public.music_arr_lock(p_arrangement_id);
  if p_version_id is not null then
    if a.archived_at is not null then raise exception 'MUSIC_ARCHIVED: bản phối đã cất' using errcode = '22023'; end if;
    if not exists (select 1 from public.music_arrangement_versions v
                    where v.id = p_version_id and v.arrangement_id = a.id and v.midi_base64 is not null) then
      raise exception 'MUSIC_INVALID: phiên bản không thuộc bản phối hoặc không kèm tệp nhạc' using errcode = '22023';
    end if;
  end if;
  insert into public.music_arrangement_releases (arrangement_id, version_id, released_by) values (a.id, p_version_id, auth.uid());
  return jsonb_build_object('arrangement_id', a.id, 'version_id', p_version_id);
end $$;

-- Trạng thái hiện hành của một bản phối (cho màn quản trị).
create or replace function public.music_release_state(p_arrangement_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.music_require('manage');
  return coalesce((select jsonb_build_object('version_id', r.version_id, 'released_at', r.released_at)
                     from public.music_arrangement_releases r where r.arrangement_id = p_arrangement_id order by r.id desc limit 1),
                  jsonb_build_object('version_id', null));
end $$;

revoke all on function public.music_release_can_use(uuid), public.music_release_current_rows(),
  public.music_release_catalog(uuid, text), public.music_release_get(uuid, uuid),
  public.music_release_set(uuid, uuid), public.music_release_state(uuid) from public, anon, authenticated;
grant execute on function public.music_release_catalog(uuid, text), public.music_release_get(uuid, uuid),
  public.music_release_set(uuid, uuid), public.music_release_state(uuid) to authenticated;

notify pgrst, 'reload schema';
