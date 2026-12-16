-- ═══ TEST SUBMISSION MEDIA V1 — cluster PostgreSQL TẠM (scripts/test-submission-media-db.sh). Dữ liệu GIẢ, không phải đáp án giáo trình thật. ═══
-- Nạp SAU: fixture + P1 + P2 + Lớp học V1 + Feed V1 + class_checkpoints_fixture(+_data) + checkpoints V1 + quiz V1 + unlock policy
--          + stub lesson_session_released + submission_media_v1_setup.
-- A, B: SOLO01.TH01 (có quyền giáo trình) · C: SOLO01.TH02 · T: thầy · N: ngoài Class
\set ON_ERROR_STOP on
do $$ begin
  if exists (select 1 from auth.users where email not like '%@test.local') then raise exception 'DỪNG: có user thật'; end if;
end $$;

create schema q;
grant usage on schema q to anon, authenticated;
create function q.u(k text) returns uuid language sql immutable as $$
  select case k when 'A' then 'aaaaaaaa-0000-4000-8000-00000000000a'::uuid when 'B' then 'bbbbbbbb-0000-4000-8000-00000000000b'::uuid
                when 'C' then 'cccccccc-0000-4000-8000-00000000000c'::uuid when 'T' then 'dddddddd-0000-4000-8000-00000000000d'::uuid
                when 'N' then 'eeeeeeee-0000-4000-8000-00000000000e'::uuid end $$;
create function q.as_user(k text) returns void language plpgsql as $$ begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', json_build_object('sub', q.u(k), 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create function q.as_anon() returns void language plpgsql as $$ begin
  perform set_config('role', 'postgres', true); perform set_config('request.jwt.claims', '{"role":"anon"}', true); perform set_config('role', 'anon', true);
end $$;
create function q.reset() returns void language plpgsql as $$ begin
  perform set_config('role', 'postgres', true); perform set_config('request.jwt.claims', '{}', true);
end $$;
create function q.ok(cond boolean, msg text) returns void language plpgsql as $$ begin
  if cond is distinct from true then raise exception 'FAIL: %', msg; end if; raise notice 'PASS: %', msg;
end $$;
create function q.fails(sql text, msg text, p_expect text default null) returns void language plpgsql as $$ begin
  begin execute sql; exception when others then
    if p_expect is not null and position(p_expect in sqlerrm) = 0 then raise exception 'FAIL: % — sai lý do: %', msg, sqlerrm; end if;
    raise notice 'PASS: % (bị chặn: %)', msg, sqlerrm; return; end;
  raise exception 'FAIL: % — lẽ ra phải bị chặn', msg;
end $$;
create function q.th1() returns uuid language sql immutable as $$ select 'b1000000-0000-4000-8000-000000000001'::uuid $$;
create function q.ex(k text, n int, id text, choices text[], rid uuid default gen_random_uuid()) returns jsonb language plpgsql as $$ declare r jsonb; begin
  perform q.as_user(k); r := public.lt_answer_exam(q.th1(), n, id, choices, rid); perform q.reset(); return r;
end $$;

-- Buổi 1 của TH01: thêm M.1 (chữ+ảnh+âm thanh) · M.5 (như M.1, dùng thử chế độ riêng) · M.2 chỉ ảnh (không chữ) · M.3 chỉ chữ
update public.class_lesson_content set blocks = blocks || '[
  {"kind":"checkpoint","id":"M.1","title":"Nộp ảnh/âm thanh","required":false,"accepts":["text","image","audio"]},
  {"kind":"checkpoint","id":"M.5","title":"Nộp lần hai","required":false,"accepts":["text","image","audio"]},
  {"kind":"checkpoint","id":"M.2","title":"Chỉ ảnh","required":false,"accepts":["image"]},
  {"kind":"checkpoint","id":"M.3","title":"Chỉ chữ","required":false,"accepts":["text"]}
]'::jsonb where session_id = '51000000-0000-4000-8000-000000000001';

