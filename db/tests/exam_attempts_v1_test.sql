-- ═══ TEST EXAM ATTEMPTS V1 — cluster PostgreSQL TẠM (scripts/test-exam-attempts-db.sh). Dữ liệu GIẢ, không phải đáp án giáo trình thật. ═══
-- Nạp SAU: fixture + P1 + P2 + Lớp học V1 + Feed V1 + class_checkpoints_fixture(+_data) + checkpoints V1 + quiz V1 + unlock policy
--          + stub lesson_session_released + exam_attempts_v1_setup.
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
create function q.pass_thread(k text, key text) returns void language plpgsql as $$ declare v uuid; begin
  perform q.reset();
  select id into v from public.learning_threads where learner_user_id = q.u(k) and content_key = key and archived_at is null;
  perform q.as_user('T'); perform public.lt_respond(v, 'teacher_feedback', 'Thầy chấm', 'pass'); perform q.reset();
end $$;
grant execute on all functions in schema q to anon, authenticated;

-- Buổi 2 của TH01: 2.1 trắc nghiệm CŨ · E.1 câu kiểm tra 1 đáp án (2đ) · E.2 nhiều đáp án (3đ) · E.3 thiếu đáp án · E.4 thiếu điểm
update public.class_lesson_content set blocks = '[
  {"kind":"note","title":"Nhịp 1","text":"…"},
  {"kind":"checkpoint","id":"2.1","title":"Trắc nghiệm cũ","required":true,"accepts":["quiz"],
   "quiz":{"mode":"single","question":"Câu cũ?","options":[{"id":"a","text":"A"},{"id":"b","text":"B"}]}},
  {"kind":"checkpoint","id":"E.1","title":"Câu 1","required":false,"accepts":["exam"],"exam":{"no":1,"points":2},
   "quiz":{"mode":"single","question":"Nghe và chọn?","audio":"tai-nguyen/x.m4a","options":[{"id":"a","text":"A"},{"id":"b","text":"B"},{"id":"c","text":"C"}]}},
  {"kind":"checkpoint","id":"E.2","title":"Câu 2","required":false,"accepts":["exam"],"exam":{"no":2,"points":3},
   "quiz":{"mode":"multiple","question":"Chọn các ý đúng?","options":[{"id":"a","text":"1"},{"id":"b","text":"2"},{"id":"c","text":"3"},{"id":"d","text":"4"}]}},
  {"kind":"checkpoint","id":"E.3","title":"Chưa có đáp án","required":false,"accepts":["exam"],"exam":{"no":3,"points":1},
   "quiz":{"mode":"single","question":"?","options":[{"id":"a","text":"A"},{"id":"b","text":"B"}]}},
  {"kind":"checkpoint","id":"E.4","title":"Thiếu điểm","required":false,"accepts":["exam"],
   "quiz":{"mode":"single","question":"?","options":[{"id":"a","text":"A"},{"id":"b","text":"B"}]}},
  {"kind":"checkpoint","id":"2.3","title":"Video + chữ","required":true,"accepts":["video_link","text"]}
]'::jsonb where session_id = '51000000-0000-4000-8000-000000000002';
insert into public.class_checkpoint_keys (session_id, checkpoint_id, mode, correct, reference) values
  ('51000000-0000-4000-8000-000000000002', '2.1', 'single', '{b}', null),
  ('51000000-0000-4000-8000-000000000002', 'E.1', 'single', '{b}', '{"tempo":70,"kick":[0,1.5,2],"snare":[1,3]}'),
  ('51000000-0000-4000-8000-000000000002', 'E.2', 'multiple', '{a,b,c}', null),
  ('51000000-0000-4000-8000-000000000002', 'E.4', 'single', '{a}', null);

