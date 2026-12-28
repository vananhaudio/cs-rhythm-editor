-- MBO 02 · Bản phối của tác phẩm (music_arrangement_v1). CHƯA chạy production.
-- Yêu cầu: music_library_v1 (setup + policies). CHỈ THÊM: 2 bảng, hàm music_arr_*; không sửa bảng/hàm/trigger/policy sẵn có.
-- KHÔNG begin/commit (chạy qua prod-db.py migrate). Chạy lại được.
--
-- Mô hình: music_works 1─n music_arrangements 1─n music_arrangement_versions (bất biến).
-- Một phiên bản = DỮ LIỆU DỰ ÁN mở lại được (project_text, đúng từng byte) + tuỳ chọn tệp MIDI xuất kèm.
-- Bản phối là sản phẩm nội bộ: xem và ghi đều cần quyền music_library/manage (admin; giáo viên theo ma trận).
-- Tác phẩm bị hợp nhất: bản phối đi theo tác phẩm đích (suy theo merged_into khi đọc; hoàn tác hợp nhất thì trở lại).

set local lock_timeout = '3s';

do $pre$ begin
  if to_regclass('public.music_works') is null or to_regprocedure('public.music_require(text)') is null then
    raise exception 'thiếu music_library_v1';
  end if;
end $pre$;

create table if not exists public.music_arrangements (
  id                 uuid primary key default gen_random_uuid(),
  work_id            uuid not null references public.music_works(id),
  name               text not null check (length(btrim(name)) between 1 and 200),
  source_musicxml_id uuid references public.musicxml_library(id),
  idempotency_key    text check (idempotency_key is null or length(idempotency_key) between 8 and 100),
  created_by         uuid,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  archived_at        timestamptz
);
create index if not exists music_arrangements_work_idx on public.music_arrangements (work_id);
create unique index if not exists music_arrangements_idem_idx on public.music_arrangements (created_by, idempotency_key)
  where idempotency_key is not null;

create table if not exists public.music_arrangement_versions (
  id                 uuid primary key default gen_random_uuid(),
  arrangement_id     uuid not null references public.music_arrangements(id),
  version_number     integer not null check (version_number >= 1),
  parent_version_id  uuid references public.music_arrangement_versions(id),
  source_version_id  uuid references public.music_xml_versions(id),
  project_text       text not null check (octet_length(project_text) <= 8 * 1024 * 1024),
  project_hash       text not null check (project_hash ~ '^[0-9a-f]{64}$'),
  size_bytes         integer not null check (size_bytes > 0),
  midi_base64        text check (midi_base64 is null or octet_length(midi_base64) <= 3 * 1024 * 1024),
  note               text check (note is null or length(note) <= 500),
  provenance         jsonb not null default '{}'::jsonb check (jsonb_typeof(provenance) = 'object' and octet_length(provenance::text) <= 4000),
  idempotency_key    text check (idempotency_key is null or length(idempotency_key) between 8 and 100),
  created_by         uuid,
  created_at         timestamptz not null default now(),
  unique (arrangement_id, version_number),
  unique (arrangement_id, idempotency_key)
);

-- Phiên bản đã lưu không sửa/xoá được (mọi vai).
drop trigger if exists music_arrangement_versions_immutable on public.music_arrangement_versions;
create trigger music_arrangement_versions_immutable before update or delete on public.music_arrangement_versions
  for each row execute function public.music_append_only();
drop trigger if exists music_arrangement_versions_no_truncate on public.music_arrangement_versions;
create trigger music_arrangement_versions_no_truncate before truncate on public.music_arrangement_versions
  for each statement execute function public.music_append_only();

-- ── Nội bộ ──
create or replace function public.music_arr_root(p_work_id uuid)
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare v_id uuid := p_work_id; v_next uuid; n integer := 0;
begin
  loop
    select w.merged_into into v_next from public.music_works w where w.id = v_id;
    if not found then raise exception 'MUSIC_NOT_FOUND' using errcode = 'P0002'; end if;
    exit when v_next is null or n > 20;
    v_id := v_next; n := n + 1;
  end loop;
  return v_id;
end $$;

