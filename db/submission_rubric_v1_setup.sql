-- ═══════════════════════════════════════════════════════════════════════════
-- SUBMISSION RUBRIC V1 — Chấm bài trả THEO TIÊU CHÍ (đợt 3 «nộp bài dùng chung»).
-- Thiết kế: docs/THIET-KE-NOP-BAI-DUNG-CHUNG.md mục 3.3. Rollback: db/submission_rubric_v1_rollback.sql.
-- Preflight/postflight (read-only): db/submission_rubric_v1_{preflight,postflight}.sql. Test: scripts/test-submission-rubric-db.sh.
--
-- THUẦN BỔ SUNG: 1 bảng + 3 hàm. KHÔNG thay hàm nào đang chạy (lt_respond, lt_submit_checkpoint, lsp_try_complete… giữ nguyên md5).
--   lt_grade GỌI lt_respond trong cùng giao dịch → Đạt / Cần làm lại / mở buổi kế chạy ĐÚNG như cũ (trigger khi passed_at đổi).
--
-- Quy tắc:
--   • Tiêu chí là DỮ LIỆU của giáo trình: khối checkpoint có `rubric: [{id, ten, diem, goiY?}]` (1–10 tiêu chí, điểm nguyên 1–100).
--     Máy chủ đọc từ blocks ĐÃ XUẤT BẢN; không có rubric → lt_grade từ chối (Thầy dùng lt_respond như cũ).
--   • Thầy chấm MỖI tiêu chí 0..điểm tối đa (bước 0,5); tổng = tổng điểm các tiêu chí (máy chủ tính, không tin client).
--   • Mỗi lần chấm là MỘT DÒNG MỚI (learning_grades), kèm BẢN CHỤP tiêu chí lúc chấm + lượt nộp được chấm. Không sửa/xoá: chấm lại = thêm dòng.
--     Học sinh nộp lại nhiều lần → mỗi lượt nộp có kết quả chấm riêng (lịch sử đầy đủ).
--   • Điểm KHÔNG chặn mở buổi kế (Q6): chỉ quyết định Đạt/Làm lại của Thầy mới mở buổi như cũ.
--   • Xem điểm: chính chủ và Thầy. Bạn cùng lớp KHÔNG thấy điểm (dù bài ở chế độ lớp).
--   • Chưa gọi AI. grader_kind dành sẵn 'ai_proposal' cho đợt sau (học sinh chỉ thấy dòng 'teacher').
-- Idempotent. CHẠY bằng scripts/prod-db.py (file KHÔNG có begin/commit).
-- ═══════════════════════════════════════════════════════════════════════════
set local lock_timeout = '5s';

do $gate$
declare k text; drift text[] := '{}';
begin
  foreach k in array array['is_teacher', 'lt_respond', 'lt_can_view', 'social_class_is_member'] loop
    if not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = k) then drift := drift || format('thiếu hàm %s', k); end if;
  end loop;
  foreach k in array array['learning_threads', 'learning_thread_events', 'class_lesson_content', 'class_sessions'] loop
    if to_regclass('public.' || k) is null then drift := drift || format('thiếu bảng %s', k); end if;
  end loop;
  if cardinality(drift) > 0 then raise exception 'DỪNG — production khác repo: %', array_to_string(drift, '; '); end if;
end $gate$;

create table if not exists public.learning_grades (
  id                uuid primary key default gen_random_uuid(),
  thread_id         uuid not null references public.learning_threads(id) on delete cascade,
  submission_event_id uuid not null references public.learning_thread_events(id) on delete cascade,   -- lượt nộp được chấm
  response_event_id uuid not null references public.learning_thread_events(id) on delete cascade,     -- lượt phản hồi của Thầy đi kèm
  grader_user_id    uuid not null references auth.users(id) on delete cascade,
  grader_kind       text not null default 'teacher' check (grader_kind in ('teacher', 'ai_proposal')),
  checkpoint_id     text not null,
  rubric            jsonb not null,                       -- bản chụp [{id, ten, diem}] lúc chấm
  scores            jsonb not null,                       -- {criterion_id: điểm}
  total             numeric(6,1) not null check (total >= 0),
  max_total         numeric(6,1) not null check (max_total > 0),
  comment           text not null default '',
  verdict           text check (verdict is null or verdict in ('pass', 'retry')),
  created_at        timestamptz not null default clock_timestamp(),
  check (total <= max_total)
);
create index if not exists learning_grades_thread_idx on public.learning_grades (thread_id, created_at);
alter table public.learning_grades enable row level security;     -- không policy, không grant: chỉ qua RPC
revoke all on table public.learning_grades from public, anon, authenticated;