-- ── 1) Bảo mật: bảng không đọc-ghi trực tiếp; RPC chặn anon, thầy, người ngoài lớp, lớp khác ──
do $$ begin
  perform q.as_anon();
  perform q.fails($s$ select * from public.learning_exam_attempts $s$, 'anon KHÔNG đọc bảng lượt làm', 'permission denied');
  perform q.fails($s$ select public.lt_answer_exam('b1000000-0000-4000-8000-000000000001', 2, 'E.1', '{b}', gen_random_uuid()) $s$, 'anon không làm được', 'permission denied');
  perform q.fails($s$ select public.lt_exam_state('b1000000-0000-4000-8000-000000000001', 2) $s$, 'anon không xem điểm', 'permission denied');
  perform q.fails($s$ select public.lt_exam_results('b1000000-0000-4000-8000-000000000001', 2) $s$, 'anon không xem kết quả lớp', 'permission denied');
  perform q.as_user('B');
  perform q.fails($s$ select * from public.learning_exam_attempts $s$, 'học sinh không đọc trực tiếp bảng lượt làm', 'permission denied');
  perform q.fails($s$ insert into public.learning_exam_attempts (learner_user_id, content_key, program_code, session_no, checkpoint_id, attempt_no, question, answer, correct, score, max_score)
                     values ('bbbbbbbb-0000-4000-8000-00000000000b', 'C:SOLO01:2:E.1', 'SOLO01', 2, 'E.1', 1, '{}', '{}', true, 2, 2) $s$, 'học sinh KHÔNG tự ghi điểm', 'permission denied');
  perform q.fails($s$ select * from public.class_checkpoint_keys $s$, 'học sinh không đọc đáp án', 'permission denied');
  perform q.fails($s$ select public.lt_exam_results('b1000000-0000-4000-8000-000000000001', 2) $s$, 'học sinh không xem kết quả cả lớp', 'LT_TEACHER_ONLY');
  perform q.fails($s$ update public.learning_exam_attempts set score = 99 $s$, 'học sinh KHÔNG sửa điểm', 'permission denied');
  perform q.fails($s$ delete from public.learning_exam_attempts $s$, 'học sinh KHÔNG xoá lượt', 'permission denied');
  perform q.as_user('T');
  perform q.fails($s$ select public.lt_answer_exam('b1000000-0000-4000-8000-000000000001', 2, 'E.1', '{b}', gen_random_uuid()) $s$, 'Thầy không làm thay', 'LT_TEACHER_CANNOT_SUBMIT');
  perform q.as_user('N');
  perform q.fails($s$ select public.lt_answer_exam('b1000000-0000-4000-8000-000000000001', 2, 'E.1', '{b}', gen_random_uuid()) $s$, 'ngoài lớp → LT_NO_ACCESS', 'LT_NO_ACCESS');
  perform q.as_user('C');
  perform q.fails($s$ select public.lt_answer_exam('b1000000-0000-4000-8000-000000000001', 2, 'E.1', '{b}', gen_random_uuid()) $s$, 'lớp khác → LT_NO_ACCESS', 'LT_NO_ACCESS');
  perform q.reset();
end $$;

-- ── 2) Buổi chưa mở → khoá, KHÔNG tốn lượt ──
do $$ begin
  perform q.as_user('B');
  perform q.fails($s$ select public.lt_answer_exam('b1000000-0000-4000-8000-000000000001', 2, 'E.1', '{b}', gen_random_uuid()) $s$, 'Buổi 2 chưa mở → LT_SESSION_LOCKED', 'LT_SESSION_LOCKED');
  perform q.reset();
  perform q.ok(not exists (select 1 from public.learning_exam_attempts), 'buổi khoá không để lại lượt nào');
end $$;

