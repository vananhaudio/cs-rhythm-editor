-- ═══════════════════════════════════════════════════════════════════════════
-- SUBMISSION MEDIA V1 — Nộp bài bằng ẢNH và GHI ÂM / TỆP ÂM THANH (đợt 2 «nộp bài dùng chung»).
-- Thiết kế: docs/THIET-KE-NOP-BAI-DUNG-CHUNG.md mục 3.2 (Owner duyệt 15/12/2026). Rollback: db/submission_media_v1_rollback.sql.
-- Preflight/postflight (read-only): db/submission_media_v1_{preflight,postflight}.sql.
-- Test (cluster PostgreSQL tạm, KHÔNG production): scripts/test-submission-media-db.sh.
--
-- THUẦN BỔ SUNG: 1 kho riêng tư + 3 bảng + 5 RPC + luật ghi kho. KHÔNG thay hàm/bảng nào đang chạy.
--   → lt_submit_checkpoint, lt_detail, lt_respond, lsp_try_complete, class_learning_state GIỮ NGUYÊN (md5 không đổi).
--   RPC nộp có tệp (lt_submit_media) GỌI LẠI lt_submit_checkpoint trong cùng giao dịch → mọi luật cũ (quyền lớp, buổi mở/khoá,
--   Thầy không nộp được, thread bị ẩn, visibility) áp dụng nguyên vẹn; chỉ thêm kiểm tệp + gắn tệp vào lượt nộp.
--
-- Quy tắc:
--   • Kho `submissions` RIÊNG TƯ (không URL công khai), đường dẫn {uid}/{request_id}/{0-9}.{đuôi}. Xem bằng đường dẫn ký có hạn.
--   • Trình duyệt tải tệp lên TRƯỚC, rồi gọi lt_submit_media. Máy chủ kiểm: tệp có thật trong kho, đúng chủ, đúng loại/đuôi/dung lượng,
--     thư mục không có tệp lạ. Tối đa 5 ảnh + 1 âm thanh mỗi lần nộp; ảnh ≤ 10 MB, âm thanh ≤ 20 MB và ≤ 5 phút.
--   • Bài trả phải khai accepts có 'image' / 'audio' (và, trong giai đoạn chuyển, kèm 'text' để app cũ vẫn nộp được chữ).
--   • KHÔNG NỘP TRÙNG: mỗi lần nộp mang p_request_id do máy học sinh tạo (cũng là tên thư mục tệp). Gọi lại cùng mã (mạng đứt,
--     bấm đúp, đổi máy) trả đúng lượt đã lưu, không tạo lượt/tệp thừa. Lỗi xảy ra trước khi ghi → không có gì bị tạo.
--   • Người xem tệp: chính chủ · Thầy (is_teacher) · thành viên CÙNG LỚP khi bài ở chế độ 'class' và chưa bị ẩn. Bài 'private' = chỉ Thầy.
--   • Tệp đã nộp là bằng chứng: không xoá/ghi đè qua ứng dụng. Ngoại lệ DUY NHẤT: chủ tài khoản gọi submissions_prepare_account_deletion()
--     (ngay trước khi xoá tài khoản) thì xoá được tệp của mình, để không để lại tệp mồ côi (kho ứng dụng yêu cầu).
--   • Tạo policy storage KHOÁ auth.users + storage trong lúc chạy → chạy giờ vắng, lock_timeout 5s, thử lại nếu lỗi khoá.
-- Idempotent. CHẠY bằng scripts/prod-db.py (prod-db sở hữu transaction — file KHÔNG có begin/commit).
-- ═══════════════════════════════════════════════════════════════════════════
set local lock_timeout = '5s';

