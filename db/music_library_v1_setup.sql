-- =====================================================================
-- music_library_v1 — Tầng quản trị TÁC PHẨM phủ lên kho MusicXML + kho hợp âm (MBO 01 · M2)
--
-- • Thêm: tác phẩm, liên kết sản phẩm, phiên bản MusicXML bất biến, con trỏ hiện hành, quyền theo sản phẩm,
--   nhật ký, quyết định đối chiếu. Mọi đọc/ghi qua RPC music_* (bảng: RLS bật, 0 policy).
-- • Đụng tới musicxml_library: 2 trigger (tạo phiên bản 1; cấm ghi đè nội dung) + 2 policy RESTRICTIVE
--   (chỉ có tác dụng với sản phẩm được ĐẶT giới hạn). Không sửa cột, dữ liệu, policy hay grant sẵn có.
-- • Kho hợp âm: không sửa bảng, dữ liệu, trigger; chèn một điều kiện quyền vào 14 hàm đọc/ghi (rollback trả
--   nguyên văn) + 1 policy RESTRICTIVE cho sheet nguồn. Bài không giới hạn: hành vi như cũ.
-- Idempotent. KHÔNG tự begin/commit — chạy cả file trong MỘT transaction (psql -1 / prod-db.py).
-- Cần trước: musicxml_library, chord_library v1 → v1.7, nhipphach library + capabilities, teamlab_band_*.
-- Rollback: db/music_library_v1_rollback.sql
-- =====================================================================
set local lock_timeout = '5s';

do $$
begin
  if to_regclass('public.musicxml_library') is null or to_regclass('public.chord_sheets') is null
     or to_regclass('public.nhipphach_scores') is null or to_regclass('public.tool_capabilities') is null
     or to_regclass('public.teamlab_band_members') is null then
    raise exception 'music_library_v1: thiếu bảng nền';
  end if;
end $$;

-- ── 1) Quyền: tool_capabilities, tool_id 'music_library' ────────────────────────────────────
insert into public.edu_tools (id, name, description, icon, category, route, tier, enabled, status, order_index)
values ('music_library', 'Thư viện tác phẩm', 'Quản trị tác phẩm và phiên bản bản nhạc.', '🎼', 'Thư viện', '', 'free', false, 'off', 96)
on conflict (id) do nothing;

insert into public.tool_capabilities (tool_id, role, capability, allowed) values
  ('music_library', 'student', 'manage',  false),
  ('music_library', 'student', 'publish', false),
  ('music_library', 'teacher', 'manage',  true),
  ('music_library', 'teacher', 'publish', true)
on conflict (tool_id, role, capability) do nothing;

-- manage = tạo/gắn/gộp tác phẩm · publish = phát hành phiên bản MusicXML. Admin luôn có; Giáo viên theo ma trận.
create or replace function public.music_can(p_cap text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case
      when u.role = 'admin' then p_cap in ('manage', 'publish')
      when u.role = 'teacher' then coalesce((select tc.allowed from public.tool_capabilities tc
             where tc.tool_id = 'music_library' and tc.role = 'teacher' and tc.capability = p_cap), false)
      else false end
    from public.app_users u where u.id = auth.uid() and u.status = 'active'), false);
$$;

create or replace function public.music_is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.app_users u where u.id = auth.uid() and u.role = 'admin' and u.status = 'active');
$$;

-- ── 2) Bảng ─────────────────────────────────────────────────────────────────────────────────
create table if not exists public.music_works (
  id            uuid primary key default gen_random_uuid(),
  title         text not null check (length(btrim(title)) between 1 and 300),
  composer      text check (composer is null or length(btrim(composer)) between 1 and 300),
  title_key     text generated always as (public.chord_fold_vi(title)) stored,
  composer_key  text generated always as (public.chord_fold_vi(composer)) stored,
  other_titles  text[] not null default '{}',
  status        text not null default 'active' check (status in ('active', 'merged', 'archived')),
  merged_into   uuid references public.music_works(id),
  is_test       boolean not null default false,
  revision      integer not null default 1,
  created_by    uuid,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint music_works_merged_chk check ((status = 'merged') = (merged_into is not null)),
  constraint music_works_no_self check (merged_into is distinct from id)
);
create index if not exists music_works_title_key_idx on public.music_works (title_key);

create table if not exists public.music_work_items (
  id                 uuid primary key default gen_random_uuid(),
  work_id            uuid not null references public.music_works(id),
  musicxml_id        uuid unique references public.musicxml_library(id),
  -- cascade: chord_sheet_approve được phép XOÁ sheet rỗng sau khi gộp — liên kết không được cản.
  chord_sheet_id     uuid unique references public.chord_sheets(id) on delete cascade,
  nhipphach_score_id uuid unique references public.nhipphach_scores(id) on delete cascade,
  kind               text generated always as (case
                       when musicxml_id is not null then 'musicxml'
                       when chord_sheet_id is not null then 'chord_sheet'
                       else 'nhipphach' end) stored,
  hidden_in_catalog  boolean not null default false,
  linked_by          uuid,
  linked_at          timestamptz not null default now(),
  constraint music_work_items_one check (num_nonnulls(musicxml_id, chord_sheet_id, nhipphach_score_id) = 1)
);
create index if not exists music_work_items_work_idx on public.music_work_items (work_id);

create table if not exists public.music_xml_versions (
  id                  uuid primary key default gen_random_uuid(),
  musicxml_id         uuid not null references public.musicxml_library(id),
  version_number      integer not null check (version_number >= 1),
  parent_version_id   uuid references public.music_xml_versions(id),
  musicxml_text       text not null,
  content_hash        text not null check (content_hash ~ '^[0-9a-f]{64}$'),
  size_bytes          integer not null check (size_bytes > 0 and size_bytes <= 5 * 1024 * 1024),
  note                text check (note is null or length(note) <= 500),
  provenance          jsonb not null default '{}'::jsonb check (jsonb_typeof(provenance) = 'object'),
  idempotency_key     text check (idempotency_key is null or length(idempotency_key) between 8 and 100),
  created_by          uuid,
  created_at          timestamptz not null default now(),
  constraint music_xml_versions_seq_uniq unique (musicxml_id, version_number),
  constraint music_xml_versions_pair_uniq unique (musicxml_id, id),
  constraint music_xml_versions_idem_uniq unique (musicxml_id, idempotency_key)
);
create index if not exists music_xml_versions_hash_idx on public.music_xml_versions (content_hash);

create table if not exists public.music_xml_current (
  musicxml_id  uuid primary key references public.musicxml_library(id),
  version_id   uuid not null,
  changed_by   uuid,
  changed_at   timestamptz not null default now(),
  foreign key (musicxml_id, version_id) references public.music_xml_versions (musicxml_id, id)
);

-- Không có dòng = quyền như hiện nay. 'band' mất Band (null) thì đóng lại như 'private'.
create table if not exists public.music_product_access (
  id             uuid primary key default gen_random_uuid(),
  musicxml_id    uuid unique references public.musicxml_library(id),
  chord_sheet_id uuid unique references public.chord_sheets(id) on delete cascade,
  constraint music_product_access_one check (num_nonnulls(musicxml_id, chord_sheet_id) = 1),
  visibility   text not null check (visibility in ('band', 'private')),
  band_id      uuid references public.teamlab_bands(id) on delete set null,
  owner_id     uuid not null,
  set_by       uuid,
  set_at       timestamptz not null default now()
);

create table if not exists public.music_events (
  id         bigint generated always as identity primary key,
  batch      bigint not null default txid_current(),
  at         timestamptz not null default now(),
  actor      uuid,
  entity     text not null check (entity in ('work', 'item', 'current', 'access', 'decision')),
  op         text not null check (op in ('INSERT', 'UPDATE', 'DELETE')),
  before     jsonb,
  after      jsonb
);
create index if not exists music_events_batch_idx on public.music_events (batch);