-- ── 3) Mở Buổi 2 bằng đường CŨ (Bài trả chữ → Thầy Đạt) cho A và B ──
do $$ begin
  perform q.as_user('B'); perform public.lt_submit_checkpoint(q.th1(), 1, '1.1', 'Em gửi âm giai'); perform q.reset();
  perform q.as_user('A'); perform public.lt_submit_checkpoint(q.th1(), 1, '1.1', 'Em gửi âm giai'); perform q.reset();
  perform q.pass_thread('B', 'C:SOLO01:1:1.1'); perform q.pass_thread('A', 'C:SOLO01:1:1.1');
  perform q.ok(exists (select 1 from public.learning_session_progress where learner_user_id = q.u('B') and session_no = 2)
           and exists (select 1 from public.learning_session_progress where learner_user_id = q.u('A') and session_no = 2), 'Buổi 2 mở cho A và B (luật cũ giữ nguyên)');
end $$;

-- ── 4) Đầu vào không hợp lệ: không chấm, không tốn lượt, không lộ gì ──
do $$ begin
  perform q.as_user('B');
  perform q.fails($s$ select public.lt_answer_exam('b1000000-0000-4000-8000-000000000001', 2, 'E.1', '{z}', gen_random_uuid()) $s$, 'lựa chọn không tồn tại', 'LT_BAD_ANSWER');
  perform q.fails($s$ select public.lt_answer_exam('b1000000-0000-4000-8000-000000000001', 2, 'E.1', '{a,b}', gen_random_uuid()) $s$, '1 đáp án mà gửi 2', 'LT_BAD_ANSWER');
  perform q.fails($s$ select public.lt_answer_exam('b1000000-0000-4000-8000-000000000001', 2, 'E.2', '{a,a}', gen_random_uuid()) $s$, 'lựa chọn trùng', 'LT_BAD_ANSWER');
  perform q.fails($s$ select public.lt_answer_exam('b1000000-0000-4000-8000-000000000001', 2, 'E.1', '{}', gen_random_uuid()) $s$, 'không chọn gì', 'LT_BAD_ANSWER');
  perform q.fails($s$ select public.lt_answer_exam('b1000000-0000-4000-8000-000000000001', 2, 'E.1', null, gen_random_uuid()) $s$, 'null', 'LT_BAD_ANSWER');
  perform q.fails($s$ select public.lt_answer_exam('b1000000-0000-4000-8000-000000000001', 2, 'E.1', array[null]::text[], gen_random_uuid()) $s$, 'phần tử null', 'LT_BAD_ANSWER');
  perform q.fails($s$ select public.lt_answer_exam('b1000000-0000-4000-8000-000000000001', 2, 'E.1', '{b}', null) $s$, 'thiếu mã yêu cầu (request_id)', 'LT_BAD_ANSWER');
  perform q.fails($s$ select public.lt_answer_exam('b1000000-0000-4000-8000-000000000001', 2, '9.9', '{a}', gen_random_uuid()) $s$, 'checkpoint giả', 'LT_CHECKPOINT_NOT_FOUND');
  perform q.fails($s$ select public.lt_answer_exam('b1000000-0000-4000-8000-000000000001', 2, '2.1', '{b}', gen_random_uuid()) $s$, 'trắc nghiệm cũ không đi đường câu kiểm tra', 'LT_NOT_EXAM');
  perform q.fails($s$ select public.lt_answer_exam('b1000000-0000-4000-8000-000000000001', 2, '2.3', '{a}', gen_random_uuid()) $s$, 'checkpoint video không phải câu kiểm tra', 'LT_NOT_EXAM');
  perform q.fails($s$ select public.lt_answer_exam('b1000000-0000-4000-8000-000000000001', 2, 'E.4', '{a}', gen_random_uuid()) $s$, 'câu thiếu điểm → LT_NOT_EXAM', 'LT_NOT_EXAM');
  -- App cũ (chỉ biết lt_answer_checkpoint) KHÔNG chấm được câu kiểm tra → không mất lượt oan
  perform q.fails($s$ select public.lt_answer_checkpoint('b1000000-0000-4000-8000-000000000001', 2, 'E.1', '{b}') $s$, 'app cũ gọi đường trắc nghiệm cũ → LT_NOT_QUIZ', 'LT_NOT_QUIZ');
  perform q.fails($s$ select public.lt_submit_checkpoint('b1000000-0000-4000-8000-000000000001', 2, 'E.1', 'Em chọn B') $s$, 'app cũ nộp chữ vào câu kiểm tra → bị chặn', 'LT_CHECKPOINT_UNSUPPORTED');
  -- Giáo trình xuất bản thiếu đáp án: không chấm bừa, KHÔNG tốn lượt
  perform q.fails($s$ select public.lt_answer_exam('b1000000-0000-4000-8000-000000000001', 2, 'E.3', '{a}', gen_random_uuid()) $s$, 'thiếu đáp án → LT_QUIZ_NOT_READY', 'LT_QUIZ_NOT_READY');
  perform q.reset();
  perform q.ok(not exists (select 1 from public.learning_exam_attempts), 'đầu vào sai / lỗi hệ thống không để lại lượt nào');