-- Nguồn MusicXML phải thuộc đúng tác phẩm và người gọi thấy được. Trả id sản phẩm MusicXML.
create or replace function public.music_arr_source(p_work_id uuid, p_source_version_id uuid)
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare v_xml uuid;
begin
  if p_source_version_id is null then return null; end if;
  select v.musicxml_id into v_xml from public.music_xml_versions v
    join public.music_work_items i on i.musicxml_id = v.musicxml_id
   where v.id = p_source_version_id and public.music_arr_root(i.work_id) = public.music_arr_root(p_work_id);
  if v_xml is null then raise exception 'MUSIC_SOURCE_NOT_IN_WORK: bản nhạc nguồn không thuộc tác phẩm này' using errcode = '22023'; end if;
  perform public.music_require_visible('musicxml', v_xml);
  return v_xml;
end $$;

-- Khoá bản phối, kiểm quyền thấy nguồn.
create or replace function public.music_arr_lock(p_arrangement_id uuid)
returns public.music_arrangements language plpgsql security definer set search_path = '' as $$
declare a public.music_arrangements%rowtype;
begin
  select * into a from public.music_arrangements where id = p_arrangement_id for update;
  if a.id is null or (a.source_musicxml_id is not null and not public.music_xml_can_see(a.source_musicxml_id)) then
    raise exception 'MUSIC_NOT_FOUND' using errcode = 'P0002';
  end if;
  return a;
end $$;

create or replace function public.music_arr_insert(p_arrangement_id uuid, p_parent uuid, p_source_version_id uuid,
  p_project text, p_project_hash text, p_midi_base64 text, p_note text, p_provenance jsonb, p_idempotency_key text)
returns public.music_arrangement_versions language plpgsql security definer set search_path = '' as $$
declare v public.music_arrangement_versions%rowtype; j jsonb; v_num integer;
begin
  if p_project is null or octet_length(p_project) > 8 * 1024 * 1024 then
    raise exception 'MUSIC_INVALID: dự án trống hoặc quá 8 MB' using errcode = '22023';
  end if;
  begin j := p_project::jsonb; exception when others then raise exception 'MUSIC_INVALID: dự án không phải JSON' using errcode = '22023'; end;
  if j ->> 'v' is distinct from '1' or j ->> 'current' is null or j ->> 'source' is null then
    raise exception 'MUSIC_INVALID: không phải dự án Music Composer' using errcode = '22023';
  end if;
  if p_project_hash is distinct from encode(sha256(convert_to(p_project, 'UTF8')), 'hex') then
    raise exception 'MUSIC_HASH_MISMATCH: nội dung nhận được khác nội dung đã gửi' using errcode = '22023';
  end if;
  select coalesce(max(version_number), 0) + 1 into v_num from public.music_arrangement_versions where arrangement_id = p_arrangement_id;
  insert into public.music_arrangement_versions (arrangement_id, version_number, parent_version_id, source_version_id,
    project_text, project_hash, size_bytes, midi_base64, note, provenance, idempotency_key, created_by)
  values (p_arrangement_id, v_num, p_parent, p_source_version_id, p_project, p_project_hash, octet_length(p_project),
    p_midi_base64, nullif(btrim(p_note), ''), coalesce(p_provenance, '{}'::jsonb), p_idempotency_key, auth.uid())
  returning * into v;
  update public.music_arrangements set updated_at = now() where id = p_arrangement_id;
  return v;
end $$;

