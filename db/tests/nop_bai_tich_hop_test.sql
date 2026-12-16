-- ═══ TEST TÍCH HỢP 3 ĐỢT — cluster PostgreSQL TẠM. Dữ liệu GIẢ. ═══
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
  {"kind":"checkpoint","id":"X.1","title":"Ảnh + âm thanh + tiêu chí","required":false,"accepts":["text","image","audio"],
   "rubric":[{"id":"nhip","ten":"Đều nhịp","diem":4},{"id":"hop","ten":"Chuyển hợp âm","diem":3},{"id":"cam","ten":"Cảm xúc","diem":3}]},
  {"kind":"checkpoint","id":"E.1","title":"Câu thi 1","required":false,"accepts":["exam"],"exam":{"no":1,"points":2},
   "quiz":{"mode":"single","question":"?","options":[{"id":"a","text":"A"},{"id":"b","text":"B"}]}}
]'::jsonb where session_id = '51000000-0000-4000-8000-000000000001';
insert into public.class_checkpoint_keys (session_id, checkpoint_id, mode, correct, reference) values ('51000000-0000-4000-8000-000000000001', 'E.1', 'single', '{b}', null);

create function q.fid(k text, rid uuid, n int, ext text) returns text language sql immutable as $$ select q.u(k)::text || '/' || rid::text || '/' || n || '.' || ext $$;
create function q.put(k text, rid uuid, n int, ext text, mime text, size bigint) returns void language plpgsql as $$ begin
  perform q.as_user(k);
  insert into storage.objects (bucket_id, name, owner, metadata) values ('submissions', q.fid(k, rid, n, ext), q.u(k), jsonb_build_object('mimetype', mime, 'size', size));
  perform q.reset();
end $$;
create function q.grade(cp_thread uuid, scores jsonb, body text default null, verdict text default null) returns jsonb language plpgsql as $$ declare r jsonb; begin
  perform q.as_user('T'); r := public.lt_grade(cp_thread, scores, body, verdict); perform q.reset(); return r; end $$;
grant execute on all functions in schema q to anon, authenticated;
create table ctx (k text primary key, v text);
grant all on ctx to anon, authenticated;

do $$ declare rid uuid := gen_random_uuid(); rid2 uuid := gen_random_uuid(); r jsonb; r2 jsonb; th uuid; g jsonb; gs jsonb; st jsonb; att jsonb; ex jsonb;
begin
  -- đợt 2: học sinh A nộp 2 ảnh + 1 ghi âm cho bài có tiêu chí
  perform q.put('A', rid, 0, 'jpg', 'image/jpeg', 120000); perform q.put('A', rid, 1, 'png', 'image/png', 90000); perform q.put('A', rid, 2, 'm4a', 'audio/mp4', 700000);
  perform q.as_user('A');
  r := public.lt_submit_media(q.th1(), 1, 'X.1', 'Em nộp bài', jsonb_build_array(
        jsonb_build_object('path', q.fid('A', rid, 0, 'jpg'), 'kind', 'image', 'mime', 'image/jpeg', 'size_bytes', 120000),
        jsonb_build_object('path', q.fid('A', rid, 1, 'png'), 'kind', 'image', 'mime', 'image/png', 'size_bytes', 90000),
        jsonb_build_object('path', q.fid('A', rid, 2, 'm4a'), 'kind', 'audio', 'mime', 'audio/mp4', 'size_bytes', 700000, 'duration_ms', 90000)), rid);
  perform q.reset();
  th := (r ->> 'thread_id')::uuid;
  perform q.ok((r ->> 'file_count')::int = 3 and (r ->> 'duplicate')::boolean = false, 'đợt 2: nộp 2 ảnh + 1 ghi âm thành công');
  perform q.as_user('A'); r2 := public.lt_submit_media(q.th1(), 1, 'X.1', 'Em nộp bài', '[]'::jsonb, rid); perform q.reset();
  perform q.ok((r2 ->> 'duplicate')::boolean, 'đợt 2: gửi lại cùng request_id → trùng, không tạo bài mới');
  -- đợt 3: Thầy chấm theo tiêu chí; thấy được tệp đính kèm
  perform q.as_user('T'); att := public.lt_attachments(th); perform q.reset();
  perform q.ok(jsonb_array_length(att) = 3, 'Thầy thấy đủ 3 tệp của bài nộp');
  g := q.grade(th, '{"nhip":3,"hop":2.5,"cam":3}'::jsonb, null, 'retry');
  perform q.ok((g ->> 'total')::numeric = 8.5 and (g ->> 'max_total')::numeric = 10, 'đợt 3: tổng 8,5/10 do máy chủ cộng');
  perform q.as_user('A'); gs := public.lt_grades(th); perform q.reset();
  perform q.ok(jsonb_array_length(gs) = 1, 'học sinh thấy kết quả chấm của mình');
  perform q.ok((select status from public.learning_threads where id = th) = 'needs_retry', 'Cần làm lại: cơ chế Trả bài cũ vẫn chạy');
  -- nộp lại lần 2 chỉ chữ → chấm Đạt → hoàn thành đúng như cũ
  perform q.as_user('A'); perform public.lt_submit_checkpoint(q.th1(), 1, 'X.1', 'Em làm lại bằng chữ'); perform q.reset();
  perform q.grade(th, '{"nhip":4,"hop":3,"cam":3}'::jsonb, 'Tốt', 'pass');
  perform q.ok((select passed_at is not null from public.learning_threads where id = th), 'Thầy chọn Đạt → passed_at được ghi (mở khoá như cũ)');
  perform q.as_user('A'); gs := public.lt_grades(th); perform q.reset();
  perform q.ok(jsonb_array_length(gs) = 2, 'lịch sử giữ cả 2 lần chấm');
  perform q.as_user('B'); perform q.fails(format($s$ select public.lt_grades(%L) $s$, th), 'bạn cùng lớp KHÔNG xem điểm của người khác', null); perform q.reset();
  -- đợt 1 cùng cluster: làm câu thi nhiều lượt vẫn chạy
  perform q.as_user('A'); ex := public.lt_answer_exam(q.th1(), 1, 'E.1', '{a}', gen_random_uuid()); perform q.reset();
  perform q.ok(ex is not null, 'đợt 1: làm câu thi vẫn chạy cạnh đợt 2+3');
  perform q.as_user('A'); ex := public.lt_answer_exam(q.th1(), 1, 'E.1', '{b}', gen_random_uuid()); perform q.reset();
  perform q.ok(ex is not null, 'đợt 1: làm lại câu thi (lượt 2) vẫn chạy');
  -- bài chỉ chữ cũ không bị đổi
  perform q.fails(format($s$ select public.lt_grade(%L, '{"a":1}'::jsonb) $s$, th), 'học sinh KHÔNG tự chấm được (lt_grade chỉ Thầy)', null);
  raise notice 'PASS: TÍCH HỢP 3 ĐỢT';
end $$;