end $$;

-- ── 5) Một đáp án: chấm + LƯU; phản hồi không chứa đáp án; gọi lại cùng request_id không tạo lượt thừa ──
do $$ declare r jsonb; r2 jsonb; n int; rid uuid := gen_random_uuid(); begin
  r := q.ex('B', 2, 'E.1', '{b}', rid);
  perform q.ok((r ->> 'correct')::boolean and (r ->> 'score')::numeric = 2 and (r ->> 'max_score')::numeric = 2 and (r ->> 'attempt_no')::int = 1
               and r ->> 'already_answered' = 'false' and r ->> 'request_id' = rid::text, 'B chọn đúng E.1 → 2/2, lượt 1');
  perform q.ok((select array_agg(k order by k) from jsonb_object_keys(r) k) = '{already_answered,answered,answered_at,attempt_no,choices,correct,max_score,request_id,score}',
               'phản hồi chỉ có kết quả của chính mình — không lộ đáp án/tham chiếu');
  select count(*) into n from public.learning_exam_attempts where learner_user_id = q.u('B');
  r2 := q.ex('B', 2, 'E.1', '{b}', rid);
  perform q.ok(r2 ->> 'already_answered' = 'true' and (r2 ->> 'score')::numeric = 2 and (r2 ->> 'attempt_no')::int = 1
               and (select count(*) from public.learning_exam_attempts where learner_user_id = q.u('B')) = n,
               'nộp lại CÙNG request_id (mạng đứt / bấm đúp / đổi máy) → trả đúng lượt đã lưu, KHÔNG thêm lượt');
  r2 := q.ex('B', 2, 'E.1', '{a}', rid);
  perform q.ok(r2 ->> 'already_answered' = 'true' and (r2 ->> 'correct')::boolean and r2 -> 'choices' = '["b"]'::jsonb,
               'gọi lại cùng request_id với đáp án khác → vẫn trả lượt đã lưu (không bị ghi đè)');
  perform q.as_user('B');
  perform q.fails(format($s$ select public.lt_answer_exam(%L, 2, 'E.2', '{a}', %L) $s$, q.th1(), rid), 'cùng request_id nhưng khác câu → LT_BAD_ANSWER', 'LT_BAD_ANSWER');
  perform q.reset();
  -- A chọn sai, rồi LÀM LẠI không cần xin phép (request_id mới) → lượt 2 đúng
  r := q.ex('A', 2, 'E.1', '{a}');
  perform q.ok(not (r ->> 'correct')::boolean and (r ->> 'score')::numeric = 0 and (r ->> 'attempt_no')::int = 1, 'A chọn sai E.1 → 0/2, lượt 1');
  r2 := q.ex('A', 2, 'E.1', '{b}');
  perform q.ok(r2 ->> 'already_answered' = 'false' and (r2 ->> 'correct')::boolean and (r2 ->> 'score')::numeric = 2 and (r2 ->> 'attempt_no')::int = 2,
               'A bấm «Làm lại» (không cần Thầy mở) → lượt 2 được chấm và lưu: 2/2');
  perform q.ok((select count(*) from public.learning_exam_attempts where learner_user_id = q.u('A') and checkpoint_id = 'E.1') = 2
           and (select answer -> 'choices' from public.learning_exam_attempts where learner_user_id = q.u('A') and checkpoint_id = 'E.1' and attempt_no = 1) = '["a"]'::jsonb,
               'lịch sử còn nguyên: lượt 1 (đáp án a, 0 điểm) vẫn nằm đó');
  perform q.ok((select question ->> 'audio' from public.learning_exam_attempts where learner_user_id = q.u('A') and checkpoint_id = 'E.1' and attempt_no = 1) = 'tai-nguyen/x.m4a'
           and (select question -> 'reference' ->> 'tempo' from public.learning_exam_attempts where learner_user_id = q.u('A') and checkpoint_id = 'E.1' and attempt_no = 1) = '70',
           'mỗi lượt lưu bản chụp câu hỏi + mẫu tham chiếu (dữ liệu cho AI về sau)');