-- ── API ──
create or replace function public.music_arr_create(p_work_id uuid, p_name text, p_project text, p_project_hash text,
  p_idempotency_key text, p_source_version_id uuid default null, p_midi_base64 text default null,
  p_note text default null, p_provenance jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_work uuid; v_xml uuid; v_arr uuid; v public.music_arrangement_versions%rowtype;
begin
  perform public.music_require('manage');
  if p_idempotency_key is null then raise exception 'MUSIC_INVALID: thiếu khoá chống gửi trùng' using errcode = '22023'; end if;
  -- Hai lần gửi cùng khoá cùng lúc: xếp hàng.
  perform pg_advisory_xact_lock(hashtextextended('music_arr:' || auth.uid()::text || p_idempotency_key, 0));
  select a.id into v_arr from public.music_arrangements a where a.created_by = auth.uid() and a.idempotency_key = p_idempotency_key;
  if v_arr is not null then
    select * into v from public.music_arrangement_versions where arrangement_id = v_arr and version_number = 1;
    if v.project_hash is distinct from p_project_hash then raise exception 'MUSIC_IDEMPOTENCY_MISMATCH' using errcode = '23505'; end if;
    return jsonb_build_object('arrangement_id', v_arr, 'version_id', v.id, 'version_number', 1, 'created', false);
  end if;
  v_work := public.music_arr_root(p_work_id);
  v_xml := public.music_arr_source(v_work, p_source_version_id);
  insert into public.music_arrangements (work_id, name, source_musicxml_id, idempotency_key, created_by)
  values (v_work, btrim(p_name), v_xml, p_idempotency_key, auth.uid()) returning id into v_arr;
  v := public.music_arr_insert(v_arr, null, p_source_version_id, p_project, p_project_hash, p_midi_base64, p_note, p_provenance, null);
  return jsonb_build_object('arrangement_id', v_arr, 'version_id', v.id, 'version_number', v.version_number, 'created', true);
end $$;

-- p_expected_latest_id: phiên bản mới nhất mà người gọi đã biết (lệch ⇒ MUSIC_VERSION_CONFLICT, không đè việc của máy/cửa sổ khác).
-- p_parent_version_id: phiên bản đã được sửa từ đó (có thể là bản cũ).
create or replace function public.music_arr_save(p_arrangement_id uuid, p_expected_latest_id uuid, p_project text,
  p_project_hash text, p_idempotency_key text, p_parent_version_id uuid default null, p_source_version_id uuid default null,
  p_midi_base64 text default null, p_note text default null, p_provenance jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare a public.music_arrangements%rowtype; v public.music_arrangement_versions%rowtype; v_latest uuid; v_xml uuid;
begin
  perform public.music_require('manage');
  if p_idempotency_key is null then raise exception 'MUSIC_INVALID: thiếu khoá chống gửi trùng' using errcode = '22023'; end if;
  a := public.music_arr_lock(p_arrangement_id);
  select * into v from public.music_arrangement_versions where arrangement_id = a.id and idempotency_key = p_idempotency_key;
  if v.id is not null then
    if v.project_hash is distinct from p_project_hash then raise exception 'MUSIC_IDEMPOTENCY_MISMATCH' using errcode = '23505'; end if;
    return jsonb_build_object('arrangement_id', a.id, 'version_id', v.id, 'version_number', v.version_number, 'created', false);
  end if;
  if a.archived_at is not null then raise exception 'MUSIC_ARCHIVED: bản phối đã cất' using errcode = '22023'; end if;
  select x.id into v_latest from public.music_arrangement_versions x where x.arrangement_id = a.id order by x.version_number desc limit 1;
  if v_latest is distinct from p_expected_latest_id then
    raise exception 'MUSIC_VERSION_CONFLICT: bản phối đã có phiên bản mới hơn' using errcode = '40001';
  end if;
  if p_parent_version_id is not null and not exists (select 1 from public.music_arrangement_versions x
       where x.id = p_parent_version_id and x.arrangement_id = a.id) then
    raise exception 'MUSIC_INVALID: phiên bản cha không thuộc bản phối' using errcode = '22023';
  end if;
  -- Một bản phối chỉ có MỘT bản nhạc nguồn: quyền xem cả bản phối đi theo nguồn đó.
  v_xml := public.music_arr_source(a.work_id, p_source_version_id);
  if v_xml is not null and a.source_musicxml_id is null then
    update public.music_arrangements set source_musicxml_id = v_xml where id = a.id;
  elsif v_xml is not null and v_xml <> a.source_musicxml_id then
    raise exception 'MUSIC_SOURCE_NOT_IN_WORK: bản phối này dùng bản nhạc nguồn khác — hãy tạo bản phối mới' using errcode = '22023';
  end if;
  v := public.music_arr_insert(a.id, coalesce(p_parent_version_id, v_latest), p_source_version_id, p_project, p_project_hash,
                               p_midi_base64, p_note, p_provenance, p_idempotency_key);
  return jsonb_build_object('arrangement_id', a.id, 'version_id', v.id, 'version_number', v.version_number, 'created', true);
end $$;

-- Danh sách bản phối của một tác phẩm (không kèm nội dung).
create or replace function public.music_arr_list(p_work_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_work uuid;
begin
  perform public.music_require('manage');
  v_work := public.music_arr_root(p_work_id);
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', a.id, 'name', a.name, 'work_id', v_work, 'source_musicxml_id', a.source_musicxml_id,
      'created_at', a.created_at, 'updated_at', a.updated_at, 'archived', a.archived_at is not null,
      'versions', (select coalesce(jsonb_agg(jsonb_build_object(
            'id', v.id, 'number', v.version_number, 'parent_id', v.parent_version_id, 'source_version_id', v.source_version_id,
            'source_version_number', sv.version_number, 'source_title', l.title,
            'hash', v.project_hash, 'size', v.size_bytes, 'has_midi', v.midi_base64 is not null,
            'note', v.note, 'provenance', v.provenance, 'created_at', v.created_at) order by v.version_number), '[]'::jsonb)
          from public.music_arrangement_versions v
          left join public.music_xml_versions sv on sv.id = v.source_version_id
          left join public.musicxml_library l on l.id = sv.musicxml_id
         where v.arrangement_id = a.id)
    ) order by a.created_at, a.id)
    from public.music_arrangements a
   where public.music_arr_root(a.work_id) = v_work
     and (a.source_musicxml_id is null or public.music_xml_can_see(a.source_musicxml_id))), '[]'::jsonb);