-- ── 0) Cổng: đủ hàm/bảng phụ thuộc ─────────────────────────────────────────────────────────
do $gate$
declare k text; drift text[] := '{}';
begin
  foreach k in array array['is_teacher', 'cl_session_checkpoints', 'lt_submit_checkpoint', 'lt_can_view', 'social_class_is_member'] loop
    if not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = k) then
      drift := drift || format('thiếu hàm %s', k);
    end if;
  end loop;
  foreach k in array array['learning_threads', 'learning_thread_events'] loop
    if to_regclass('public.' || k) is null then drift := drift || format('thiếu bảng %s', k); end if;
  end loop;
  if to_regclass('storage.objects') is null or to_regclass('storage.buckets') is null then drift := drift || 'thiếu schema storage'::text; end if;
  if to_regclass('storage.objects') is not null and not has_table_privilege(current_user, 'storage.objects', 'TRIGGER') then
    drift := drift || format('%s không có quyền TRIGGER trên storage.objects', current_user);
  end if;
  if cardinality(drift) > 0 then raise exception 'DỪNG — production khác repo: %', array_to_string(drift, '; '); end if;
end $gate$;

-- ── 1) Bảng ─────────────────────────────────────────────────────────────────────────────────
-- Mỗi tệp đính kèm của MỘT lượt nộp (event). Chỉ thêm; xoá chỉ theo cascade (xoá tài khoản / xoá thread).
create table if not exists public.learning_attachments (
  id            uuid primary key default gen_random_uuid(),
  thread_id     uuid not null references public.learning_threads(id) on delete cascade,
  event_id      uuid not null references public.learning_thread_events(id) on delete cascade,
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  request_id    uuid not null,
  position      int  not null check (position between 0 and 9),
  kind          text not null check (kind in ('image', 'audio', 'video')),      -- video: dành cho đợt sau, RPC hiện chưa nhận
  mime          text not null,
  size_bytes    int  not null check (size_bytes between 1 and 20971520),
  duration_ms   int  check (duration_ms is null or duration_ms between 0 and 305000),
  width         int  check (width is null or width between 1 and 20000),
  height        int  check (height is null or height between 1 and 20000),
  sha256        text check (sha256 is null or sha256 ~ '^[0-9a-f]{64}$'),
  path          text not null unique,
  created_at    timestamptz not null default clock_timestamp(),
  unique (event_id, position)
);
create index if not exists learning_attachments_thread_idx on public.learning_attachments (thread_id, event_id, position);
create index if not exists learning_attachments_owner_idx on public.learning_attachments (owner_user_id, request_id);

-- Sổ chống nộp trùng: (người học, request_id) → lượt nộp đã tạo.
create table if not exists public.learning_media_submissions (
  learner_user_id uuid not null references auth.users(id) on delete cascade,
  request_id      uuid not null,
  thread_id       uuid not null references public.learning_threads(id) on delete cascade,
  event_id        uuid not null references public.learning_thread_events(id) on delete cascade,
  file_count      int  not null check (file_count between 1 and 10),
  created_at      timestamptz not null default clock_timestamp(),
  primary key (learner_user_id, request_id)
);

-- Cờ «đang xoá tài khoản»: cho phép chủ xoá tệp đã nộp của chính mình (xem đầu file).
create table if not exists public.learning_media_release (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default clock_timestamp()
);

alter table public.learning_attachments        enable row level security;   -- không policy, không grant: chỉ qua RPC
alter table public.learning_media_submissions  enable row level security;
alter table public.learning_media_release      enable row level security;
revoke all on table public.learning_attachments, public.learning_media_submissions, public.learning_media_release from public, anon, authenticated;

-- ── 2) Chuẩn tệp: đuôi ↔ mime ↔ loại ──────────────────────────────────────────────────────
create or replace function public.sub_ext_kind(p_ext text)
returns text language sql immutable set search_path = '' as $$
  select case lower(p_ext)
    when 'jpg' then 'image' when 'jpeg' then 'image' when 'png' then 'image' when 'webp' then 'image'
    when 'm4a' then 'audio' when 'mp4' then 'audio' when 'mp3' then 'audio' when 'aac' then 'audio'
    when 'wav' then 'audio' when 'webm' then 'audio' when 'ogg' then 'audio' end $$;