create function q.fid(k text, rid uuid, n int, ext text) returns text language sql immutable as $$ select q.u(k)::text || '/' || rid::text || '/' || n || '.' || ext $$;
-- Học sinh "tải lên" như trình duyệt: INSERT vào storage.objects dưới quyền authenticated (policy + trigger áp dụng).
create function q.put(k text, rid uuid, n int, ext text, mime text, size bigint) returns void language plpgsql as $$ begin
  perform q.as_user(k);
  insert into storage.objects (bucket_id, name, owner, metadata) values ('submissions', q.fid(k, rid, n, ext), q.u(k), jsonb_build_object('mimetype', mime, 'size', size));
  perform q.reset();
end $$;
create function q.f(k text, rid uuid, n int, ext text, kind text, mime text, size bigint) returns jsonb language sql immutable as $$
  select jsonb_build_object('path', q.fid(k, rid, n, ext), 'kind', kind, 'mime', mime, 'size_bytes', size) $$;
create function q.media(k text, cp text, files jsonb, rid uuid, body text default '', vis text default null) returns jsonb language plpgsql as $$ declare r jsonb; begin
  perform q.as_user(k); r := public.lt_submit_media(q.th1(), 1, cp, body, files, rid, vis); perform q.reset(); return r;
end $$;
grant execute on all functions in schema q to anon, authenticated;

create temp table ctx (k text primary key, v text);
grant all on ctx to authenticated;
create function q.cnt(sql text) returns bigint language plpgsql as $$ declare n bigint; begin execute sql into n; return n; end $$;

-- ── 1) Bảo mật bảng/hàm ──
do $$ begin
  perform q.as_anon();
  perform q.fails($s$ select * from public.learning_attachments $s$, 'anon KHÔNG đọc bảng tệp', 'permission denied');
  perform q.fails($s$ select * from public.learning_media_submissions $s$, 'anon KHÔNG đọc sổ nộp', 'permission denied');
  perform q.fails($s$ select public.lt_submit_media(q.th1(), 1, 'M.1', 'x', '[]', gen_random_uuid()) $s$, 'anon không nộp được', 'permission denied');
  perform q.fails($s$ select public.lt_attachments(gen_random_uuid()) $s$, 'anon không xem tệp', 'permission denied');
  perform q.as_user('B');
  perform q.fails($s$ select * from public.learning_attachments $s$, 'học sinh không đọc trực tiếp bảng tệp', 'permission denied');
  perform q.fails($s$ insert into public.learning_attachments (thread_id, event_id, owner_user_id, request_id, position, kind, mime, size_bytes, path)
                     values (gen_random_uuid(), gen_random_uuid(), q.u('B'), gen_random_uuid(), 0, 'image', 'image/jpeg', 1, 'x') $s$, 'học sinh KHÔNG tự ghi tệp đính kèm', 'permission denied');
  perform q.fails($s$ select public.sub_file_rule(q.u('B'), 'x', 'insert') $s$, 'hàm luật nội bộ không gọi được', 'permission denied');
  perform q.reset();
  perform q.ok((select public from storage.buckets where id = 'submissions') = false, 'kho submissions RIÊNG TƯ');
end $$;