create table if not exists public.music_match_decisions (
  a_kind     text not null check (a_kind in ('musicxml', 'chord_sheet')),
  a_id       uuid not null,
  b_kind     text not null check (b_kind in ('musicxml', 'chord_sheet')),
  b_id       uuid not null,
  decision   text not null check (decision in ('same', 'different', 'unsure')),
  decided_by uuid,
  decided_at timestamptz not null default now(),
  primary key (a_kind, a_id, b_kind, b_id),
  constraint music_match_decisions_order check ((a_kind, a_id) < (b_kind, b_id))
);

-- ── 3) Toàn vẹn tại database ────────────────────────────────────────────────────────────────
create or replace function public.music_log()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and to_jsonb(old) = to_jsonb(new) then return null; end if;
  insert into public.music_events (actor, entity, op, before, after)
  values (auth.uid(), tg_argv[0], tg_op,
          case when tg_op <> 'INSERT' then to_jsonb(old) end,
          case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return null;
end $$;

create or replace function public.music_append_only()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'MUSIC_APPEND_ONLY: % chỉ được thêm, không sửa/xoá', tg_table_name using errcode = '23514';
end $$;

-- Liên kết chỉ vào tác phẩm đang hoạt động (khoá dòng tác phẩm để không đua với gộp).
create or replace function public.music_item_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_status text;
begin
  select w.status into v_status from public.music_works w where w.id = new.work_id for share;
  if v_status is distinct from 'active' then
    raise exception 'MUSIC_WORK_NOT_ACTIVE: không gắn được vào tác phẩm đã gộp hoặc lưu kho' using errcode = '23514';
  end if;
  return new;
end $$;

-- Tác phẩm còn sản phẩm thì không được thôi hoạt động (kiểm cuối transaction: gộp chuyển liên kết trước).
create or replace function public.music_work_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.music_works w join public.music_work_items i on i.work_id = w.id
              where w.id = new.id and w.status <> 'active') then
    raise exception 'MUSIC_WORK_HAS_ITEMS: tác phẩm còn sản phẩm — chuyển hoặc gỡ trước' using errcode = '23514';
  end if;
  return null;
end $$;

-- Mọi bản MusicXML mới (kể cả từ màn cũ / app cũ) có ngay phiên bản 1 là hiện hành.
create or replace function public.music_xml_first_version()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  insert into public.music_xml_versions (musicxml_id, version_number, musicxml_text, content_hash, size_bytes, provenance, created_by, created_at)
  values (new.id, 1, new.musicxml_text, new.content_hash, new.size_bytes,
          jsonb_build_object('source', 'library_insert', 'original_filename', new.original_filename), new.created_by, new.created_at)
  returning id into v_id;
  insert into public.music_xml_current (musicxml_id, version_id, changed_by) values (new.id, v_id, new.created_by);
  return null;
end $$;

-- KHOÁ NỘI DUNG: dòng kho chỉ mang đúng nội dung phiên bản hiện hành. Áp cho MỌI vai (kể cả service_role,
-- postgres). Đường phát hành duy nhất là music_xml_publish (bắt buộc có bản nền → dò được xung đột).
create or replace function public.music_xml_lock()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.music_xml_current c join public.music_xml_versions v on v.id = c.version_id
     where c.musicxml_id = new.id and v.musicxml_text = new.musicxml_text
       and v.content_hash = new.content_hash and v.size_bytes = new.size_bytes) then
    raise exception 'MUSIC_XML_LOCKED: không ghi đè nội dung đã phát hành — hãy phát hành phiên bản mới' using errcode = '42501';
  end if;
  return new;
end $$;

drop trigger if exists music_works_log on public.music_works;
create trigger music_works_log after insert or update or delete on public.music_works
  for each row execute function public.music_log('work');
drop trigger if exists music_work_items_log on public.music_work_items;
create trigger music_work_items_log after insert or update or delete on public.music_work_items
  for each row execute function public.music_log('item');
drop trigger if exists music_xml_current_log on public.music_xml_current;
create trigger music_xml_current_log after insert or update or delete on public.music_xml_current
  for each row execute function public.music_log('current');
drop trigger if exists music_product_access_log on public.music_product_access;
create trigger music_product_access_log after insert or update or delete on public.music_product_access
  for each row execute function public.music_log('access');
drop trigger if exists music_match_decisions_log on public.music_match_decisions;
create trigger music_match_decisions_log after insert or update or delete on public.music_match_decisions
  for each row execute function public.music_log('decision');

drop trigger if exists music_events_append_only on public.music_events;
create trigger music_events_append_only before update or delete on public.music_events
  for each row execute function public.music_append_only();
drop trigger if exists music_events_no_truncate on public.music_events;
create trigger music_events_no_truncate before truncate on public.music_events
  for each statement execute function public.music_append_only();
drop trigger if exists music_xml_versions_immutable on public.music_xml_versions;
create trigger music_xml_versions_immutable before update or delete on public.music_xml_versions
  for each row execute function public.music_append_only();
drop trigger if exists music_xml_versions_no_truncate on public.music_xml_versions;
create trigger music_xml_versions_no_truncate before truncate on public.music_xml_versions
  for each statement execute function public.music_append_only();

drop trigger if exists music_work_items_guard on public.music_work_items;
create trigger music_work_items_guard before insert or update of work_id on public.music_work_items
  for each row execute function public.music_item_guard();
drop trigger if exists music_works_guard on public.music_works;
create constraint trigger music_works_guard after update on public.music_works
  deferrable initially deferred for each row execute function public.music_work_guard();

-- Khoá bảng kho TRƯỚC (tránh deadlock khi CREATE POLICY) rồi mới gắn trigger + nạp phiên bản 1.
lock table public.musicxml_library in access exclusive mode;

drop trigger if exists music_xml_first_version on public.musicxml_library;
create trigger music_xml_first_version after insert on public.musicxml_library
  for each row execute function public.music_xml_first_version();
drop trigger if exists music_xml_lock on public.musicxml_library;
create trigger music_xml_lock before update on public.musicxml_library
  for each row
  when (old.musicxml_text is distinct from new.musicxml_text
     or old.content_hash is distinct from new.content_hash
     or old.size_bytes is distinct from new.size_bytes)
  execute function public.music_xml_lock();

-- Nạp phiên bản 1 cho dòng sẵn có (sao nguyên byte; kho gốc không bị ghi). Chạy lại không nhân đôi.
with ins as (
  insert into public.music_xml_versions (musicxml_id, version_number, musicxml_text, content_hash, size_bytes, provenance, created_by, created_at)
  select l.id, 1, l.musicxml_text, l.content_hash, l.size_bytes,
         jsonb_build_object('source', 'backfill_v1', 'original_filename', l.original_filename), l.created_by, l.created_at
    from public.musicxml_library l
   where not exists (select 1 from public.music_xml_versions v where v.musicxml_id = l.id)
  returning id, musicxml_id, created_by
)
insert into public.music_xml_current (musicxml_id, version_id, changed_by)
select musicxml_id, id, created_by from ins;

-- ── 4) Quyền xem theo sản phẩm (tầng dữ liệu) ───────────────────────────────────────────────
-- Không có dòng giới hạn → true (đúng quyền hiện hành). private: người tạo + admin. band: thêm thành viên Band.
-- Một luật cho cả hai loại: admin + người tạo; 'band' thêm thành viên và Biên tập của Band.
create or replace function public.music_access_allows(p_visibility text, p_band_id uuid, p_owner uuid, p_uid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_uid is not null and exists (select 1 from public.app_users me where me.id = p_uid and me.status = 'active') and (
    p_owner = p_uid
    or exists (select 1 from public.app_users u where u.id = p_uid and u.role = 'admin')
    or (p_visibility = 'band' and p_band_id is not null and (
          exists (select 1 from public.teamlab_band_members m where m.band_id = p_band_id and m.user_id = p_uid)
          or (p_uid = auth.uid() and public.teamlab_is_band_editor(p_band_id)))));
$$;

create or replace function public.music_xml_can_see(p_musicxml_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.music_product_access a
     where a.musicxml_id = p_musicxml_id
       and not public.music_access_allows(a.visibility, a.band_id, a.owner_id, auth.uid()));
$$;

create or replace function public.music_chord_can_see(p_sheet_id uuid, p_uid uuid default null)
returns boolean language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.music_product_access a
     where a.chord_sheet_id = p_sheet_id
       and not public.music_access_allows(a.visibility, a.band_id, a.owner_id, coalesce(p_uid, auth.uid())));