create or replace function public.sub_mime_ok(p_ext text, p_mime text)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(case lower(p_ext)
    when 'jpg' then p_mime = 'image/jpeg' when 'jpeg' then p_mime = 'image/jpeg'
    when 'png' then p_mime = 'image/png' when 'webp' then p_mime = 'image/webp'
    when 'm4a' then p_mime in ('audio/mp4', 'audio/x-m4a', 'audio/m4a') when 'mp4' then p_mime = 'audio/mp4'
    when 'mp3' then p_mime in ('audio/mpeg', 'audio/mp3') when 'aac' then p_mime in ('audio/aac', 'audio/x-aac')
    when 'wav' then p_mime in ('audio/wav', 'audio/x-wav', 'audio/wave') when 'webm' then p_mime = 'audio/webm'
    when 'ogg' then p_mime = 'audio/ogg' end, false) $$;

-- ── 3) Kho riêng tư ─────────────────────────────────────────────────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('submissions', 'submissions', false, 20971520,                                   -- 20 MB / tệp
        array['image/jpeg', 'image/png', 'image/webp',
              'audio/mp4', 'audio/x-m4a', 'audio/m4a', 'audio/mpeg', 'audio/mp3', 'audio/aac', 'audio/x-aac',
              'audio/wav', 'audio/x-wav', 'audio/wave', 'audio/webm', 'audio/ogg'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- LUẬT GHI của kho — MỘT nguồn duy nhất cho policy (lượt THỬ của Storage API) và trigger (lượt GHI THẬT). NULL = cho phép; chuỗi = lý do từ chối.
--   • Tên đúng khuôn {uid}/{request_id}/{0-9}.{đuôi hợp lệ}.
--   • Khoá tư vấn theo uid → các lượt ghi của cùng một người xếp hàng.
--   • Thư mục request đã nộp → không thêm; xoá chỉ khi chủ đã gọi submissions_prepare_account_deletion().
--   • Tải lên: tối đa 6 tệp mỗi thư mục request; tối đa 30 tệp CHƯA gắn lượt nộp mỗi người (chống rác).
create or replace function public.sub_file_rule(p_uid uuid, p_name text, p_op text)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare v_req uuid; v_n integer; v_submitted boolean;
begin
  if p_uid is null or p_name is null or p_op is null or p_op not in ('insert', 'delete')
     or p_name !~ ('^' || p_uid::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9]\.(jpg|jpeg|png|webp|m4a|mp4|mp3|aac|wav|webm|ogg)$') then
    return 'đường dẫn phải là {uid}/{request_id}/{0-9}.{jpg|jpeg|png|webp|m4a|mp4|mp3|aac|wav|webm|ogg}';
  end if;
  v_req := split_part(p_name, '/', 2)::uuid;
  perform pg_advisory_xact_lock(hashtextextended('submissions:' || p_uid::text, 0));
  v_submitted := exists (select 1 from public.learning_media_submissions s where s.learner_user_id = p_uid and s.request_id = v_req);
  if p_op = 'delete' then
    if v_submitted and not exists (select 1 from public.learning_media_release r where r.user_id = p_uid) then
      return 'tệp đã nộp là bằng chứng — không xoá được';
    end if;
    return null;
  end if;
  if v_submitted then return 'lượt nộp đã ghi — không thêm tệp được nữa'; end if;
  select count(*) into v_n from storage.objects o where o.bucket_id = 'submissions' and o.name like p_uid::text || '/' || v_req::text || '/%';
  if v_n >= 6 then return 'một lần nộp tối đa 6 tệp'; end if;
  select count(*) into v_n from storage.objects o
   where o.bucket_id = 'submissions' and o.name like p_uid::text || '/%'
     and not exists (select 1 from public.learning_media_submissions s where s.learner_user_id = p_uid and s.request_id::text = split_part(o.name, '/', 2));
  if v_n >= 30 then return 'đã có 30 tệp chưa nộp — nộp bài hoặc xoá bớt'; end if;
  return null;
end $$;

create or replace function public.sub_file_can_write(p_name text, p_op text)
returns boolean language sql volatile security definer set search_path = '' cost 1000 as $$
  select public.sub_file_rule(auth.uid(), p_name, p_op) is null;
$$;

-- Ai đọc được tệp: chính chủ (thư mục của mình) · Thầy · thành viên CÙNG LỚP khi bài ở chế độ 'class', chưa bị ẩn.
create or replace function public.sub_file_can_read(p_name text)
returns boolean language sql stable security definer set search_path = '' cost 1000 as $$
  select auth.uid() is not null and (
    (storage.foldername(p_name))[1] = auth.uid()::text
    or exists (
      select 1 from public.learning_attachments a
        join public.learning_threads t on t.id = a.thread_id
        join public.learning_thread_events e on e.id = a.event_id
       where a.path = p_name
         and (public.is_teacher()
              or (t.visibility = 'class' and t.hidden_at is null and e.hidden_at is null and t.class_schedule_id is not null
                  and public.social_class_is_member(t.class_schedule_id, auth.uid())))));
$$;

-- Trigger N1 — lượt GHI THẬT (Storage ghi dòng bằng superuser, không qua RLS): ép lại luật trong chính transaction ghi dòng.
create or replace function public.sub_file_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_uid uuid; v_owner text; v_reason text;
begin
  if tg_op = 'UPDATE' then
    if new.bucket_id is not distinct from old.bucket_id and new.name is not distinct from old.name then return new; end if;
    if old.bucket_id = 'submissions' then raise exception 'SUBMISSIONS: tệp không đổi tên / không dời được' using errcode = '42501'; end if;
  end if;
  if new.bucket_id is distinct from 'submissions' then return new; end if;
  if coalesce(new.name, '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/' then
    raise exception 'SUBMISSIONS: đường dẫn phải là {uid}/{request_id}/{0-9}.{đuôi}' using errcode = '42501';
  end if;
  v_uid := split_part(new.name, '/', 1)::uuid;
  v_owner := coalesce(to_jsonb(new) ->> 'owner_id', to_jsonb(new) ->> 'owner');
  if v_owner is not null and v_owner <> v_uid::text then raise exception 'SUBMISSIONS: chủ tệp không khớp thư mục' using errcode = '42501'; end if;
  v_reason := public.sub_file_rule(v_uid, new.name, 'insert');
  if v_reason is not null then raise exception 'SUBMISSIONS: %', v_reason using errcode = '42501'; end if;
  return new;
end $$;
drop trigger if exists sub_file_guard_trg on storage.objects;
create trigger sub_file_guard_trg before insert or update of bucket_id, name on storage.objects
  for each row execute function public.sub_file_guard();

drop policy if exists "submissions read"   on storage.objects;
drop policy if exists "submissions insert" on storage.objects;
drop policy if exists "submissions delete" on storage.objects;
create policy "submissions read" on storage.objects for select to authenticated
  using (bucket_id = 'submissions' and public.sub_file_can_read(name));
create policy "submissions insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'submissions' and not public.is_teacher() and public.sub_file_can_write(name, 'insert'));
create policy "submissions delete" on storage.objects for delete to authenticated
  using (bucket_id = 'submissions' and public.sub_file_can_write(name, 'delete'));

-- ── 4) RPC ──────────────────────────────────────────────────────────────────────────────────
-- 4a) NỘP BÀI CÓ TỆP. p_files: [{path, kind, mime, size_bytes, duration_ms?, width?, height?, sha256?}] (1–6 tệp: ≤ 5 ảnh + ≤ 1 âm thanh).
create or replace function public.lt_submit_media(
  p_class         uuid,
  p_session_no    int,
  p_checkpoint_id text,
  p_body          text,
  p_files         jsonb,
  p_request_id    uuid,
  p_visibility    text default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_files jsonb := coalesce(p_files, '[]'::jsonb);
  v_cp record;
  v_f jsonb; v_i int := 0;
  v_images int := 0; v_audios int := 0;
  v_path text; v_ext text; v_kind text; v_mime text; v_size bigint; v_dur int; v_meta jsonb;
  v_paths text[] := '{}'; v_pos int;
  v_body text := btrim(coalesce(p_body, ''));
  v_thread uuid; v_event uuid; v_prev record; v_label text;
begin
  if v_uid is null then raise exception 'LT_NOT_AUTHENTICATED' using errcode = '42501'; end if;
  if p_request_id is null then raise exception 'LT_BAD_REQUEST' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('submissions:' || v_uid::text, 0));

  -- Gọi lại cùng request_id → trả lượt đã lưu (không tạo thừa).
  select * into v_prev from public.learning_media_submissions s where s.learner_user_id = v_uid and s.request_id = p_request_id;
  if found then
    return jsonb_build_object('thread_id', v_prev.thread_id, 'event_id', v_prev.event_id, 'file_count', v_prev.file_count, 'duplicate', true);
  end if;

  if jsonb_typeof(v_files) <> 'array' or jsonb_array_length(v_files) not between 1 and 6 then
    raise exception 'LT_MEDIA_COUNT' using errcode = '22023';
  end if;
  -- Hình dạng + loại + dung lượng từng tệp (chưa đụng dữ liệu).
  for v_f in select value from jsonb_array_elements(v_files) loop
    v_i := v_i + 1;
    if jsonb_typeof(v_f) <> 'object' or (v_f - 'path' - 'kind' - 'mime' - 'size_bytes' - 'duration_ms' - 'width' - 'height' - 'sha256') <> '{}'::jsonb
       or jsonb_typeof(v_f -> 'path') <> 'string' or jsonb_typeof(v_f -> 'mime') <> 'string' or jsonb_typeof(v_f -> 'kind') <> 'string'
       or jsonb_typeof(v_f -> 'size_bytes') <> 'number' then
      raise exception 'LT_MEDIA_INVALID' using errcode = '22023';
    end if;
    v_path := v_f ->> 'path'; v_kind := v_f ->> 'kind'; v_mime := v_f ->> 'mime';
    if v_path !~ ('^' || v_uid::text || '/' || p_request_id::text || '/[0-9]\.(jpg|jpeg|png|webp|m4a|mp4|mp3|aac|wav|webm|ogg)$') then
      raise exception 'LT_MEDIA_PATH' using errcode = '22023';
    end if;
    v_ext := substring(v_path from '\.([a-z0-9]+)$');
    if public.sub_ext_kind(v_ext) is distinct from v_kind or v_kind not in ('image', 'audio') or not public.sub_mime_ok(v_ext, v_mime) then
      raise exception 'LT_MEDIA_TYPE' using errcode = '22023';
    end if;
    if v_path = any (v_paths) then raise exception 'LT_MEDIA_INVALID' using errcode = '22023'; end if;
    v_paths := v_paths || v_path;
    if (v_f ->> 'size_bytes') !~ '^[1-9][0-9]{0,8}$' then raise exception 'LT_MEDIA_SIZE' using errcode = '22023'; end if;
    v_size := (v_f ->> 'size_bytes')::bigint;
    if v_size > (select case when v_kind = 'image' then 10485760 else 20971520 end) then raise exception 'LT_MEDIA_SIZE' using errcode = '22023'; end if;
    if v_f ? 'duration_ms' and v_f -> 'duration_ms' <> 'null'::jsonb then
      if jsonb_typeof(v_f -> 'duration_ms') <> 'number' or (v_f ->> 'duration_ms') !~ '^[0-9]{1,6}$' or (v_f ->> 'duration_ms')::int > 305000 then
        raise exception 'LT_MEDIA_DURATION' using errcode = '22023';
      end if;
    end if;
    if v_f ? 'sha256' and v_f -> 'sha256' <> 'null'::jsonb and (jsonb_typeof(v_f -> 'sha256') <> 'string' or (v_f ->> 'sha256') !~ '^[0-9a-f]{64}$') then
      raise exception 'LT_MEDIA_INVALID' using errcode = '22023';
    end if;
    foreach v_label in array array['width', 'height'] loop
      if v_f ? v_label and v_f -> v_label <> 'null'::jsonb and (jsonb_typeof(v_f -> v_label) <> 'number' or (v_f ->> v_label) !~ '^[1-9][0-9]{0,4}$') then
        raise exception 'LT_MEDIA_INVALID' using errcode = '22023';
      end if;
    end loop;
    if v_kind = 'image' then v_images := v_images + 1; else v_audios := v_audios + 1; end if;
  end loop;
  if v_images > 5 or v_audios > 1 then raise exception 'LT_MEDIA_COUNT' using errcode = '22023'; end if;

  -- Bài trả có nhận loại tệp này không (đọc đúng blocks canonical).
  select * into v_cp from public.cl_session_checkpoints(p_class, p_session_no) cp where cp.id = p_checkpoint_id order by cp.ord limit 1;
  if not found then raise exception 'LT_CHECKPOINT_NOT_FOUND' using errcode = '22023'; end if;
  if (v_images > 0 and not ('image' = any (v_cp.accepts))) or (v_audios > 0 and not ('audio' = any (v_cp.accepts))) then
    raise exception 'LT_MEDIA_NOT_ACCEPTED' using errcode = '22023';
  end if;

  -- Lời nhắn mặc định khi chỉ có tệp (app cũ vẫn hiện được dòng này).
  if v_body = '' then
    v_body := 'Đã gửi ' || concat_ws(' và ',
      case when v_images > 0 then v_images::text || ' ảnh' end,
      case when v_audios > 0 then '1 bản ghi âm' end);
  end if;

  -- Toàn bộ luật cũ (quyền lớp, buổi mở, Thầy không nộp, thread bị ẩn, visibility…) chạy trong hàm gốc, cùng giao dịch này.
  v_thread := public.lt_submit_checkpoint(p_class, p_session_no, p_checkpoint_id, v_body, null, null, null, p_visibility);
  select e.id into v_event from public.learning_thread_events e
   where e.thread_id = v_thread and e.author_user_id = v_uid and e.kind = 'submission' order by e.seq desc limit 1;
  if v_event is null then raise exception 'LT_NOT_FOUND' using errcode = '22023'; end if;

  -- Tệp phải ĐÃ nằm trong kho, khớp mime/size, và thư mục không có tệp lạ.
  v_pos := 0;
  for v_f in select value from jsonb_array_elements(v_files) loop
    v_path := v_f ->> 'path'; v_kind := v_f ->> 'kind'; v_mime := v_f ->> 'mime'; v_size := (v_f ->> 'size_bytes')::bigint;
    select o.metadata into v_meta from storage.objects o where o.bucket_id = 'submissions' and o.name = v_path;
    if not found then raise exception 'LT_MEDIA_MISSING' using errcode = '22023'; end if;
    if (v_meta ? 'mimetype' and (v_meta ->> 'mimetype') <> v_mime) or (v_meta ? 'size' and (v_meta ->> 'size') <> v_size::text) then
      raise exception 'LT_MEDIA_MISMATCH' using errcode = '22023';
    end if;
    insert into public.learning_attachments (thread_id, event_id, owner_user_id, request_id, position, kind, mime, size_bytes, duration_ms, width, height, sha256, path)
    values (v_thread, v_event, v_uid, p_request_id, v_pos, v_kind, v_mime, v_size::int,
            nullif(v_f ->> 'duration_ms', 'null')::int, nullif(v_f ->> 'width', 'null')::int, nullif(v_f ->> 'height', 'null')::int,
            nullif(v_f ->> 'sha256', 'null'), v_path);
    v_pos := v_pos + 1;
  end loop;
  if (select count(*) from storage.objects o where o.bucket_id = 'submissions' and o.name like v_uid::text || '/' || p_request_id::text || '/%')
     <> jsonb_array_length(v_files) then
    raise exception 'LT_MEDIA_STRAY' using errcode = '22023';
  end if;

  insert into public.learning_media_submissions (learner_user_id, request_id, thread_id, event_id, file_count)
  values (v_uid, p_request_id, v_thread, v_event, jsonb_array_length(v_files));
  return jsonb_build_object('thread_id', v_thread, 'event_id', v_event, 'file_count', jsonb_array_length(v_files), 'duplicate', false);
end $$;

-- 4b) Tệp của một cuộc trao đổi (cùng quyền xem với lt_detail; lượt bị ẩn chỉ Thầy thấy).
create or replace function public.lt_attachments(p_thread_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_thread public.learning_threads%rowtype; v_teacher boolean := public.is_teacher();
begin
  select * into v_thread from public.learning_threads where id = p_thread_id;
  if not found or not (
       public.lt_can_view(v_thread.learner_user_id, v_thread.visibility, v_thread.hidden_at)
       or (v_thread.visibility = 'class' and v_thread.hidden_at is null and v_thread.class_schedule_id is not null
           and public.social_class_is_member(v_thread.class_schedule_id, auth.uid()))) then
    raise exception 'LT_NOT_FOUND' using errcode = '22023';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', a.id, 'event_id', a.event_id, 'position', a.position, 'kind', a.kind, 'mime', a.mime, 'size_bytes', a.size_bytes,
      'duration_ms', a.duration_ms, 'width', a.width, 'height', a.height, 'path', a.path) order by e.seq, a.position)
      from public.learning_attachments a join public.learning_thread_events e on e.id = a.event_id
     where a.thread_id = v_thread.id and (e.hidden_at is null or v_teacher)), '[]'::jsonb);