-- ── 2) Luật tải lên (policy + trigger) ──
do $$ declare r uuid := gen_random_uuid(); begin
  perform q.put('B', r, 0, 'jpg', 'image/jpeg', 1000);
  perform q.ok(true, 'B tải ảnh vào thư mục của mình');
  perform q.as_user('B');
  perform q.fails(format($s$ insert into storage.objects (bucket_id, name, owner, metadata) values ('submissions', %L, %L, '{}') $s$, q.fid('A', r, 0, 'jpg'), q.u('B')), 'B KHÔNG ghi vào thư mục người khác', null);
  perform q.fails(format($s$ insert into storage.objects (bucket_id, name, owner, metadata) values ('submissions', %L, %L, '{}') $s$, q.fid('B', r, 1, 'exe'), q.u('B')), 'đuôi lạ bị chặn', null);
  perform q.fails(format($s$ insert into storage.objects (bucket_id, name, owner, metadata) values ('submissions', %L, %L, '{}') $s$, q.u('B')::text || '/not-a-uuid/0.jpg', q.u('B')), 'thư mục không phải request_id bị chặn', null);
  perform q.reset();
  perform q.put('B', r, 1, 'jpg', 'image/jpeg', 1000); perform q.put('B', r, 2, 'jpg', 'image/jpeg', 1000); perform q.put('B', r, 3, 'jpg', 'image/jpeg', 1000);
  perform q.put('B', r, 4, 'jpg', 'image/jpeg', 1000); perform q.put('B', r, 5, 'm4a', 'audio/mp4', 1000);
  perform q.as_user('B');
  perform q.fails(format($s$ insert into storage.objects (bucket_id, name, owner, metadata) values ('submissions', %L, %L, '{}') $s$, q.fid('B', r, 6, 'png'), q.u('B')), 'tệp thứ 7 của một lần nộp bị chặn', null);
  perform q.reset();
  -- trigger ghi thật: superuser (Storage API) vẫn bị ép luật
  perform q.fails(format($s$ insert into storage.objects (bucket_id, name, owner, metadata) values ('submissions', %L, %L, '{}') $s$, q.fid('B', r, 7, 'png'), q.u('B')), 'trigger chặn cả lượt ghi bằng quyền cao (tệp thứ 7)', 'SUBMISSIONS');
  perform q.fails(format($s$ insert into storage.objects (bucket_id, name, owner, metadata) values ('submissions', %L, %L, '{}') $s$, q.fid('A', r, 0, 'jpg'), q.u('B')), 'trigger chặn chủ tệp ≠ thư mục', 'SUBMISSIONS');
  perform q.as_user('T');
  perform q.fails(format($s$ insert into storage.objects (bucket_id, name, owner, metadata) values ('submissions', %L, %L, '{}') $s$, q.fid('T', gen_random_uuid(), 0, 'jpg'), q.u('T')), 'Thầy KHÔNG tải lên (không nộp bài)', null);
  perform q.reset();
  delete from storage.objects where bucket_id = 'submissions';
end $$;

-- ── 3) Nộp bài: đường thành công ──
do $$ declare r uuid := gen_random_uuid(); res jsonb; begin
  perform q.put('B', r, 0, 'jpg', 'image/jpeg', 2000); perform q.put('B', r, 1, 'png', 'image/png', 3000); perform q.put('B', r, 2, 'm4a', 'audio/mp4', 5000);
  res := q.media('B', 'M.1', jsonb_build_array(q.f('B', r, 0, 'jpg', 'image', 'image/jpeg', 2000) || '{"width":1500,"height":2000}',
                                                q.f('B', r, 1, 'png', 'image', 'image/png', 3000),
                                                q.f('B', r, 2, 'm4a', 'audio', 'audio/mp4', 5000) || '{"duration_ms":123000}'), r);
  perform q.ok((res ->> 'file_count')::int = 3 and (res ->> 'duplicate')::boolean = false, 'nộp 2 ảnh + 1 ghi âm thành công');
  insert into ctx values ('r1', r::text), ('t1', res ->> 'thread_id'), ('e1', res ->> 'event_id');
  perform q.ok((select body from public.learning_thread_events where id = (res ->> 'event_id')::uuid) = 'Đã gửi 2 ảnh và 1 bản ghi âm', 'chỉ có tệp → lời nhắn tự động cho app cũ');
  perform q.ok((select status from public.learning_threads where id = (res ->> 'thread_id')::uuid) = 'waiting_teacher', 'bài vào hàng đợi Thầy như bài chữ');
  perform q.ok((select count(*) from public.learning_attachments where event_id = (res ->> 'event_id')::uuid) = 3
           and (select array_agg(position order by position) from public.learning_attachments where event_id = (res ->> 'event_id')::uuid) = '{0,1,2}', '3 tệp gắn đúng lượt nộp, thứ tự giữ nguyên');
  perform q.ok((select duration_ms from public.learning_attachments where path = q.fid('B', r, 2, 'm4a')) = 123000, 'lưu thời lượng ghi âm');