end $$;

-- ── 6) Nhiều đáp án: đúng CẢ TẬP ──
do $$ declare r jsonb; begin
  r := q.ex('A', 2, 'E.2', '{a,b}');
  perform q.ok(not (r ->> 'correct')::boolean and (r ->> 'score')::numeric = 0 and (r ->> 'max_score')::numeric = 3, 'A thiếu 1 ý → sai, 0/3');
  r := q.ex('B', 2, 'E.2', '{c,a,b}');
  perform q.ok((r ->> 'correct')::boolean and (r ->> 'score')::numeric = 3, 'B đủ tập (thứ tự bất kỳ) → đúng 3/3');
end $$;

-- ── 7) Ràng buộc ở tầng dữ liệu: không trùng mã yêu cầu, không trùng số lượt ──
do $$ begin
  perform q.reset();
  perform q.fails($s$ insert into public.learning_exam_attempts (learner_user_id, content_key, program_code, session_no, checkpoint_id, attempt_no, request_id, question, answer, correct, score, max_score)
                     values ('bbbbbbbb-0000-4000-8000-00000000000b', 'C:SOLO01:2:E.1', 'SOLO01', 2, 'E.1', 1, gen_random_uuid(), '{}', '{}', true, 2, 2) $s$, 'không trùng số lượt / người / câu', 'learning_exam_attempts_no_uq');
  perform q.fails($s$ insert into public.learning_exam_attempts (learner_user_id, content_key, program_code, session_no, checkpoint_id, attempt_no, request_id, question, answer, correct, score, max_score)
                     select learner_user_id, content_key, program_code, session_no, checkpoint_id, 99, request_id, '{}', '{}', true, 2, 2 from public.learning_exam_attempts limit 1 $s$, 'không trùng request_id / người', 'learning_exam_attempts_request_uq');
end $$;

-- ── 8) Điểm của chính mình = lượt GẦN NHẤT (đổi máy vẫn thấy); Thầy xem cả lớp ──
do $$ declare st jsonb; res jsonb; begin
  perform q.as_user('B'); st := public.lt_exam_state(q.th1(), 2); perform q.reset();
  perform q.ok(jsonb_array_length(st -> 'items') = 2 and (st ->> 'total')::numeric = 5 and (st ->> 'max_total')::numeric = 5, 'B thấy điểm của mình từ máy chủ: 2 câu, 5/5');
  perform q.as_user('A'); st := public.lt_exam_state(q.th1(), 2); perform q.reset();
  perform q.ok(jsonb_array_length(st -> 'items') = 2 and (st ->> 'total')::numeric = 2 and (st ->> 'max_total')::numeric = 5
               and (select (i ->> 'attempt_no')::int = 2 and (i ->> 'score')::numeric = 2 and (i ->> 'request_id') is not null from jsonb_array_elements(st -> 'items') i where i ->> 'checkpoint_id' = 'E.1'),
               'A thấy 2/5: E.1 lấy lượt GẦN NHẤT (lượt 2, 2 điểm), không lẫn điểm B');
  perform q.as_user('T'); st := public.lt_exam_state(q.th1(), 2); res := public.lt_exam_results(q.th1(), 2); perform q.reset();
  perform q.ok(jsonb_array_length(st -> 'items') = 0, 'Thầy gọi lt_exam_state → rỗng');
  perform q.ok(jsonb_array_length(res) = 2 and (select sum((r ->> 'total')::numeric) from jsonb_array_elements(res) r) = 7 and not exists (select 1 from jsonb_array_elements(res) r where r ->> 'name' is null),
               'Thầy xem kết quả cả lớp: 2 học sinh, có tên, tổng 7 điểm (lượt gần nhất của mỗi câu)');
  perform q.as_user('C'); st := public.lt_exam_state(q.th1(), 2); perform q.reset();
  perform q.ok(jsonb_array_length(st -> 'items') = 0, 'người không có quyền lớp → không thấy gì');