$$;

create or replace function public.music_chord_restricted(p_sheet_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.music_product_access a where a.chord_sheet_id = p_sheet_id);
$$;

-- Cùng mã lỗi như "không tồn tại" để không lộ sự tồn tại.
create or replace function public.music_chord_require(p_sheet_id uuid)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.music_chord_can_see(p_sheet_id) then raise exception 'CHORDLIB_NOT_FOUND' using errcode = 'P0002'; end if;
end $$;

-- Sheet nguồn trong Storage ({uid}/{version_id}/{n}.ext) theo quyền của bài chứa phiên bản đó.
create or replace function public.music_chord_file_ok(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.chord_sheet_versions v
     where v.id::text = split_part(p_name, '/', 2) and not public.music_chord_can_see(v.sheet_id));
$$;

do $policies$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'musicxml_library' and policyname = 'music_access_read') then
    create policy music_access_read on public.musicxml_library as restrictive for select to authenticated
      using (public.music_xml_can_see(id));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'musicxml_library' and policyname = 'music_access_update') then
    create policy music_access_update on public.musicxml_library as restrictive for update to authenticated
      using (public.music_xml_can_see(id)) with check (public.music_xml_can_see(id));
  end if;
end $policies$;

do $filepolicy$
begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'music_access_chord_files') then
    create policy music_access_chord_files on storage.objects as restrictive for select to authenticated
      using (bucket_id <> 'chord-sheet-sources' or public.music_chord_file_ok(name));
  end if;
end $filepolicy$;

-- ── 4b) Chèn lớp chặn vào các hàm hợp âm đang chạy ─────────────────────────────────────────
-- Không viết lại hàm: chèn đúng một điều kiện, chỉ khi thân hàm đúng bản production đã đối chiếu (md5).
-- Bản gốc được giữ để rollback trả lại nguyên văn. Sản phẩm không giới hạn: điều kiện luôn đúng.
-- CẢNH BÁO: chạy lại một tệp cài hợp âm cũ sẽ ghi đè lớp chặn → postflight phát hiện; chạy lại tệp này.
create table if not exists public.music_function_patches (
  signature    text primary key,
  original_def text not null,
  original_md5 text not null,
  patched_md5  text not null,
  patched_at   timestamptz not null default now()
);

