-- Bản chuẩn hóa của một bản nhạc (music_xml_variant_v1). CHƯA chạy production.
-- Yêu cầu: music_library_v1 (setup + policies). CHỈ THÊM: 1 bảng, 2 hàm; không sửa bảng/hàm/trigger/policy sẵn có.
-- KHÔNG begin/commit (chạy qua prod-db.py migrate). Chạy lại được.
--
-- Mô hình: bản chuẩn hóa là một BẢN NHẠC RIÊNG (musicxml_library) trong CÙNG tác phẩm với bản nguồn. Bản nguồn không bị đụng.
-- Bảng music_xml_variants ghi nguồn gốc (bản nguồn + đúng phiên bản + mã băm) và thông số chuẩn hóa.

set local lock_timeout = '3s';

do $pre$ begin
  if to_regclass('public.music_xml_versions') is null or to_regprocedure('public.music_require(text)') is null then
    raise exception 'thiếu music_library_v1';
  end if;
end $pre$;

create table if not exists public.music_xml_variants (
  musicxml_id         uuid primary key references public.musicxml_library(id) on delete cascade,
  source_musicxml_id  uuid not null references public.musicxml_library(id),
  source_version_id   uuid not null references public.music_xml_versions(id),
  source_content_hash text not null check (source_content_hash ~ '^[0-9a-f]{64}$'),
  params              jsonb not null check (jsonb_typeof(params) = 'object' and octet_length(params::text) <= 2000),
  created_by          uuid,
  created_at          timestamptz not null default now()
);
alter table public.music_xml_variants enable row level security;
revoke all on public.music_xml_variants from public, anon, authenticated;

create or replace function public.music_xml_variant_create(p_source_version_id uuid, p_title text,
  p_musicxml_text text, p_params jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  s public.music_xml_versions%rowtype; l public.musicxml_library%rowtype;
  v_work uuid; v_hash text; v_id uuid; v_ver uuid; v_title text := btrim(coalesce(p_title, ''));
begin
  perform public.music_require('manage');
  select * into s from public.music_xml_versions where id = p_source_version_id;
  if s.id is null then raise exception 'MUSIC_NOT_FOUND' using errcode = 'P0002'; end if;
  perform public.music_require_visible('musicxml', s.musicxml_id);
  select * into l from public.musicxml_library where id = s.musicxml_id;
  select i.work_id into v_work from public.music_work_items i where i.musicxml_id = s.musicxml_id;
  if v_work is null then raise exception 'MUSIC_SOURCE_NOT_IN_WORK' using errcode = '22023'; end if;
  if v_title = '' or length(v_title) > 200 then raise exception 'MUSIC_INVALID: tên' using errcode = '22023'; end if;
  if p_musicxml_text is null or ltrim(p_musicxml_text, E' \t\r\n') not like '<%'
     or p_musicxml_text !~ '<score-partwise' or octet_length(p_musicxml_text) > 5 * 1024 * 1024 then
    raise exception 'MUSIC_INVALID: nội dung không phải MusicXML hợp lệ (tối đa 5 MB)' using errcode = '22023';
  end if;
  if p_params is null or jsonb_typeof(p_params) <> 'object'
     or coalesce(p_params ->> 'huong', '') not in ('giu', 'chia-doi', 'nhan-doi')
     or jsonb_typeof(p_params -> 'tempo') is distinct from 'number'
     or (p_params ->> 'tempo')::numeric not between 20 and 400 then
    raise exception 'MUSIC_INVALID: thông số chuẩn hóa' using errcode = '22023';
  end if;
  v_hash := encode(sha256(convert_to(p_musicxml_text, 'UTF8')), 'hex');
  if v_hash = s.content_hash then raise exception 'MUSIC_INVALID: bản mới giống hệt bản nguồn' using errcode = '22023'; end if;

  -- Gửi lại (mất mạng, bấm hai lần, hai cửa sổ): cùng tác phẩm + cùng nội dung thì dùng lại, không nhân đôi.
  perform pg_advisory_xact_lock(hashtextextended('music_xml_variant:' || v_work::text, 0));
  select x.musicxml_id into v_id
    from public.music_xml_variants x
    join public.music_work_items i on i.musicxml_id = x.musicxml_id and i.work_id = v_work
    join public.musicxml_library b on b.id = x.musicxml_id and b.content_hash = v_hash
   limit 1;
  if v_id is not null then
    perform public.music_require_visible('musicxml', v_id);
    select c.version_id into v_ver from public.music_xml_current c where c.musicxml_id = v_id;
    return jsonb_build_object('musicxml_id', v_id, 'version_id', v_ver, 'work_id', v_work, 'created', false);
  end if;

  insert into public.musicxml_library (title, composer, original_filename, musicxml_text, content_hash, size_bytes, created_by, band_id)
  values (v_title, l.composer, l.original_filename, p_musicxml_text, v_hash, octet_length(p_musicxml_text), auth.uid(), l.band_id)
  returning id into v_id;
  -- Phạm vi xem chép đúng theo bản nguồn (kể cả người sở hữu): không nới quyền.
  insert into public.music_product_access (musicxml_id, visibility, band_id, owner_id, set_by)
  select v_id, a.visibility, a.band_id, a.owner_id, auth.uid() from public.music_product_access a where a.musicxml_id = s.musicxml_id;
  insert into public.music_xml_variants (musicxml_id, source_musicxml_id, source_version_id, source_content_hash, params, created_by)
  values (v_id, s.musicxml_id, s.id, s.content_hash, p_params, auth.uid());
  perform public.music_link(v_work, 'musicxml', v_id);
  select c.version_id into v_ver from public.music_xml_current c where c.musicxml_id = v_id;
  return jsonb_build_object('musicxml_id', v_id, 'version_id', v_ver, 'work_id', v_work, 'created', true);
end $$;

-- Nguồn gốc của các bản chuẩn hóa đang thuộc một tác phẩm (chỉ những bản người hỏi được xem).
create or replace function public.music_xml_variant_list(p_work_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  if auth.uid() is null then raise exception 'MUSIC_FORBIDDEN' using errcode = '42501'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('musicxml_id', x.musicxml_id, 'source_musicxml_id', x.source_musicxml_id,
           'source_version_id', x.source_version_id, 'source_version_number', s.version_number,
           'source_title', case when public.music_xml_can_see(x.source_musicxml_id) then l.title end,
           'source_content_hash', x.source_content_hash, 'params', x.params, 'created_at', x.created_at)
           order by x.created_at, x.musicxml_id), '[]'::jsonb) into v
    from public.music_visible_products() p
    join public.music_xml_variants x on x.musicxml_id = p.product_id
    join public.music_xml_versions s on s.id = x.source_version_id
    join public.musicxml_library l on l.id = x.source_musicxml_id
   where p.kind = 'musicxml' and p.work_id = p_work_id;
  return v;
end $$;

revoke all on function public.music_xml_variant_create(uuid, text, text, jsonb) from public, anon;
revoke all on function public.music_xml_variant_list(uuid) from public, anon;
grant execute on function public.music_xml_variant_create(uuid, text, text, jsonb) to authenticated;
grant execute on function public.music_xml_variant_list(uuid) to authenticated;
notify pgrst, 'reload schema';