end $$;

-- 4c) Bước cuối khi xoá tài khoản (xem đầu file): mở khoá xoá tệp đã nộp của CHÍNH người gọi.
create or replace function public.submissions_prepare_account_deletion()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'LT_NOT_AUTHENTICATED' using errcode = '42501'; end if;
  insert into public.learning_media_release (user_id) values (v_uid) on conflict do nothing;
  return jsonb_build_object('ok', true);
end $$;

-- 4d) Hủy bước 4c (chưa xoá tài khoản nữa).
create or replace function public.submissions_cancel_account_deletion()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'LT_NOT_AUTHENTICATED' using errcode = '42501'; end if;
  delete from public.learning_media_release where user_id = v_uid;
  return jsonb_build_object('ok', true);
end $$;

-- ── 5) Quyền gọi hàm ────────────────────────────────────────────────────────────────────────
revoke all on function public.sub_ext_kind(text), public.sub_mime_ok(text, text), public.sub_file_rule(uuid, text, text), public.sub_file_guard() from public, anon, authenticated;
revoke all on function public.sub_file_can_write(text, text), public.sub_file_can_read(text) from public, anon;
grant execute on function public.sub_file_can_write(text, text), public.sub_file_can_read(text) to authenticated;
revoke all on function public.lt_submit_media(uuid, int, text, text, jsonb, uuid, text),
                       public.lt_attachments(uuid), public.submissions_prepare_account_deletion(), public.submissions_cancel_account_deletion() from public, anon;
grant execute on function public.lt_submit_media(uuid, int, text, text, jsonb, uuid, text),
                          public.lt_attachments(uuid), public.submissions_prepare_account_deletion(), public.submissions_cancel_account_deletion() to authenticated;

comment on table public.learning_attachments is 'submission_media_v1: tệp đính kèm của lượt nộp (ảnh / âm thanh); kho riêng tư submissions';
comment on table public.learning_media_submissions is 'submission_media_v1: sổ chống nộp trùng (người học, request_id)';
comment on function public.lt_submit_media(uuid, int, text, text, jsonb, uuid, text) is 'submission_media_v1: nộp bài có tệp (gọi lt_submit_checkpoint trong cùng giao dịch)';
comment on function public.lt_attachments(uuid) is 'submission_media_v1: tệp của một cuộc trao đổi';
notify pgrst, 'reload schema';