do $patch$
declare r record; v_oid regprocedure; v_src text; v_def text;
begin
  for r in select * from (values
    ('public.chord_sheet_search(text,integer)', 'abb79dc45b8d1aa538f0785aa1352e46',
      'and (s.archived_at is null or v_review)', 'and (s.archived_at is null or v_review) and public.music_chord_can_see(s.id)'),
    ('public.chord_sheet_get(uuid)', '31c888bf77e601af0068a5bb04543c2d',
      'if v.id is null or not (', 'if v.id is null or not public.music_chord_can_see(v.sheet_id) or not ('),
    ('public.chord_sheet_contribute(text,text,text,jsonb,integer,jsonb,uuid,uuid,uuid,jsonb)', '82eace4c719a1bf2112e52c8236c23bc',
      'if not found or not (v_sheet.canonical_version_id', 'if not found or not public.music_chord_can_see(p_sheet_id) or not (v_sheet.canonical_version_id'),
    ('public.chord_sheet_approve(uuid,uuid)', 'e8536f6c290aaef11348651a4fcc0794',
      'v_target := coalesce(p_sheet_id, v_sid);', 'v_target := coalesce(p_sheet_id, v_sid);
  perform public.music_chord_require(v_sid); perform public.music_chord_require(v_target);
  if v_target <> v_sid and (public.music_chord_restricted(v_sid) or public.music_chord_restricted(v_target)) then
    raise exception ''MUSIC_RESTRICTED_SOURCE: không gộp bài đang giới hạn quyền'' using errcode = ''42501'';
  end if;'),
    ('public.chord_sheet_reject(uuid,text)', '24ce4fe657ccba1514a1226fff69ea31',
      'perform 1 from public.chord_sheets x where x.id = v_sid for update;', 'perform public.music_chord_require(v_sid);
  perform 1 from public.chord_sheets x where x.id = v_sid for update;'),
    ('public.chord_sheet_archive(uuid)', 'a07b32b334a48c569a74b840c3c61d10',
      'if v_sheet.id is null then raise', 'if v_sheet.id is not null then perform public.music_chord_require(v_sheet.id); end if;
  if v_sheet.id is null then raise'),
    ('public.chord_sheet_update_info(uuid,text,text)', 'd91360477d59603060e7a908e2464237',
      'if v_sheet.id is null then raise', 'if v_sheet.id is not null then perform public.music_chord_require(v_sheet.id); end if;
  if v_sheet.id is null then raise'),
    ('public.chordlib_can_anchors(uuid)', 'ba8f35b794b0417a9039663243bc25d2',
      'auth.uid() is not null and (', 'auth.uid() is not null and (p_sheet_id is null or public.music_chord_can_see(p_sheet_id)) and ('),
    ('public.chord_extraction_begin(uuid,integer,text,text,boolean)', '7149e439ac64a21060f78fc8ab083b54',
      'v_src := v.sources -> p_source_index;', 'perform public.music_chord_require(v.sheet_id);
  v_src := v.sources -> p_source_index;'),
    ('public.chord_extraction_list(uuid)', 'b98c5a3dce9a417de0970f4b818f3857',
      'where v.id = p_version_id) then', 'where v.id = p_version_id and public.music_chord_can_see(v.sheet_id)) then'),
    ('public.chord_extraction_get(uuid)', '94a1ef193d9da7ce38bb79fa9e3f00de',
      'v_status := e.status; v_error := e.error_code;', 'perform public.music_chord_require((select x.sheet_id from public.chord_sheet_versions x where x.id = e.version_id));
  v_status := e.status; v_error := e.error_code;'),
    ('public.chord_share_ok(uuid)', '5413b39855eddf19829fe5c14c6679b8',
      'and s.archived_at is null', 'and s.archived_at is null and public.music_chord_can_see(s.id)'),
    ('public.social_share_chord_sheet(uuid)', '71234dc8283ab588ffce20d457154d26',
      'perform pg_advisory_xact_lock(', 'if public.music_chord_restricted((select x.sheet_id from public.chord_sheet_versions x where x.id = p_version)) then
    raise exception ''TS_BAD_RESULT'' using errcode = ''22023'';  -- bài giới hạn không đăng ra cả lớp
  end if;
  perform pg_advisory_xact_lock('),
    ('public.chord_video_export_eval(uuid,uuid,text)', '437c5e0dc663fde32775224a0e7b1a17',
      'and s.archived_at is null;', 'and s.archived_at is null and public.music_chord_can_see(s.id, p_uid);')
  ) t(sig, md5_ok, anchor, repl)
  loop
    v_oid := to_regprocedure(r.sig);
    if v_oid is null then raise notice 'music_library_v1: bỏ qua (không có) %', r.sig; continue; end if;
    select prosrc into v_src from pg_proc where oid = v_oid;
    if exists (select 1 from public.music_function_patches m where m.signature = r.sig and m.patched_md5 = md5(v_src)) then continue; end if;
    if md5(v_src) <> r.md5_ok then raise exception 'music_library_v1 GATE: % khác bản đã đối chiếu (md5 %)', r.sig, md5(v_src); end if;
    if (length(v_src) - length(replace(v_src, r.anchor, ''))) <> length(r.anchor) then
      raise exception 'music_library_v1 GATE: điểm chèn không duy nhất trong %', r.sig;
    end if;
    v_def := pg_get_functiondef(v_oid);
    execute replace(v_def, r.anchor, r.repl);
    insert into public.music_function_patches (signature, original_def, original_md5, patched_md5)
    select r.sig, v_def, r.md5_ok, md5(p.prosrc) from pg_proc p where p.oid = v_oid
    on conflict (signature) do update set original_def = excluded.original_def, original_md5 = excluded.original_md5,
      patched_md5 = excluded.patched_md5, patched_at = now();
  end loop;
end $patch$;

-- Phát hiện lệch: hàm chạy quyền chủ sở hữu có đọc bảng hợp âm mà không có lớp chặn. Phải trả 0 dòng.
create or replace function public.music_unguarded_chord_functions()
returns table (signature text) language sql stable security definer set search_path = '' as $$
  select p.oid::regprocedure::text
    from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.prosecdef
     and p.prosrc ~ 'public\.chord_sheet(s|_versions|_extractions)\M'
     and p.prosrc !~ 'music_(chord|product_access)'
     -- Đã xét: gọi qua hàm đã chặn, hoặc chỉ đụng dữ liệu do chính người gọi vừa tạo.
     and p.proname not in ('chord_sheet_accept_anchors', 'chord_sheet_accept_anchors_publish', 'chord_sheet_contribute_publish',
       'chord_sheet_contribute_publish_band', 'chord_share_card', 'chord_source_rule', 'chord_extraction_complete',
       'chord_extraction_fail')
     and p.proname not like 'music\_%';
$$;

-- ── 5) Sản phẩm người gọi THẤY được (nội bộ) — đúng luật của từng kho gốc ───────────────────
create or replace function public.music_visible_products()
returns table (kind text, product_id uuid, title text, composer text, band_id uuid, archived boolean,
               current_version_id uuid, content_hash text, work_id uuid, hidden boolean)
language sql stable security definer set search_path = '' as $$
  with me as (
    select auth.uid() as uid,
           coalesce(public.chordlib_can('search'), false) as c_search,
           coalesce(public.chordlib_can('review'), false) as c_review,
           coalesce(public.nhipphach_can('library.read'), false) as n_read,
           coalesce(public.nhipphach_can('library.manage'), false) as n_manage,
           public.music_can('manage') as manage
  ), p as (
    select 'musicxml'::text as kind, l.id as product_id, l.title, l.composer, l.band_id,
           l.archived_at is not null as archived, c.version_id as current_version_id, l.content_hash
      from me join public.musicxml_library l on me.uid is not null and public.music_xml_can_see(l.id)
      left join public.music_xml_current c on c.musicxml_id = l.id
     where l.archived_at is null or me.manage
    union all
    select 'chord_sheet', s.id, s.title, s.composer, s.band_id, s.archived_at is not null, s.canonical_version_id, null
      from me join public.chord_sheets s on me.uid is not null and me.c_search
     where (s.archived_at is null or me.c_review) and public.music_chord_can_see(s.id)
       and exists (select 1 from public.chord_sheet_versions v where v.sheet_id = s.id
                    and (v.id = s.canonical_version_id
                         or (v.contributed_by = me.uid and v.review_status in ('private', 'rejected'))
                         or (me.c_review and v.review_status = 'private')))
    union all
    select 'nhipphach', n.id, n.title, n.composer, null, n.archived_at is not null, n.current_version_id, null
      from me join public.nhipphach_scores n on me.uid is not null and me.n_read
     where n.archived_at is null or me.n_manage
  )
  select p.kind, p.product_id, p.title, p.composer, p.band_id, p.archived, p.current_version_id, p.content_hash,
         i.work_id, coalesce(i.hidden_in_catalog, false)
    from p left join public.music_work_items i
      on (p.kind = 'musicxml' and i.musicxml_id = p.product_id)
      or (p.kind = 'chord_sheet' and i.chord_sheet_id = p.product_id)
      or (p.kind = 'nhipphach' and i.nhipphach_score_id = p.product_id);
$$;

create or replace function public.music_require(p_cap text)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.music_can(p_cap) then raise exception 'MUSIC_FORBIDDEN' using errcode = '42501'; end if;
end $$;

create or replace function public.music_require_visible(p_kind text, p_id uuid)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.music_visible_products() v where v.kind = p_kind and v.product_id = p_id) then
    raise exception 'MUSIC_NOT_FOUND' using errcode = 'P0002';
  end if;
end $$;

-- ── 6) Tác phẩm ─────────────────────────────────────────────────────────────────────────────
create or replace function public.music_work_create(p_title text, p_composer text default null,
  p_other_titles text[] default '{}', p_is_test boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform public.music_require('manage');
  insert into public.music_works (title, composer, other_titles, is_test, created_by)
  values (btrim(p_title), nullif(btrim(p_composer), ''), coalesce(p_other_titles, '{}'), coalesce(p_is_test, false), auth.uid())
  returning id into v_id;
  return jsonb_build_object('work_id', v_id, 'revision', 1, 'batch', txid_current());
end $$;

create or replace function public.music_work_update(p_work_id uuid, p_revision integer, p_title text,
  p_composer text default null, p_other_titles text[] default '{}', p_is_test boolean default false, p_archived boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare w public.music_works%rowtype;
begin
  perform public.music_require('manage');
  select * into w from public.music_works x where x.id = p_work_id for update;
  if w.id is null or w.status = 'merged' then raise exception 'MUSIC_NOT_FOUND' using errcode = 'P0002'; end if;
  if w.revision is distinct from p_revision then raise exception 'MUSIC_VERSION_CONFLICT' using errcode = '40001'; end if;
  if p_archived and exists (select 1 from public.music_work_items i where i.work_id = p_work_id) then
    raise exception 'MUSIC_WORK_HAS_ITEMS: tác phẩm còn sản phẩm — chuyển hoặc gỡ trước' using errcode = '23514';
  end if;
  update public.music_works set title = btrim(p_title), composer = nullif(btrim(p_composer), ''),
         other_titles = coalesce(p_other_titles, '{}'), is_test = coalesce(p_is_test, false),
         status = case when p_archived then 'archived' else 'active' end,
         revision = w.revision + 1, updated_at = now()
   where id = p_work_id;
  return jsonb_build_object('work_id', p_work_id, 'revision', w.revision + 1, 'batch', txid_current());
end $$;

-- ── 7) Liên kết ─────────────────────────────────────────────────────────────────────────────
create or replace function public.music_link(p_work_id uuid, p_kind text, p_product_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform public.music_require('manage');
  if p_kind not in ('musicxml', 'chord_sheet', 'nhipphach') or p_kind is null then
    raise exception 'MUSIC_INVALID: loại sản phẩm' using errcode = '22023';
  end if;
  perform public.music_require_visible(p_kind, p_product_id);
  if exists (select 1 from public.music_work_items i
              where case p_kind when 'musicxml' then i.musicxml_id when 'chord_sheet' then i.chord_sheet_id
                    else i.nhipphach_score_id end = p_product_id) then
    raise exception 'MUSIC_ALREADY_LINKED: sản phẩm đã thuộc một tác phẩm — dùng chuyển' using errcode = '23505';
  end if;
  insert into public.music_work_items (work_id, musicxml_id, chord_sheet_id, nhipphach_score_id, linked_by)
  values (p_work_id,
          case when p_kind = 'musicxml' then p_product_id end,
          case when p_kind = 'chord_sheet' then p_product_id end,
          case when p_kind = 'nhipphach' then p_product_id end, auth.uid());
  return jsonb_build_object('work_id', p_work_id, 'batch', txid_current());
end $$;

create or replace function public.music_item_id(p_kind text, p_product_id uuid)
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare v uuid;
begin
  perform public.music_require_visible(p_kind, p_product_id);
  select i.id into v from public.music_work_items i
   where case p_kind when 'musicxml' then i.musicxml_id when 'chord_sheet' then i.chord_sheet_id
         else i.nhipphach_score_id end = p_product_id;
  if v is null then raise exception 'MUSIC_NOT_LINKED' using errcode = 'P0002'; end if;
  return v;
end $$;

create or replace function public.music_move(p_kind text, p_product_id uuid, p_work_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform public.music_require('manage');
  update public.music_work_items set work_id = p_work_id, linked_by = auth.uid(), linked_at = now()
   where id = public.music_item_id(p_kind, p_product_id);
  return jsonb_build_object('work_id', p_work_id, 'batch', txid_current());
end $$;

create or replace function public.music_unlink(p_kind text, p_product_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform public.music_require('manage');
  delete from public.music_work_items where id = public.music_item_id(p_kind, p_product_id);
  return jsonb_build_object('batch', txid_current());
end $$;

create or replace function public.music_set_hidden(p_kind text, p_product_id uuid, p_hidden boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform public.music_require('manage');
  update public.music_work_items set hidden_in_catalog = p_hidden where id = public.music_item_id(p_kind, p_product_id);
  return jsonb_build_object('batch', txid_current());
end $$;

create or replace function public.music_merge(p_source uuid, p_target uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_n integer;
begin
  perform public.music_require('manage');
  if p_source = p_target then raise exception 'MUSIC_INVALID: không gộp tác phẩm vào chính nó' using errcode = '22023'; end if;
  perform 1 from public.music_works w where w.id in (p_source, p_target) order by w.id for update;
  if (select count(*) from public.music_works w where w.id in (p_source, p_target) and w.status = 'active') <> 2 then
    raise exception 'MUSIC_WORK_NOT_ACTIVE: chỉ gộp hai tác phẩm đang hoạt động' using errcode = '23514';
  end if;
  update public.music_work_items set work_id = p_target, linked_by = auth.uid(), linked_at = now() where work_id = p_source;
  get diagnostics v_n = row_count;
  update public.music_works set status = 'merged', merged_into = p_target, revision = revision + 1, updated_at = now()
   where id = p_source;
  return jsonb_build_object('work_id', p_target, 'moved', v_n, 'batch', txid_current());
end $$;

-- Hoàn tác MỘT thao tác (một batch) trên tác phẩm/liên kết/quyết định: chỉ khi dữ liệu vẫn đúng trạng thái
-- thao tác đó để lại. Tác phẩm vừa tạo được lưu kho chứ không xoá.
create or replace function public.music_undo(p_batch bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare e record; v_n integer := 0; i public.music_work_items%rowtype; w public.music_works%rowtype;
begin
  perform public.music_require('manage');
  if p_batch = txid_current() then raise exception 'MUSIC_INVALID' using errcode = '22023'; end if;
  if not exists (select 1 from public.music_events x where x.batch = p_batch and x.entity in ('work', 'item', 'decision')) then
    raise exception 'MUSIC_NOT_FOUND' using errcode = 'P0002';
  end if;
  -- Trạng thái tác phẩm trước, liên kết sau (mở lại nguồn của phép gộp rồi mới trả sản phẩm về).
  for e in select * from public.music_events x where x.batch = p_batch and x.entity = 'work' and x.op = 'UPDATE' order by x.id desc loop
    select * into w from public.music_works where id = (e.after ->> 'id')::uuid for update;
    if w.revision is distinct from (e.after ->> 'revision')::integer then
      raise exception 'MUSIC_UNDO_CONFLICT: tác phẩm đã đổi sau thao tác này' using errcode = '40001';
    end if;
    update public.music_works set title = e.before ->> 'title', composer = e.before ->> 'composer',
      other_titles = array(select jsonb_array_elements_text(e.before -> 'other_titles')),
      status = e.before ->> 'status', merged_into = (e.before ->> 'merged_into')::uuid,
      is_test = (e.before ->> 'is_test')::boolean, revision = w.revision + 1, updated_at = now()
     where id = w.id;
    v_n := v_n + 1;
  end loop;
  for e in select * from public.music_events x where x.batch = p_batch and x.entity = 'item' order by x.id desc loop
    if e.op = 'DELETE' then
      insert into public.music_work_items (id, work_id, musicxml_id, chord_sheet_id, nhipphach_score_id, hidden_in_catalog, linked_by, linked_at)
      values ((e.before ->> 'id')::uuid, (e.before ->> 'work_id')::uuid, (e.before ->> 'musicxml_id')::uuid,
              (e.before ->> 'chord_sheet_id')::uuid, (e.before ->> 'nhipphach_score_id')::uuid,
              (e.before ->> 'hidden_in_catalog')::boolean, auth.uid(), now());
    else
      select * into i from public.music_work_items where id = (e.after ->> 'id')::uuid for update;
      if i.id is null or i.work_id is distinct from (e.after ->> 'work_id')::uuid
         or i.hidden_in_catalog is distinct from (e.after ->> 'hidden_in_catalog')::boolean then
        raise exception 'MUSIC_UNDO_CONFLICT: liên kết đã đổi sau thao tác này' using errcode = '40001';
      end if;
      if e.op = 'INSERT' then
        delete from public.music_work_items where id = i.id;
      else
        update public.music_work_items set work_id = (e.before ->> 'work_id')::uuid,
          hidden_in_catalog = (e.before ->> 'hidden_in_catalog')::boolean, linked_by = auth.uid(), linked_at = now()
         where id = i.id;
      end if;
    end if;
    v_n := v_n + 1;
  end loop;
  for e in select * from public.music_events x where x.batch = p_batch and x.entity = 'decision' order by x.id desc loop
    delete from public.music_match_decisions d
     where e.op <> 'DELETE' and d.a_kind = e.after ->> 'a_kind' and d.a_id = (e.after ->> 'a_id')::uuid
       and d.b_kind = e.after ->> 'b_kind' and d.b_id = (e.after ->> 'b_id')::uuid;
    if e.op <> 'INSERT' then
      insert into public.music_match_decisions
      select (jsonb_populate_record(null::public.music_match_decisions, e.before)).*;
    end if;
    v_n := v_n + 1;
  end loop;
  for e in select * from public.music_events x where x.batch = p_batch and x.entity = 'work' and x.op = 'INSERT' loop
    update public.music_works set status = 'archived', revision = revision + 1, updated_at = now()
     where id = (e.after ->> 'id')::uuid and status = 'active';
    v_n := v_n + 1;
  end loop;
  return jsonb_build_object('undone', v_n, 'batch', txid_current());
end $$;

-- ── 8) Đối chiếu — gợi ý tất định, KHÔNG tự gắn ─────────────────────────────────────────────
create or replace function public.music_base_title(p text)
returns text language sql immutable set search_path = '' as $$
  select btrim(regexp_replace(coalesce(public.chord_fold_vi(p), ''), '( +(moi tu mc|tu mc|moi|mc))+$', ''));
$$;
-- Chỉ để so "3" với "Ba": đổi chữ số viết bằng chữ ở CẢ HAI vế.
create or replace function public.music_number_key(p text)
returns text language sql immutable set search_path = '' as $$
  select regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(p,
    '\mmot\M', '1', 'g'), '\mhai\M', '2', 'g'), '\mba\M', '3', 'g'), '\mbon\M', '4', 'g'), '\mnam\M', '5', 'g');
$$;

create or replace function public.music_suggestions()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  perform public.music_require('manage');
  with p as materialized (
    select x.kind, x.product_id, x.title, x.composer, x.work_id, x.content_hash,
           public.chord_fold_vi(x.title) as tkey, public.music_base_title(x.title) as base,
           coalesce(public.chord_fold_vi(x.composer), '') as ckey
      from public.music_visible_products() x
     where x.kind in ('musicxml', 'chord_sheet') and not x.hidden and not x.archived
  ), pairs as (
    select a.kind a_kind, a.product_id a_id, a.title a_title, a.composer a_composer, a.work_id a_work,
           b.kind b_kind, b.product_id b_id, b.title b_title, b.composer b_composer, b.work_id b_work,
           case
             when a.kind = 'musicxml' and b.kind = 'musicxml' and a.content_hash = b.content_hash then 'same_content'
             when a.ckey <> '' and b.ckey <> '' and a.ckey <> b.ckey
                  and position(a.ckey in b.ckey) = 0 and position(b.ckey in a.ckey) = 0 then 'same_title_different_work'
             when a.base <> b.base or a.ckey = '' or b.ckey = '' or a.ckey <> b.ckey then 'insufficient'
             when a.kind = b.kind then 'new_version'
             else 'same_work'
           end as category
      from p a join p b
        on (a.kind, a.product_id) < (b.kind, b.product_id)
       and public.music_number_key(a.base) = public.music_number_key(b.base)
     where (a.work_id is null or b.work_id is null or a.work_id <> b.work_id)
       and not exists (select 1 from public.music_match_decisions d
                        where d.a_kind = a.kind and d.a_id = a.product_id and d.b_kind = b.kind and d.b_id = b.product_id)
  )
  select jsonb_build_object(
    'pairs', coalesce((select jsonb_agg(to_jsonb(q) order by q.category, q.a_title, q.b_title, q.a_id, q.b_id) from pairs q), '[]'::jsonb),
    'test_data', coalesce((select jsonb_agg(jsonb_build_object('kind', p.kind, 'id', p.product_id, 'title', p.title) order by p.title, p.product_id)
                             from p where p.tkey ~ '\m(test|fixture|e2e)\M'), '[]'::jsonb))
    into v;
  return v;
end $$;

create or replace function public.music_decide(p_a_kind text, p_a_id uuid, p_b_kind text, p_b_id uuid, p_decision text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare k1 text := p_a_kind; i1 uuid := p_a_id; k2 text := p_b_kind; i2 uuid := p_b_id;
begin
  perform public.music_require('manage');
  perform public.music_require_visible(k1, i1);
  perform public.music_require_visible(k2, i2);
  if (k2, i2) < (k1, i1) then k1 := p_b_kind; i1 := p_b_id; k2 := p_a_kind; i2 := p_a_id; end if;
  insert into public.music_match_decisions values (k1, i1, k2, i2, p_decision, auth.uid(), now())
  on conflict on constraint music_match_decisions_pkey
  do update set decision = excluded.decision, decided_by = excluded.decided_by, decided_at = excluded.decided_at;
  return jsonb_build_object('batch', txid_current());
end $$;

create or replace function public.music_unlinked()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.music_require('manage');
  return coalesce((select jsonb_agg(jsonb_build_object('kind', x.kind, 'id', x.product_id, 'title', x.title, 'composer', x.composer)
                                    order by x.title, x.product_id)
                     from public.music_visible_products() x
                    where x.work_id is null and not x.archived and x.kind <> 'nhipphach'), '[]'::jsonb);
end $$;

create or replace function public.music_history(p_work_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.music_require('manage');
  perform public.music_work_get(p_work_id);  -- không thấy tác phẩm thì không xem được lịch sử (kể cả tên)
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', e.id, 'batch', e.batch, 'at', e.at, 'actor', e.actor,
                                        'entity', e.entity, 'op', e.op, 'before', e.before, 'after', e.after) order by e.id)
      from public.music_events e
     where (e.entity = 'work' and coalesce(e.after, e.before) ->> 'id' = p_work_id::text)
        or (e.entity = 'item' and (e.before ->> 'work_id' = p_work_id::text or e.after ->> 'work_id' = p_work_id::text)
            and exists (select 1 from public.music_visible_products() v
                         where v.product_id::text in (coalesce(e.after, e.before) ->> 'musicxml_id',
                               coalesce(e.after, e.before) ->> 'chord_sheet_id', coalesce(e.after, e.before) ->> 'nhipphach_score_id')))
  ), '[]'::jsonb);
end $$;

-- ── 9) Đọc danh mục — chỉ tính trên sản phẩm người gọi thấy được ────────────────────────────
create or replace function public.music_work_search(p_query text default '', p_kinds text[] default null,
  p_limit integer default 50, p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_key text := coalesce(public.chord_fold_vi(coalesce(p_query, '')), ''); v_manage boolean; v jsonb;
begin
  if auth.uid() is null then raise exception 'MUSIC_FORBIDDEN' using errcode = '42501'; end if;
  v_manage := public.music_can('manage');
  with vis as materialized (
    select * from public.music_visible_products() x where not x.hidden and not x.archived
  ), w as (
    select w.id, w.title, w.composer, w.title_key, w.revision, w.is_test,
           count(vis.product_id) filter (where vis.kind = 'musicxml') as n_musicxml,
           count(vis.product_id) filter (where vis.kind = 'chord_sheet') as n_chord,
           count(vis.product_id) filter (where vis.kind = 'nhipphach') as n_working
      from public.music_works w left join vis on vis.work_id = w.id
     where w.status = 'active'
       and (vis.product_id is not null
            or (v_manage and not exists (select 1 from public.music_work_items i where i.work_id = w.id)))
     group by w.id
  ), f as (
    select * from w
     where (p_kinds is null
            or ('musicxml' = any(p_kinds) and n_musicxml > 0)
            or ('chord_sheet' = any(p_kinds) and n_chord > 0))
       and (v_key = '' or position(v_key in w.title_key) > 0
            or position(v_key in coalesce(public.chord_fold_vi(w.composer), '')) > 0
            or exists (select 1 from public.music_works x, unnest(x.other_titles) t where x.id = w.id and position(v_key in public.chord_fold_vi(t)) > 0)
            or exists (select 1 from vis where vis.work_id = w.id
                        and (position(v_key in public.chord_fold_vi(vis.title)) > 0
                             or position(v_key in coalesce(public.chord_fold_vi(vis.composer), '')) > 0)))
  )
  select jsonb_build_object('total', (select count(*) from f), 'items', coalesce((
    select jsonb_agg(jsonb_build_object('work_id', r.id, 'title', r.title, 'composer', r.composer, 'revision', r.revision,
             'is_test', r.is_test, 'musicxml', r.n_musicxml, 'chord_sheet', r.n_chord, 'working', r.n_working)
             order by r.title_key, r.id)
      from (select * from f order by title_key, id
             limit least(greatest(coalesce(p_limit, 50), 1), 200) offset greatest(coalesce(p_offset, 0), 0)) r), '[]'::jsonb))
    into v;
  return v;
end $$;

create or replace function public.music_work_get(p_work_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare w public.music_works%rowtype; v_items jsonb; v_manage boolean; v_hops integer := 0;
begin
  if auth.uid() is null then raise exception 'MUSIC_FORBIDDEN' using errcode = '42501'; end if;
  v_manage := public.music_can('manage');
  select * into w from public.music_works where id = p_work_id;
  while w.status = 'merged' and v_hops < 20 loop
    select * into w from public.music_works where id = w.merged_into;
    v_hops := v_hops + 1;
  end loop;
  select coalesce(jsonb_agg(jsonb_build_object('kind', x.kind, 'id', x.product_id, 'title', x.title, 'composer', x.composer,
           'band_id', x.band_id, 'current_version_id', x.current_version_id, 'content_hash', x.content_hash,
           'hidden', x.hidden, 'archived', x.archived) order by x.kind, x.title, x.product_id), '[]'::jsonb)
    into v_items
    from public.music_visible_products() x
   where x.work_id = w.id and (v_manage or (not x.hidden and not x.archived));
  if w.id is null or (v_items = '[]'::jsonb
        and not (v_manage and not exists (select 1 from public.music_work_items i where i.work_id = w.id))) then
    raise exception 'MUSIC_NOT_FOUND' using errcode = 'P0002';
  end if;
  return jsonb_build_object('work_id', w.id, 'requested_id', p_work_id, 'title', w.title, 'composer', w.composer,
    'other_titles', w.other_titles, 'status', w.status, 'revision', w.revision, 'is_test', w.is_test, 'products', v_items);
end $$;

-- ── 10) Phiên bản MusicXML ──────────────────────────────────────────────────────────────────
create or replace function public.music_xml_version_list(p_musicxml_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.music_require_visible('musicxml', p_musicxml_id);
  return (select jsonb_agg(jsonb_build_object('version_id', v.id, 'version_number', v.version_number,
            'parent_version_id', v.parent_version_id, 'content_hash', v.content_hash, 'size_bytes', v.size_bytes,
            'note', v.note, 'provenance', v.provenance, 'created_at', v.created_at,
            'is_current', coalesce(c.version_id = v.id, false)) order by v.version_number)
          from public.music_xml_versions v left join public.music_xml_current c on c.musicxml_id = v.musicxml_id
         where v.musicxml_id = p_musicxml_id);
end $$;

create or replace function public.music_xml_version_get(p_version_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v public.music_xml_versions%rowtype;
begin
  select * into v from public.music_xml_versions where id = p_version_id;
  if v.id is null or auth.uid() is null or not public.music_xml_can_see(v.musicxml_id) then
    raise exception 'MUSIC_NOT_FOUND' using errcode = 'P0002';
  end if;
  return jsonb_build_object('version_id', v.id, 'musicxml_id', v.musicxml_id, 'version_number', v.version_number,
    'content_hash', v.content_hash, 'size_bytes', v.size_bytes, 'musicxml_text', v.musicxml_text,
    'note', v.note, 'provenance', v.provenance, 'created_at', v.created_at);
end $$;

-- Đặt một phiên bản làm hiện hành (nội bộ; gọi sau khi đã kiểm quyền và khoá dòng kho).
create or replace function public.music_xml_apply(p_musicxml_id uuid, p_version_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v public.music_xml_versions%rowtype;
begin
  select * into v from public.music_xml_versions where id = p_version_id and musicxml_id = p_musicxml_id;
  if v.id is null then raise exception 'MUSIC_NOT_FOUND' using errcode = 'P0002'; end if;
  insert into public.music_xml_current (musicxml_id, version_id, changed_by) values (p_musicxml_id, v.id, auth.uid())
  on conflict (musicxml_id) do update set version_id = excluded.version_id, changed_by = excluded.changed_by, changed_at = now();
  update public.musicxml_library set musicxml_text = v.musicxml_text, content_hash = v.content_hash,
         size_bytes = v.size_bytes, updated_at = now()
   where id = p_musicxml_id;
end $$;

create or replace function public.music_xml_publish(p_musicxml_id uuid, p_base_version_id uuid, p_musicxml_text text,
  p_note text default null, p_provenance jsonb default '{}'::jsonb, p_idempotency_key text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_cur uuid; v_hash text; v_num integer; v_new uuid; v_old public.music_xml_versions%rowtype;
begin
  perform public.music_require('publish');
  perform public.music_require_visible('musicxml', p_musicxml_id);
  perform 1 from public.musicxml_library l where l.id = p_musicxml_id for update;
  if p_musicxml_text is null or ltrim(p_musicxml_text, E' \t\r\n') not like '<%'
     or p_musicxml_text !~ '<score-(partwise|timewise)' or octet_length(p_musicxml_text) > 5 * 1024 * 1024 then
    raise exception 'MUSIC_INVALID: nội dung không phải MusicXML hợp lệ (tối đa 5 MB)' using errcode = '22023';
  end if;
  v_hash := encode(sha256(convert_to(p_musicxml_text, 'UTF8')), 'hex');
  if p_idempotency_key is not null then
    select * into v_old from public.music_xml_versions where musicxml_id = p_musicxml_id and idempotency_key = p_idempotency_key;
    if v_old.id is not null then
      if v_old.content_hash <> v_hash then raise exception 'MUSIC_IDEMPOTENCY_MISMATCH' using errcode = '23505'; end if;
      return jsonb_build_object('version_id', v_old.id, 'version_number', v_old.version_number, 'content_hash', v_hash, 'created', false);
    end if;
  end if;
  select c.version_id into v_cur from public.music_xml_current c where c.musicxml_id = p_musicxml_id;
  if v_cur is distinct from p_base_version_id then
    raise exception 'MUSIC_VERSION_CONFLICT: bản nền đã đổi' using errcode = '40001';
  end if;
  select * into v_old from public.music_xml_versions where id = v_cur;
  if v_old.content_hash = v_hash then
    return jsonb_build_object('version_id', v_old.id, 'version_number', v_old.version_number, 'content_hash', v_hash, 'created', false);
  end if;
  select coalesce(max(version_number), 0) + 1 into v_num from public.music_xml_versions where musicxml_id = p_musicxml_id;
  insert into public.music_xml_versions (musicxml_id, version_number, parent_version_id, musicxml_text, content_hash,
    size_bytes, note, provenance, idempotency_key, created_by)
  values (p_musicxml_id, v_num, v_cur, p_musicxml_text, v_hash, octet_length(p_musicxml_text), nullif(btrim(p_note), ''),
    coalesce(p_provenance, '{}'::jsonb), p_idempotency_key, auth.uid())
  returning id into v_new;
  perform public.music_xml_apply(p_musicxml_id, v_new);
  return jsonb_build_object('version_id', v_new, 'version_number', v_num, 'content_hash', v_hash, 'created', true);
end $$;

create or replace function public.music_xml_set_current(p_musicxml_id uuid, p_version_id uuid, p_expected_current uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_cur uuid;
begin
  perform public.music_require('publish');
  perform public.music_require_visible('musicxml', p_musicxml_id);
  perform 1 from public.musicxml_library l where l.id = p_musicxml_id for update;
  select c.version_id into v_cur from public.music_xml_current c where c.musicxml_id = p_musicxml_id;
  if v_cur is distinct from p_expected_current then
    raise exception 'MUSIC_VERSION_CONFLICT: bản hiện hành đã đổi' using errcode = '40001';
  end if;
  perform public.music_xml_apply(p_musicxml_id, p_version_id);
  return jsonb_build_object('version_id', p_version_id, 'previous_version_id', v_cur);
end $$;

-- "Đưa thành phiên bản của…": sao nội dung hiện hành của sản phẩm nguồn thành phiên bản mới ở sản phẩm đích.
-- Nguồn giữ nguyên id/nội dung, chỉ ẩn khỏi danh mục (nếu đã gắn tác phẩm).
create or replace function public.music_xml_adopt(p_source_id uuid, p_target_id uuid, p_base_version_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_src public.music_xml_versions%rowtype; v_out jsonb;
begin
  perform public.music_require('publish');
  perform public.music_require('manage');
  perform public.music_require_visible('musicxml', p_source_id);
  if p_source_id = p_target_id then raise exception 'MUSIC_INVALID' using errcode = '22023'; end if;
  -- Không chép nội dung đang giới hạn sang sản phẩm khác (tránh mở rộng quyền xem).
  if exists (select 1 from public.music_product_access a where a.musicxml_id = p_source_id) then
    raise exception 'MUSIC_RESTRICTED_SOURCE: sản phẩm nguồn đang giới hạn quyền' using errcode = '42501';
  end if;
  select v.* into v_src from public.music_xml_current c join public.music_xml_versions v on v.id = c.version_id
   where c.musicxml_id = p_source_id;
  v_out := public.music_xml_publish(p_target_id, p_base_version_id, v_src.musicxml_text, null,
             jsonb_build_object('source', 'adopt', 'musicxml_id', p_source_id, 'version_id', v_src.id));
  update public.music_work_items set hidden_in_catalog = true where musicxml_id = p_source_id;
  return v_out;
end $$;

-- ── 11) Thêm sản phẩm có giới hạn + đổi quyền ───────────────────────────────────────────────
-- Tạo và đặt giới hạn trong MỘT transaction (không có khoảng hở). Quyền thêm = đúng quyền kho hiện nay.
create or replace function public.music_xml_create(p_title text, p_composer text, p_original_filename text,
  p_musicxml_text text, p_visibility text default 'system', p_band_id uuid default null, p_work_id uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if auth.uid() is null or not (public.musicxml_library_can_write() or public.teamlab_is_any_music_editor()) then
    raise exception 'MUSIC_FORBIDDEN' using errcode = '42501';
  end if;
  if p_visibility is null or p_visibility not in ('system', 'band', 'private') then
    raise exception 'MUSIC_INVALID: phạm vi' using errcode = '22023';
  end if;
  if p_visibility = 'band' and (p_band_id is null
       or not (public.music_is_admin() or public.teamlab_is_band_editor(p_band_id))) then
    raise exception 'MUSIC_FORBIDDEN: Band' using errcode = '42501';
  end if;
  if p_musicxml_text is null or p_musicxml_text !~ '<score-(partwise|timewise)' then
    raise exception 'MUSIC_INVALID: nội dung không phải MusicXML' using errcode = '22023';
  end if;
  insert into public.musicxml_library (title, composer, original_filename, musicxml_text, content_hash, size_bytes, created_by, band_id)
  values (btrim(p_title), nullif(btrim(p_composer), ''), p_original_filename, p_musicxml_text,
          encode(sha256(convert_to(p_musicxml_text, 'UTF8')), 'hex'), octet_length(p_musicxml_text), auth.uid(), p_band_id)
  returning id into v_id;
  if p_visibility <> 'system' then
    insert into public.music_product_access (musicxml_id, visibility, band_id, owner_id, set_by)
    values (v_id, p_visibility, p_band_id, auth.uid(), auth.uid());
  end if;
  if p_work_id is not null then perform public.music_link(p_work_id, 'musicxml', v_id); end if;
  return jsonb_build_object('musicxml_id', v_id);
end $$;

-- Bài hợp âm mới có giới hạn: tạo (đúng quyền đóng góp hiện nay) và đặt giới hạn trong MỘT transaction.
create or replace function public.music_chord_create(p_text text, p_title text, p_composer text, p_meter jsonb,
  p_suggested_bpm integer, p_visibility text, p_band_id uuid default null, p_work_id uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v jsonb; v_sheet uuid;
begin
  if p_visibility is null or p_visibility not in ('band', 'private') then
    raise exception 'MUSIC_INVALID: phạm vi (bài chung dùng màn đóng góp hiện có)' using errcode = '22023';
  end if;
  if p_visibility = 'band' and (p_band_id is null
       or not (public.music_is_admin() or public.teamlab_is_band_editor(p_band_id))) then
    raise exception 'MUSIC_FORBIDDEN: Band' using errcode = '42501';
  end if;
  v := public.chord_sheet_contribute(p_text, p_title, p_composer, p_meter, p_suggested_bpm);
  if (v ->> 'duplicate')::boolean then
    raise exception 'MUSIC_INVALID: trùng bài đã có — không đổi quyền của bài cũ bằng cách này' using errcode = '22023';
  end if;
  v_sheet := (v ->> 'sheet_id')::uuid;
  update public.chord_sheets set band_id = p_band_id where id = v_sheet and p_band_id is not null;
  insert into public.music_product_access (chord_sheet_id, visibility, band_id, owner_id, set_by)
  values (v_sheet, p_visibility, p_band_id, auth.uid(), auth.uid());
  if p_work_id is not null then perform public.music_link(p_work_id, 'chord_sheet', v_sheet); end if;
  return v;
end $$;

-- Đổi phạm vi của sản phẩm ĐÃ CÓ: chỉ admin. Dữ liệu cũ không tự bị đổi quyền.
create or replace function public.music_set_visibility(p_kind text, p_product_id uuid, p_visibility text, p_band_id uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_owner uuid; v_xml uuid; v_chord uuid;
begin
  if not public.music_is_admin() then raise exception 'MUSIC_FORBIDDEN' using errcode = '42501'; end if;
  if p_kind is null or p_kind not in ('musicxml', 'chord_sheet') then
    raise exception 'MUSIC_INVALID: loại sản phẩm' using errcode = '22023';
  end if;
  if p_visibility is null or p_visibility not in ('system', 'band', 'private') or (p_visibility = 'band' and p_band_id is null) then
    raise exception 'MUSIC_INVALID: phạm vi' using errcode = '22023';
  end if;
  if p_kind = 'musicxml' then
    v_xml := p_product_id;
    select l.created_by into v_owner from public.musicxml_library l where l.id = p_product_id for update;
  else
    v_chord := p_product_id;
    select s.created_by into v_owner from public.chord_sheets s where s.id = p_product_id for update;
  end if;
  if v_owner is null then raise exception 'MUSIC_NOT_FOUND' using errcode = 'P0002'; end if;
  delete from public.music_product_access where musicxml_id = v_xml or chord_sheet_id = v_chord;
  if p_visibility <> 'system' then
    insert into public.music_product_access (musicxml_id, chord_sheet_id, visibility, band_id, owner_id, set_by)
    values (v_xml, v_chord, p_visibility, p_band_id, v_owner, auth.uid());
  end if;
  return jsonb_build_object('batch', txid_current());
end $$;

create or replace function public.my_music_caps()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('manage', public.music_can('manage'), 'publish', public.music_can('publish'),
                            'admin', public.music_is_admin());
$$;

-- ── 12) RLS + quyền ─────────────────────────────────────────────────────────────────────────
alter table public.music_works enable row level security;
alter table public.music_work_items enable row level security;
alter table public.music_xml_versions enable row level security;
alter table public.music_xml_current enable row level security;
alter table public.music_product_access enable row level security;
alter table public.music_events enable row level security;
alter table public.music_match_decisions enable row level security;
alter table public.music_function_patches enable row level security;
revoke all on public.music_function_patches from public, anon, authenticated;
revoke all on public.music_works, public.music_work_items, public.music_xml_versions, public.music_xml_current,
  public.music_product_access, public.music_events, public.music_match_decisions from public, anon, authenticated;
grant select on public.music_works, public.music_work_items, public.music_xml_versions, public.music_xml_current,
  public.music_product_access, public.music_events, public.music_match_decisions to service_role;

-- Supabase mặc định cấp EXECUTE cho anon/authenticated: thu hết rồi cấp đúng danh sách.
do $grants$
declare f record;
  api constant text[] := array['music_work_create', 'music_work_update', 'music_link', 'music_move', 'music_unlink',
    'music_set_hidden', 'music_merge', 'music_undo', 'music_suggestions', 'music_decide', 'music_unlinked', 'music_history',
    'music_work_search', 'music_work_get', 'music_xml_version_list', 'music_xml_version_get', 'music_xml_publish',
    'music_xml_set_current', 'music_xml_adopt', 'music_xml_create', 'music_set_visibility', 'my_music_caps',
    'music_chord_create', 'music_xml_can_see', 'music_chord_file_ok'];  -- hai hàm cuối: policy chạy bằng vai người gọi
begin
  for f in select p.oid::regprocedure::text as sig, p.proname from pg_proc p
            where p.pronamespace = 'public'::regnamespace and (p.proname like 'music\_%' or p.proname = 'my_music_caps')
              and p.proname not like 'musicxml\_library\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.proname = any(api) then execute format('grant execute on function %s to authenticated', f.sig); end if;
    execute format('comment on function %s is %L', f.sig, 'music_library_v1');
  end loop;
end $grants$;

notify pgrst, 'reload schema';