end $$;

-- ── 4) Chống nộp trùng ──
do $$ declare r uuid := (select v::uuid from ctx where k = 'r1'); res jsonb; n0 bigint := (select count(*) from public.learning_thread_events); begin
  res := q.media('B', 'M.1', jsonb_build_array(q.f('B', r, 0, 'jpg', 'image', 'image/jpeg', 2000)), r);
  perform q.ok((res ->> 'duplicate')::boolean and (res ->> 'event_id') = (select v from ctx where k = 'e1') and (res ->> 'file_count')::int = 3, 'gọi lại cùng request_id → trả đúng lượt đã lưu');
  perform q.ok((select count(*) from public.learning_thread_events) = n0 and (select count(*) from public.learning_attachments) = 3, 'không tạo lượt/tệp thừa');
  perform q.as_user('B');
  perform q.fails(format($s$ insert into storage.objects (bucket_id, name, owner, metadata) values ('submissions', %L, %L, '{}') $s$, q.fid('B', r, 3, 'jpg'), q.u('B')), 'lượt đã nộp không thêm tệp được nữa', null);
  perform q.reset();
end $$;

-- ── 5) Từ chối đầu vào xấu: không tạo gì ──
do $$ declare r uuid; n0 bigint := (select count(*) from public.learning_thread_events); a0 bigint := (select count(*) from public.learning_attachments); s0 bigint := (select count(*) from public.learning_media_submissions); i int; fs jsonb;
begin
  -- tệp chưa tải lên
  r := gen_random_uuid();
  perform q.fails(format($s$ select q.media('B', 'M.1', %L::jsonb, %L) $s$, jsonb_build_array(q.f('B', r, 0, 'jpg', 'image', 'image/jpeg', 100)), r), 'tệp khai mà chưa tải lên → LT_MEDIA_MISSING', 'LT_MEDIA_MISSING');
  -- khai sai dung lượng so với kho
  r := gen_random_uuid(); perform q.put('B', r, 0, 'jpg', 'image/jpeg', 500);
  perform q.fails(format($s$ select q.media('B', 'M.1', %L::jsonb, %L) $s$, jsonb_build_array(q.f('B', r, 0, 'jpg', 'image', 'image/jpeg', 999)), r), 'khai sai dung lượng → LT_MEDIA_MISMATCH', 'LT_MEDIA_MISMATCH');
  -- thư mục có tệp lạ chưa khai
  r := gen_random_uuid(); perform q.put('B', r, 0, 'jpg', 'image/jpeg', 500); perform q.put('B', r, 1, 'jpg', 'image/jpeg', 500);
  perform q.fails(format($s$ select q.media('B', 'M.1', %L::jsonb, %L) $s$, jsonb_build_array(q.f('B', r, 0, 'jpg', 'image', 'image/jpeg', 500)), r), 'tệp lạ trong thư mục chưa khai → LT_MEDIA_STRAY', 'LT_MEDIA_STRAY');
  -- đường dẫn của người khác / request khác
  r := gen_random_uuid();
  perform q.fails(format($s$ select q.media('B', 'M.1', %L::jsonb, %L) $s$, jsonb_build_array(q.f('A', r, 0, 'jpg', 'image', 'image/jpeg', 500)), r), 'khai tệp của người khác → LT_MEDIA_PATH', 'LT_MEDIA_PATH');
  perform q.fails(format($s$ select q.media('B', 'M.1', %L::jsonb, %L) $s$, jsonb_build_array(q.f('B', gen_random_uuid(), 0, 'jpg', 'image', 'image/jpeg', 500)), r), 'khai tệp của request khác → LT_MEDIA_PATH', 'LT_MEDIA_PATH');
  -- loại ≠ đuôi, mime ≠ đuôi, video chưa nhận
  perform q.fails(format($s$ select q.media('B', 'M.1', %L::jsonb, %L) $s$, jsonb_build_array(q.f('B', r, 0, 'jpg', 'audio', 'image/jpeg', 500)), r), 'loại không khớp đuôi → LT_MEDIA_TYPE', 'LT_MEDIA_TYPE');
  perform q.fails(format($s$ select q.media('B', 'M.1', %L::jsonb, %L) $s$, jsonb_build_array(q.f('B', r, 0, 'jpg', 'image', 'image/png', 500)), r), 'mime không khớp đuôi → LT_MEDIA_TYPE', 'LT_MEDIA_TYPE');
  -- quá dung lượng
  perform q.fails(format($s$ select q.media('B', 'M.1', %L::jsonb, %L) $s$, jsonb_build_array(q.f('B', r, 0, 'jpg', 'image', 'image/jpeg', 10485761)), r), 'ảnh > 10 MB → LT_MEDIA_SIZE', 'LT_MEDIA_SIZE');
  perform q.fails(format($s$ select q.media('B', 'M.1', %L::jsonb, %L) $s$, jsonb_build_array(q.f('B', r, 0, 'm4a', 'audio', 'audio/mp4', 20971521)), r), 'âm thanh > 20 MB → LT_MEDIA_SIZE', 'LT_MEDIA_SIZE');
  perform q.fails(format($s$ select q.media('B', 'M.1', %L::jsonb, %L) $s$, jsonb_build_array(q.f('B', r, 0, 'm4a', 'audio', 'audio/mp4', 500) || '{"duration_ms":400000}'), r), 'ghi âm > 5 phút → LT_MEDIA_DURATION', 'LT_MEDIA_DURATION');
  -- quá số lượng
  fs := '[]'; for i in 0..5 loop fs := fs || q.f('B', r, i, 'jpg', 'image', 'image/jpeg', 500); end loop;
  perform q.fails(format($s$ select q.media('B', 'M.1', %L::jsonb, %L) $s$, fs, r), '6 ảnh → LT_MEDIA_COUNT (tối đa 5)', 'LT_MEDIA_COUNT');
  perform q.fails(format($s$ select q.media('B', 'M.1', %L::jsonb, %L) $s$, jsonb_build_array(q.f('B', r, 0, 'm4a', 'audio', 'audio/mp4', 5), q.f('B', r, 1, 'mp3', 'audio', 'audio/mpeg', 5)), r), '2 âm thanh → LT_MEDIA_COUNT', 'LT_MEDIA_COUNT');
  perform q.fails(format($s$ select q.media('B', 'M.1', '[]', %L) $s$, r), 'không tệp nào → LT_MEDIA_COUNT', 'LT_MEDIA_COUNT');
  perform q.fails(format($s$ select q.media('B', 'M.1', %L::jsonb, %L) $s$, '[{"path":"x","kind":"image","mime":"image/jpeg","size_bytes":5,"evil":1}]', r), 'khoá lạ trong mô tả tệp → LT_MEDIA_INVALID', 'LT_MEDIA_INVALID');
  -- bài trả không nhận loại này
  r := gen_random_uuid(); perform q.put('B', r, 0, 'jpg', 'image/jpeg', 500);
  perform q.fails(format($s$ select q.media('B', 'M.3', %L::jsonb, %L) $s$, jsonb_build_array(q.f('B', r, 0, 'jpg', 'image', 'image/jpeg', 500)), r), 'bài chỉ nhận chữ → LT_MEDIA_NOT_ACCEPTED', 'LT_MEDIA_NOT_ACCEPTED');
  perform q.fails(format($s$ select q.media('B', 'M.2', %L::jsonb, %L) $s$, jsonb_build_array(q.f('B', r, 0, 'jpg', 'image', 'image/jpeg', 500)), r), 'bài chỉ ảnh không kèm chữ: luật cũ từ chối → LT_CHECKPOINT_UNSUPPORTED', 'LT_CHECKPOINT_UNSUPPORTED');
  perform q.fails(format($s$ select q.media('B', '9.9', %L::jsonb, %L) $s$, jsonb_build_array(q.f('B', r, 0, 'jpg', 'image', 'image/jpeg', 500)), r), 'bài trả giả → LT_CHECKPOINT_NOT_FOUND', 'LT_CHECKPOINT_NOT_FOUND');
  -- vai trò / quyền
  perform q.put('N', r, 0, 'jpg', 'image/jpeg', 500) ;
  perform q.fails(format($s$ select q.media('N', 'M.1', %L::jsonb, %L) $s$, jsonb_build_array(q.f('N', r, 0, 'jpg', 'image', 'image/jpeg', 500)), r), 'người ngoài lớp → LT_NO_ACCESS', 'LT_NO_ACCESS');
  perform q.as_user('T');
  perform q.fails(format($s$ select public.lt_submit_media(q.th1(), 1, 'M.1', 'x', %L::jsonb, %L) $s$, jsonb_build_array(q.f('T', r, 0, 'jpg', 'image', 'image/jpeg', 500)), r), 'Thầy không nộp thay → LT_TEACHER_CANNOT_SUBMIT', 'LT_TEACHER_CANNOT_SUBMIT');
  perform q.reset();
  perform q.fails($s$ select public.lt_submit_media(q.th1(), 1, 'M.1', 'x', '[]', gen_random_uuid()) $s$, 'chưa đăng nhập', 'LT_NOT_AUTHENTICATED');
  perform q.ok((select count(*) from public.learning_thread_events) = n0 and (select count(*) from public.learning_attachments) = a0 and (select count(*) from public.learning_media_submissions) = s0,
               'MỌI lần bị từ chối đều không tạo lượt nộp / tệp / sổ nào');
  delete from storage.objects where bucket_id = 'submissions' and name not like (select q.u('B')::text || '/' || (select v from ctx where k = 'r1') || '/%');