end $$;

-- ── 9) Câu kiểm tra KHÔNG ảnh hưởng tiến độ buổi / không vào Hàng đợi ──
do $$ begin
  perform q.reset();
  perform q.ok(not exists (select 1 from public.learning_checkpoint_passes where checkpoint_id like 'E.%'), 'không ghi learning_checkpoint_passes cho câu kiểm tra');
  perform q.ok(not exists (select 1 from public.learning_threads where checkpoint_id like 'E.%'), 'không tạo Learning Thread / Hàng đợi cho câu trắc nghiệm kiểm tra');
  perform q.ok((select completed_at from public.learning_session_progress where learner_user_id = q.u('B') and session_no = 2) is null, 'làm câu kiểm tra không tự hoàn thành buổi (Q6: không chặn / không mở thêm)');
end $$;

-- ── 10) LÀM LẠI KHÔNG GIỚI HẠN + lịch sử đầy đủ cho Thầy (không có việc gì thêm cho Thầy) ──
do $$ declare res jsonb; st jsonb; r jsonb; i int; rid uuid := gen_random_uuid(); n int; begin
  -- A làm lại E.1 nhiều lần: lượt 3 sai, rồi 6 lượt nữa (tổng 9) — không có trần
  r := q.ex('A', 2, 'E.1', '{a}', rid);
  perform q.ok((r ->> 'attempt_no')::int = 3 and not (r ->> 'correct')::boolean, 'A làm lại lượt 3 (sai) → điểm hiện tại tụt về 0/2 (lấy lượt gần nhất)');
  perform q.ok(q.ex('A', 2, 'E.1', '{a}', rid) ->> 'already_answered' = 'true'
           and (select count(*) from public.learning_exam_attempts where learner_user_id = q.u('A') and checkpoint_id = 'E.1') = 3, 'lỗi mạng khi nộp lượt 3 → nộp lại không tạo lượt thừa');
  for i in 4..9 loop perform q.ex('A', 2, 'E.1', case when i % 2 = 0 then '{b}' else '{a}' end::text[]); end loop;
  select count(*) into n from public.learning_exam_attempts where learner_user_id = q.u('A') and checkpoint_id = 'E.1';
  perform q.ok(n = 9 and (select max(attempt_no) from public.learning_exam_attempts where learner_user_id = q.u('A') and checkpoint_id = 'E.1') = 9
           and (select count(distinct attempt_no) from public.learning_exam_attempts where learner_user_id = q.u('A') and checkpoint_id = 'E.1') = 9,
               'không giới hạn số lượt: 9 lượt, số thứ tự liên tục 1..9, không thủng lỗ do lỗi');
  perform q.as_user('A'); st := public.lt_exam_state(q.th1(), 2); perform q.reset();
  perform q.ok((select (i2 ->> 'attempt_no')::int = 9 and i2 ->> 'correct' = 'false' and (i2 ->> 'score')::numeric = 0 from jsonb_array_elements(st -> 'items') i2 where i2 ->> 'checkpoint_id' = 'E.1')
           and (st ->> 'total')::numeric = 0, 'mặc định hiển thị điểm của lượt gần nhất (lượt 9, 0 điểm)');
  perform q.as_user('T'); res := public.lt_exam_results(q.th1(), 2); perform q.reset();
  perform q.ok((select jsonb_array_length(i2 -> 'attempts') = 9 and (i2 ->> 'attempt_no')::int = 9
                  and (i2 -> 'attempts' -> 0 ->> 'attempt_no')::int = 9 and (i2 -> 'attempts' -> 8 ->> 'attempt_no')::int = 1
                  and i2 -> 'attempts' -> 8 -> 'choices' = '["a"]'::jsonb and (i2 -> 'attempts' -> 0 ->> 'answered_at') is not null
                  and (i2 -> 'attempts' -> 7 ->> 'correct')::boolean and jsonb_array_length(i2 -> 'options') >= 2
                  from jsonb_array_elements(res) lr, jsonb_array_elements(lr -> 'items') i2
                 where lr ->> 'learner_id' = q.u('A')::text and i2 ->> 'checkpoint_id' = 'E.1'),
               'Thầy thấy đủ 9 lượt (mới → cũ): đáp án chọn, đúng/sai, điểm, thời gian; kèm nhãn lựa chọn');
  perform q.ok((select (lr ->> 'total')::numeric = 0 from jsonb_array_elements(res) lr where lr ->> 'learner_id' = q.u('A')::text), 'tổng điểm của A tính theo lượt gần nhất');
  perform q.ok(not (res::text like '%"reference"%') and not (res::text like '%correct_set%'), 'lịch sử không lộ khoá/đáp án chuẩn');
  perform q.as_user('A');
  perform q.fails($s$ select public.lt_exam_results('b1000000-0000-4000-8000-000000000001', 2) $s$, 'học sinh (kể cả chính chủ) không xem lịch sử', 'LT_TEACHER_ONLY');
  perform q.reset();
  perform q.ok(not exists (select 1 from pg_proc where proname = 'lt_exam_reopen' and pronamespace = 'public'::regnamespace), 'không còn hàm «Thầy mở lại» — không phát sinh việc cho Thầy');
