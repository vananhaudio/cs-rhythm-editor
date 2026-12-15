-- ═══ TEST SUBMISSION RUBRIC V1 — cluster PostgreSQL TẠM (scripts/test-submission-rubric-db.sh). Dữ liệu GIẢ, không phải đáp án giáo trình thật. ═══
-- Nạp SAU: fixture + P1 + P2 + Lớp học V1 + Feed V1 + class_checkpoints_fixture(+_data) + checkpoints V1 + quiz V1 + unlock policy
--          + stub lesson_session_released + submission_rubric_v1_setup.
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

update public.class_lesson_content set blocks = blocks || '[
  {"kind":"checkpoint","id":"R.1","title":"Có tiêu chí","required":false,"accepts":["text"],"rubric":[{"id":"nhip","ten":"Đều nhịp","diem":4},{"id":"hop","ten":"Chuyển hợp âm","diem":3},{"id":"cam","ten":"Cảm xúc","diem":3}]},
  {"kind":"checkpoint","id":"R.2","title":"Tiêu chí hỏng","required":false,"accepts":["text"],"rubric":[{"id":"a","ten":"A","diem":0}]},
  {"kind":"checkpoint","id":"R.3","title":"Không tiêu chí","required":false,"accepts":["text"]}
]'::jsonb where session_id = '51000000-0000-4000-8000-000000000001';
create function q.sub(k text, cp text, body text default 'Em nộp bài') returns uuid language plpgsql as $$ declare r uuid; begin
  perform q.as_user(k); r := public.lt_submit_checkpoint(q.th1(), 1, cp, body); perform q.reset(); return r; end $$;
create function q.grade(cp_thread uuid, scores jsonb, body text default null, verdict text default null) returns jsonb language plpgsql as $$ declare r jsonb; begin
  perform q.as_user('T'); r := public.lt_grade(cp_thread, scores, body, verdict); perform q.reset(); return r; end $$;
grant execute on all functions in schema q to anon, authenticated;
create temp table ctx (k text primary key, v text); grant all on ctx to authenticated;

-- ── 1) Bảo mật ──
do $$ declare t uuid; begin
  t := q.sub('B', 'R.1');
  insert into ctx values ('tB', t::text);
  perform q.as_anon();
  perform q.fails($s$ select * from public.learning_grades $s$, 'anon KHÔNG đọc bảng điểm', 'permission denied');
  perform q.fails(format($s$ select public.lt_grade(%L, '{}') $s$, t), 'anon không chấm', 'permission denied');
  perform q.fails(format($s$ select public.lt_grades(%L) $s$, t), 'anon không xem điểm', 'permission denied');
  perform q.as_user('B');
  perform q.fails($s$ select * from public.learning_grades $s$, 'học sinh không đọc trực tiếp bảng điểm', 'permission denied');
  perform q.fails($s$ insert into public.learning_grades (thread_id, submission_event_id, response_event_id, grader_user_id, checkpoint_id, rubric, scores, total, max_total) values (gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), q.u('B'), 'R.1', '[]', '{}', 10, 10) $s$, 'học sinh KHÔNG tự ghi điểm', 'permission denied');
  perform q.fails(format($s$ select public.lt_grade(%L, '{"nhip":4,"hop":3,"cam":3}') $s$, t), 'học sinh KHÔNG tự chấm bài mình', 'LT_TEACHER_ONLY');
  perform q.fails($s$ select public.cl_checkpoint_rubric(q.th1(), 1, 'R.1') $s$, 'hàm đọc tiêu chí nội bộ không gọi được', 'permission denied');
  perform q.reset();
end $$;