end $$;

-- ── 6) Ai xem được tệp (kho + lt_attachments) ──
do $$ declare r uuid := (select v::uuid from ctx where k = 'r1'); p text := q.fid('B', (select v::uuid from ctx where k = 'r1'), 0, 'jpg'); r2 uuid := gen_random_uuid(); res jsonb; p2 text; begin
  perform q.as_user('B'); perform q.ok((select count(*) from storage.objects where name = p) = 1, 'chủ đọc được tệp của mình'); perform q.reset();
  perform q.as_user('T'); perform q.ok((select count(*) from storage.objects where name = p) = 1, 'Thầy đọc được tệp đã nộp'); perform q.reset();
  perform q.as_user('A'); perform q.ok((select count(*) from storage.objects where name = p) = 1, 'bạn CÙNG LỚP đọc được khi bài ở chế độ lớp'); perform q.reset();
  perform q.as_user('N'); perform q.ok((select count(*) from storage.objects where name = p) = 0, 'người ngoài lớp KHÔNG đọc được'); perform q.reset();
  perform q.as_user('C'); perform q.ok((select count(*) from storage.objects where name = p) = 0, 'học sinh LỚP KHÁC không đọc được'); perform q.reset();
  perform q.as_anon();    perform q.ok((select count(*) from storage.objects where name = p) = 0, 'khách (anon) không đọc được'); perform q.reset();
  perform q.as_user('A'); perform q.ok(jsonb_array_length(public.lt_attachments((select v::uuid from ctx where k = 't1'))) = 3, 'lt_attachments: bạn cùng lớp thấy 3 tệp'); perform q.reset();
  perform q.as_user('N'); perform q.fails(format($s$ select public.lt_attachments(%L) $s$, (select v from ctx where k = 't1')), 'lt_attachments: người ngoài lớp → LT_NOT_FOUND', 'LT_NOT_FOUND'); perform q.reset();
  -- bài ở chế độ riêng tư: chỉ chủ + Thầy
  perform q.put('B', r2, 0, 'jpg', 'image/jpeg', 700); p2 := q.fid('B', r2, 0, 'jpg');
  res := q.media('B', 'M.5', jsonb_build_array(q.f('B', r2, 0, 'jpg', 'image', 'image/jpeg', 700)), r2, 'Em gửi riêng', 'private');
  perform q.as_user('A'); perform q.ok((select count(*) from storage.objects where name = p2) = 0, 'bài riêng tư: bạn cùng lớp KHÔNG đọc được'); 
  perform q.fails(format($s$ select public.lt_attachments(%L) $s$, res ->> 'thread_id'), 'bài riêng tư: lt_attachments bạn cùng lớp → LT_NOT_FOUND', 'LT_NOT_FOUND'); perform q.reset();
  perform q.as_user('T'); perform q.ok((select count(*) from storage.objects where name = p2) = 1, 'bài riêng tư: Thầy vẫn đọc được'); perform q.reset();
  -- Thầy ẩn lượt nộp đầu → bạn cùng lớp mất quyền, Thầy vẫn thấy
  perform q.as_user('T'); perform public.lt_moderate('event', (select v::uuid from ctx where k = 'e1'), true); perform q.reset();
  perform q.as_user('A'); perform q.ok((select count(*) from storage.objects where name = p) = 0 and jsonb_array_length(public.lt_attachments((select v::uuid from ctx where k = 't1'))) = 0, 'lượt bị ẩn: bạn cùng lớp không còn thấy tệp'); perform q.reset();
  perform q.as_user('T'); perform q.ok(jsonb_array_length(public.lt_attachments((select v::uuid from ctx where k = 't1'))) = 3, 'lượt bị ẩn: Thầy vẫn thấy 3 tệp'); perform q.reset();
  perform q.as_user('B'); perform q.ok((select count(*) from storage.objects where name = p) = 1, 'chủ vẫn đọc tệp của mình'); perform q.reset();