-- Tiêu chí của MỘT bài trả (blocks ĐÃ XUẤT BẢN): trả mảng [{id, ten, diem}] đã chuẩn hoá, hoặc NULL nếu không có / sai luật.
create or replace function public.cl_checkpoint_rubric(p_class uuid, p_session_no int, p_checkpoint_id text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_raw jsonb; v_out jsonb := '[]'::jsonb; c jsonb; v_ids text[] := '{}'; v_n int;
begin
  select b -> 'rubric' into v_raw
    from public.class_sessions s
    join public.class_lesson_content lc on lc.session_id = s.id and lc.status = 'published'
    cross join lateral jsonb_array_elements(lc.blocks) b
   where s.class_id = p_class and s.session_number = p_session_no and s.event_type = 'lesson'
     and jsonb_typeof(b) = 'object' and b ->> 'kind' = 'checkpoint' and b ->> 'id' = p_checkpoint_id
   limit 1;
  if v_raw is null or jsonb_typeof(v_raw) <> 'array' then return null; end if;
  v_n := jsonb_array_length(v_raw);
  if v_n < 1 or v_n > 10 then return null; end if;
  for c in select value from jsonb_array_elements(v_raw) loop
    if jsonb_typeof(c) <> 'object' or jsonb_typeof(c -> 'id') <> 'string' or jsonb_typeof(c -> 'ten') <> 'string' or jsonb_typeof(c -> 'diem') <> 'number'
       or (c ->> 'id') !~ '^[0-9A-Za-z][0-9A-Za-z_-]{0,15}$' or btrim(c ->> 'ten') = '' or length(c ->> 'ten') > 80
       or (c ->> 'diem') !~ '^[1-9][0-9]{0,2}$' or (c ->> 'diem')::int > 100 or (c ->> 'id') = any (v_ids) then
      return null;
    end if;
    v_ids := v_ids || (c ->> 'id');
    v_out := v_out || jsonb_build_array(jsonb_build_object('id', c ->> 'id', 'ten', btrim(c ->> 'ten'), 'diem', (c ->> 'diem')::int));
  end loop;
  return v_out;
end $$;

-- THẦY CHẤM: ghi điểm từng tiêu chí + nhận xét + (tuỳ chọn) Đạt / Cần làm lại, trong MỘT giao dịch.
-- Lượt nộp được chấm = lượt nộp MỚI NHẤT (chưa bị ẩn) của học sinh trong thread.
create or replace function public.lt_grade(
  p_thread_id uuid,
  p_scores    jsonb,
  p_body      text     default null,
  p_verdict   text     default null,
  p_tag_ids   bigint[] default '{}',
  p_resources jsonb    default '[]'::jsonb,
  p_media_url text     default null,
  p_media_provider text default null,
  p_external_media_id text default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_thread public.learning_threads%rowtype;
  v_rubric jsonb; c jsonb; v_key text; v_val numeric;
  v_total numeric := 0; v_max numeric := 0; v_clean jsonb := '{}'::jsonb;
  v_sub uuid; v_resp uuid; v_body text := btrim(coalesce(p_body, '')); v_grade uuid; v_prev record;
begin
  if v_uid is null or not public.is_teacher() then raise exception 'LT_TEACHER_ONLY' using errcode = '42501'; end if;
  if p_verdict is not null and p_verdict not in ('pass', 'retry') then raise exception 'LT_BAD_VERDICT' using errcode = '22023'; end if;
  if p_scores is null or jsonb_typeof(p_scores) <> 'object' then raise exception 'LT_BAD_SCORES' using errcode = '22023'; end if;

  select * into v_thread from public.learning_threads where id = p_thread_id for update;
  if not found then raise exception 'LT_NOT_FOUND' using errcode = '22023'; end if;
  if v_thread.content_kind <> 'program_checkpoint' or v_thread.class_schedule_id is null then raise exception 'LT_NO_RUBRIC' using errcode = '22023'; end if;
  v_rubric := public.cl_checkpoint_rubric(v_thread.class_schedule_id, v_thread.session_no, v_thread.checkpoint_id);
  if v_rubric is null then raise exception 'LT_NO_RUBRIC' using errcode = '22023'; end if;

  -- Mọi tiêu chí phải có điểm hợp lệ; không có khoá lạ.
  for c in select value from jsonb_array_elements(v_rubric) loop
    v_key := c ->> 'id';
    if not p_scores ? v_key or jsonb_typeof(p_scores -> v_key) <> 'number' then raise exception 'LT_BAD_SCORES' using errcode = '22023'; end if;
    v_val := (p_scores ->> v_key)::numeric;
    if v_val < 0 or v_val > (c ->> 'diem')::numeric or (v_val * 2) <> trunc(v_val * 2) then raise exception 'LT_BAD_SCORES' using errcode = '22023'; end if;
    v_total := v_total + v_val; v_max := v_max + (c ->> 'diem')::numeric;
    v_clean := v_clean || jsonb_build_object(v_key, v_val);
  end loop;
  if (select count(*) from jsonb_object_keys(p_scores)) <> jsonb_array_length(v_rubric) then raise exception 'LT_BAD_SCORES' using errcode = '22023'; end if;

  select e.id into v_sub from public.learning_thread_events e
   where e.thread_id = v_thread.id and e.author_role = 'student' and e.kind = 'submission' and e.hidden_at is null
   order by e.seq desc limit 1;
  if v_sub is null then raise exception 'LT_NO_SUBMISSION' using errcode = '22023'; end if;

  -- Bấm đúp / gọi lại y hệt trong 15 giây → trả dòng đã chấm, không thêm.
  select g.* into v_prev from public.learning_grades g
   where g.thread_id = v_thread.id and g.submission_event_id = v_sub and g.grader_user_id = v_uid and g.scores = v_clean
     and g.comment = v_body and g.verdict is not distinct from p_verdict and g.created_at > clock_timestamp() - interval '15 seconds'
   order by g.created_at desc limit 1;
  if found then
    return jsonb_build_object('grade_id', v_prev.id, 'event_id', v_prev.response_event_id, 'total', v_prev.total, 'max_total', v_prev.max_total, 'duplicate', true);
  end if;

  -- Người học cũ (app cũ) chỉ thấy chữ: nhận xét trống → ghi điểm vào lời nhắn.
  v_resp := public.lt_respond(p_thread_id, 'teacher_feedback',
              case when v_body = '' then 'Đã chấm: ' || trim(trailing '.' from trim(trailing '0' from v_total::text)) || '/' || v_max::int::text || ' điểm.' else v_body end,
              p_verdict, p_tag_ids, p_resources, p_media_url, p_media_provider, p_external_media_id);
  insert into public.learning_grades (thread_id, submission_event_id, response_event_id, grader_user_id, checkpoint_id, rubric, scores, total, max_total, comment, verdict)
  values (v_thread.id, v_sub, v_resp, v_uid, v_thread.checkpoint_id, v_rubric, v_clean, v_total, v_max, v_body, p_verdict)
  returning id into v_grade;
  return jsonb_build_object('grade_id', v_grade, 'event_id', v_resp, 'total', v_total, 'max_total', v_max, 'duplicate', false);
end $$;

-- Kết quả chấm của một cuộc trao đổi — chỉ CHÍNH CHỦ và Thầy. Lượt phản hồi bị ẩn: chỉ Thầy.
create or replace function public.lt_grades(p_thread_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_thread public.learning_threads%rowtype; v_teacher boolean := public.is_teacher();
begin
  select * into v_thread from public.learning_threads where id = p_thread_id;
  if not found or not (v_teacher or v_thread.learner_user_id = auth.uid()) then raise exception 'LT_NOT_FOUND' using errcode = '22023'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', g.id, 'submission_event_id', g.submission_event_id, 'response_event_id', g.response_event_id, 'kind', g.grader_kind,
      'rubric', g.rubric, 'scores', g.scores, 'total', g.total, 'max_total', g.max_total, 'comment', g.comment, 'verdict', g.verdict,
      'created_at', g.created_at) order by g.created_at)
      from public.learning_grades g join public.learning_thread_events e on e.id = g.response_event_id
     where g.thread_id = v_thread.id and g.grader_kind = 'teacher' and (e.hidden_at is null or v_teacher)), '[]'::jsonb);
end $$;

revoke all on function public.cl_checkpoint_rubric(uuid, int, text) from public, anon, authenticated;
revoke all on function public.lt_grade(uuid, jsonb, text, text, bigint[], jsonb, text, text, text), public.lt_grades(uuid) from public, anon;
grant execute on function public.lt_grade(uuid, jsonb, text, text, bigint[], jsonb, text, text, text), public.lt_grades(uuid) to authenticated;
comment on table public.learning_grades is 'submission_rubric_v1: kết quả chấm theo tiêu chí (chỉ thêm dòng)';
comment on function public.lt_grade(uuid, jsonb, text, text, bigint[], jsonb, text, text, text) is 'submission_rubric_v1: Thầy chấm theo tiêu chí + lt_respond trong một giao dịch';
comment on function public.lt_grades(uuid) is 'submission_rubric_v1: kết quả chấm của một thread (chủ + Thầy)';
notify pgrst, 'reload schema';