-- ── 2) Chấm theo tiêu chí: đường thành công ──
do $$ declare t uuid := (select v::uuid from ctx where k = 'tB'); r jsonb; g jsonb; begin
  r := q.grade(t, '{"nhip":3,"hop":2.5,"cam":3}', 'Đều tay, hợp âm Am→Dm còn chậm', null);
  perform q.ok((r ->> 'total')::numeric = 8.5 and (r ->> 'max_total')::numeric = 10 and not (r ->> 'duplicate')::boolean, 'tổng điểm do MÁY CHỦ tính: 3 + 2,5 + 3 = 8,5/10');
  perform q.ok((select status from public.learning_threads where id = t) = 'teacher_responded' and (select passed_at from public.learning_threads where id = t) is null,
               'chưa quyết Đạt: trạng thái «Thầy đã phản hồi», chưa mở buổi kế');
  perform q.ok((select body from public.learning_thread_events where id = (r ->> 'event_id')::uuid) = 'Đều tay, hợp âm Am→Dm còn chậm', 'nhận xét ghi vào lượt phản hồi (app cũ thấy chữ)');
  g := public.lt_grades(t);
  perform q.as_user('T'); g := public.lt_grades(t); perform q.reset();
  perform q.ok(jsonb_array_length(g) = 1 and g -> 0 -> 'rubric' -> 0 ->> 'ten' = 'Đều nhịp' and (g -> 0 -> 'scores' ->> 'hop')::numeric = 2.5, 'lịch sử chấm lưu bản chụp tiêu chí + điểm từng tiêu chí');
  perform q.as_user('B'); g := public.lt_grades(t); perform q.reset();
  perform q.ok(jsonb_array_length(g) = 1, 'chính chủ xem được điểm của mình');
  perform q.as_user('A'); perform q.fails(format($s$ select public.lt_grades(%L) $s$, t), 'bạn cùng lớp KHÔNG xem được điểm', 'LT_NOT_FOUND'); perform q.reset();
  perform q.as_user('N'); perform q.fails(format($s$ select public.lt_grades(%L) $s$, t), 'người ngoài lớp KHÔNG xem được điểm', 'LT_NOT_FOUND'); perform q.reset();
end $$;

-- ── 3) Bấm đúp / chấm lại / Đạt mở buổi / nộp lại có điểm riêng ──
do $$ declare t uuid := (select v::uuid from ctx where k = 'tB'); r1 jsonb; r2 jsonb; r3 jsonb; n0 bigint; begin
  select count(*) into n0 from public.learning_thread_events;
  r1 := q.grade(t, '{"nhip":3,"hop":2.5,"cam":3}', 'Đều tay, hợp âm Am→Dm còn chậm', null);
  perform q.ok((r1 ->> 'duplicate')::boolean and (select count(*) from public.learning_grades) = 1 and (select count(*) from public.learning_thread_events) = n0, 'bấm đúp y hệt trong 15 giây → không thêm dòng chấm, không thêm lượt phản hồi');
  r2 := q.grade(t, '{"nhip":4,"hop":3,"cam":3}', 'Tốt lắm', 'pass');
  perform q.ok((r2 ->> 'total')::numeric = 10 and (select count(*) from public.learning_grades) = 2, 'chấm lại = thêm dòng mới (lịch sử giữ cả hai)');
  perform q.ok((select passed_at from public.learning_threads where id = t) is not null,
               'Thầy chọn Đạt → lt_respond cũ chạy: bài chuyển «Đạt» (passed_at, passed_by) — cơ chế trả bài giữ nguyên');
  perform q.ok(((select (g -> 1 ->> 'verdict') from (select public.lt_grades(t) g) x)) = 'pass', 'dòng chấm ghi quyết định Đạt');
end $$;

-- A nộp 2 lần: mỗi lượt nộp có kết quả riêng, điểm gắn đúng lượt nộp
do $$ declare t uuid; e1 uuid; e2 uuid; r jsonb; begin
  t := q.sub('A', 'R.1', 'Lượt 1');
  r := q.grade(t, '{"nhip":1,"hop":1,"cam":1}', 'Làm lại nhé', 'retry');
  perform q.sub('A', 'R.1', 'Lượt 2');
  r := q.grade(t, '{"nhip":4,"hop":3,"cam":2}', 'Tiến bộ', null);
  select id into e1 from public.learning_thread_events where thread_id = t and kind = 'submission' order by seq limit 1;
  select id into e2 from public.learning_thread_events where thread_id = t and kind = 'submission' order by seq desc limit 1;
  perform q.ok((select count(*) from public.learning_grades where thread_id = t and submission_event_id = e1) = 1 and (select count(*) from public.learning_grades where thread_id = t and submission_event_id = e2) = 1,
               'mỗi LƯỢT NỘP có kết quả chấm riêng (lượt 1: 3/10, lượt 2: 9/10)');
  perform q.ok((select total from public.learning_grades where submission_event_id = e1) = 3 and (select total from public.learning_grades where submission_event_id = e2) = 9, 'điểm đúng theo từng lượt');
  perform q.ok((select status from public.learning_threads where id = t) = 'teacher_responded', 'chấm không quyết Đạt sau lượt Làm lại: trạng thái theo lt_respond');