end $$;

-- ── 7) Xoá tệp ──
do $$ declare r uuid := (select v::uuid from ctx where k = 'r1'); p text := q.fid('B', (select v::uuid from ctx where k = 'r1'), 0, 'jpg'); r3 uuid := gen_random_uuid(); n bigint; begin
  perform q.as_user('B');
  delete from storage.objects where name = p; get diagnostics n = row_count;
  perform q.ok(n = 0 and (select count(*) from storage.objects where name = p) = 1, 'tệp ĐÃ NỘP không xoá được (bằng chứng)');
  perform q.reset();
  perform q.put('B', r3, 0, 'jpg', 'image/jpeg', 100);
  perform q.as_user('B'); delete from storage.objects where name = q.fid('B', r3, 0, 'jpg'); get diagnostics n = row_count; perform q.reset();
  perform q.ok(n = 1, 'tệp CHƯA nộp xoá được (huỷ bản nháp)');
  perform q.as_user('A'); delete from storage.objects where name = p; get diagnostics n = row_count; perform q.reset();
  perform q.ok(n = 0, 'người khác không xoá được tệp của bạn');
  perform q.as_user('B'); perform public.submissions_prepare_account_deletion();
  delete from storage.objects where name = p; get diagnostics n = row_count; perform q.reset();
  perform q.ok(n = 1, 'sau submissions_prepare_account_deletion: chủ xoá được tệp đã nộp (dọn khi xoá tài khoản)');
  perform q.as_user('B'); perform public.submissions_cancel_account_deletion(); perform q.reset();
  perform q.ok(not exists (select 1 from public.learning_media_release), 'hủy xoá tài khoản → gỡ cờ');
end $$;

-- ── 8) Xoá tài khoản: bảng tệp/sổ theo cascade ──
do $$ begin
  perform q.reset();
  delete from public.learning_threads where learner_user_id = q.u('B');
  perform q.ok(not exists (select 1 from public.learning_attachments) and not exists (select 1 from public.learning_media_submissions), 'xoá thread → tệp đính kèm + sổ nộp đi theo (cascade)');
end $$;