end $$;

create or replace function public.music_arr_get(p_version_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v public.music_arrangement_versions%rowtype; a public.music_arrangements%rowtype;
begin
  perform public.music_require('manage');
  select * into v from public.music_arrangement_versions where id = p_version_id;
  select * into a from public.music_arrangements where id = v.arrangement_id;
  if a.id is null or (a.source_musicxml_id is not null and not public.music_xml_can_see(a.source_musicxml_id)) then
    raise exception 'MUSIC_NOT_FOUND' using errcode = 'P0002';
  end if;
  return jsonb_build_object('id', v.id, 'arrangement_id', a.id, 'work_id', public.music_arr_root(a.work_id),
    'name', a.name, 'number', v.version_number, 'source_version_id', v.source_version_id,
    'project', v.project_text, 'hash', v.project_hash, 'midi_base64', v.midi_base64, 'note', v.note,
    'provenance', v.provenance, 'created_at', v.created_at);
end $$;

-- Số bản phối (chưa cất) theo tác phẩm, cho bộ lọc ở trang thư viện.
create or replace function public.music_arr_counts()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.music_require('manage');
  return coalesce((select jsonb_object_agg(x.work_id, x.n) from (
    select public.music_arr_root(a.work_id) as work_id, count(*) as n from public.music_arrangements a
     where a.archived_at is null and (a.source_musicxml_id is null or public.music_xml_can_see(a.source_musicxml_id))
     group by 1) x), '{}'::jsonb);
end $$;

-- Đổi tên / cất / lấy lại. Không có xoá.
create or replace function public.music_arr_update(p_arrangement_id uuid, p_name text default null, p_archived boolean default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare a public.music_arrangements%rowtype;
begin
  perform public.music_require('manage');
  a := public.music_arr_lock(p_arrangement_id);
  update public.music_arrangements set
    name = coalesce(nullif(btrim(p_name), ''), name),
    archived_at = case when p_archived is null then archived_at when p_archived then coalesce(archived_at, now()) else null end,
    updated_at = now()
   where id = a.id returning * into a;
  return jsonb_build_object('arrangement_id', a.id, 'name', a.name, 'archived', a.archived_at is not null);
end $$;

-- ── RLS + quyền: chỉ qua RPC ──
alter table public.music_arrangements enable row level security;
alter table public.music_arrangement_versions enable row level security;
revoke all on public.music_arrangements, public.music_arrangement_versions from public, anon, authenticated;
grant select on public.music_arrangements, public.music_arrangement_versions to service_role;
do $grants$
declare f record;
  api constant text[] := array['music_arr_create', 'music_arr_save', 'music_arr_list', 'music_arr_get', 'music_arr_update', 'music_arr_counts'];
begin
  for f in select p.oid::regprocedure::text as sig, p.proname from pg_proc p
            where p.pronamespace = 'public'::regnamespace and p.proname like 'music\_arr\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.proname = any(api) then execute format('grant execute on function %s to authenticated', f.sig); end if;
    execute format('comment on function %s is %L', f.sig, 'music_arrangement_v1');
  end loop;
end $grants$;
notify pgrst, 'reload schema';