end $$;

-- ── 4) Từ chối đầu vào xấu: không tạo gì ──
do $$ declare t uuid := (select v::uuid from ctx where k = 'tB'); tc uuid; td uuid; g0 bigint := (select count(*) from public.learning_grades); e0 bigint := (select count(*) from public.learning_thread_events); begin
  perform q.as_user('T');
  perform q.fails(format($s$ select public.lt_grade(%L, '{"nhip":5,"hop":3,"cam":3}') $s$, t), 'điểm vượt tối đa → LT_BAD_SCORES', 'LT_BAD_SCORES');
  perform q.fails(format($s$ select public.lt_grade(%L, '{"nhip":-1,"hop":3,"cam":3}') $s$, t), 'điểm âm', 'LT_BAD_SCORES');
  perform q.fails(format($s$ select public.lt_grade(%L, '{"nhip":3.3,"hop":3,"cam":3}') $s$, t), 'bước điểm không phải 0,5', 'LT_BAD_SCORES');
  perform q.fails(format($s$ select public.lt_grade(%L, '{"nhip":3,"hop":3}') $s$, t), 'thiếu tiêu chí', 'LT_BAD_SCORES');
  perform q.fails(format($s$ select public.lt_grade(%L, '{"nhip":3,"hop":3,"cam":3,"x":1}') $s$, t), 'thừa tiêu chí lạ', 'LT_BAD_SCORES');
  perform q.fails(format($s$ select public.lt_grade(%L, '{"nhip":"3","hop":3,"cam":3}') $s$, t), 'điểm là chữ', 'LT_BAD_SCORES');
  perform q.fails(format($s$ select public.lt_grade(%L, '[]') $s$, t), 'scores không phải object', 'LT_BAD_SCORES');
  perform q.fails(format($s$ select public.lt_grade(%L, '{"nhip":3,"hop":3,"cam":3}', null, 'khac') $s$, t), 'verdict lạ', 'LT_BAD_VERDICT');
  perform q.fails($s$ select public.lt_grade(gen_random_uuid(), '{}') $s$, 'thread không có', 'LT_NOT_FOUND');
  perform q.reset();
  tc := q.sub('B', 'R.3'); td := q.sub('B', 'R.2');
  perform q.as_user('T');
  perform q.fails(format($s$ select public.lt_grade(%L, '{}') $s$, tc), 'bài không có rubric → LT_NO_RUBRIC (Thầy dùng cách cũ)', 'LT_NO_RUBRIC');
  perform q.fails(format($s$ select public.lt_grade(%L, '{"a":0}') $s$, td), 'rubric sai luật (điểm 0) → LT_NO_RUBRIC', 'LT_NO_RUBRIC');
  perform q.reset();
  perform q.ok((select count(*) from public.learning_grades) = g0 and (select count(*) from public.learning_thread_events) = e0 + 2, 'mọi lần bị từ chối không tạo dòng chấm / lượt phản hồi (chỉ 2 lượt nộp mới của bước chuẩn bị)');
  -- cách cũ cho bài không rubric vẫn chạy
  perform q.as_user('T'); perform public.lt_respond(tc, 'teacher_feedback', 'Thầy nhận xét như cũ', 'pass'); perform q.reset();
  perform q.ok((select status from public.learning_threads where id = tc) = 'passed', 'bài không rubric: lt_respond cũ vẫn Đạt như trước');
end $$;

-- ── 5) Ẩn lượt phản hồi: học sinh không còn thấy điểm; xoá thread kéo theo dòng chấm ──
do $$ declare t uuid := (select v::uuid from ctx where k = 'tB'); ev uuid; begin
  select response_event_id into ev from public.learning_grades where thread_id = t order by created_at limit 1;
  perform q.as_user('T'); perform public.lt_moderate('event', ev, true); perform q.reset();
  perform q.as_user('B'); perform q.ok(jsonb_array_length(public.lt_grades(t)) = 1, 'phản hồi bị ẩn: học sinh chỉ còn thấy dòng chấm chưa ẩn'); perform q.reset();
  perform q.as_user('T'); perform q.ok(jsonb_array_length(public.lt_grades(t)) = 2, 'Thầy vẫn thấy đủ'); perform q.reset();
  delete from public.learning_threads where id = t;
  perform q.ok(not exists (select 1 from public.learning_grades where thread_id = t), 'xoá thread → dòng chấm đi theo (cascade)');
end $$;