end $$;

-- ── 11) Thầy khoá buổi → không làm được, không tốn lượt ──
do $$ declare n int; begin
  insert into tva_private.class_lesson_hold (session_id, reason) values ('51000000-0000-4000-8000-000000000002', 'test');
  select count(*) into n from public.learning_exam_attempts;
  perform q.as_user('A');
  perform q.fails($s$ select public.lt_answer_exam('b1000000-0000-4000-8000-000000000001', 2, 'E.2', '{a,b,c}', gen_random_uuid()) $s$, 'buổi bị khoá → LT_SESSION_LOCKED', 'LT_SESSION_LOCKED');
  perform q.reset();
  perform q.ok((select count(*) from public.learning_exam_attempts) = n, 'buổi khoá không ghi lượt');
  delete from tva_private.class_lesson_hold where session_id = '51000000-0000-4000-8000-000000000002';
  perform q.ok((q.ex('A', 2, 'E.2', '{a,b,c}') ->> 'attempt_no')::int = 2, 'mở khoá lại → làm lại bình thường (E.2 lượt 2)');
  perform q.ok((select count(*) from public.learning_exam_attempts) = n + 1, 'mọi lượt cũ vẫn còn, chỉ thêm đúng một lượt mới');
end $$;

-- ── 12) Xoá tài khoản: khoá ngoại learner_user_id → auth.users là ON DELETE CASCADE (lượt làm đi theo người học) ──
do $$ begin
  perform q.reset();
  perform q.ok(exists (select 1 from pg_constraint where conrelid = 'public.learning_exam_attempts'::regclass and contype = 'f'
                          and confrelid = 'auth.users'::regclass and confdeltype = 'c'), 'xoá tài khoản → lượt làm bị xoá theo (FK CASCADE tới auth.users)');
end $$;
