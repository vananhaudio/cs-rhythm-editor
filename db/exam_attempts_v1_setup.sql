-- ═══════════════════════════════════════════════════════════════════════════
-- EXAM ATTEMPTS V1 — Điểm bài kiểm tra tự chấm lưu Ở MÁY CHỦ theo tài khoản (đợt 1 «nộp bài dùng chung»).
-- Thiết kế: docs/THIET-KE-NOP-BAI-DUNG-CHUNG.md (Owner duyệt 15/12/2026, Q1–Q6 theo đề xuất). Rollback: db/exam_attempts_v1_rollback.sql.
-- Preflight/postflight (read-only): db/exam_attempts_v1_{preflight,postflight}.sql.
-- Test (cluster PostgreSQL tạm, KHÔNG production): scripts/test-exam-attempts-db.sh.
--
-- THUẦN BỔ SUNG: 1 bảng + 1 cột + 4 hàm mới. KHÔNG thay hàm/bảng/policy nào đang chạy
--   → lt_answer_checkpoint (trắc nghiệm cũ), lt_submit_checkpoint, lsp_try_complete, class_learning_state GIỮ NGUYÊN.
--
-- Quy tắc:
--   • Câu kiểm tra = khối checkpoint có accepts ['exam'] (KHÔNG dùng 'quiz') + exam {no, points} + quiz {mode, question, options, audio?}.
--     App cũ không biết loại 'exam' nên không cho bấm → không mất lượt oan vì thiếu âm thanh/hình.
--   • Đáp án vẫn ở class_checkpoint_keys (chỉ máy chủ đọc). Hàm KHÔNG BAO GIỜ trả đáp án.
--   • MỘT lượt: lt_answer_exam chấm và LƯU trong cùng một giao dịch. Gọi lại (mạng đứt, bấm đúp, đổi máy) trả đúng kết quả đã lưu,
--     không chấm lại, không trừ thêm. Mọi lỗi xảy ra TRƯỚC khi ghi (không đăng nhập, buổi khoá, lựa chọn lạ…) → không tốn lượt.
--   • Thầy mở lại cho TỪNG người/câu bằng lt_exam_reopen: lượt cũ được ĐÁNH DẤU VÔ HIỆU (giữ lịch sử), người học làm lượt mới.
--   • Câu kiểm tra KHÔNG chặn mở buổi kế (Q6): không ghi learning_checkpoint_passes, không gọi lsp_try_complete.
--   • Mỗi lượt lưu bản chụp câu hỏi + câu trả lời + mẫu tham chiếu (class_checkpoint_keys.reference) để sau này đối chiếu/AI hỗ trợ chấm.
-- Idempotent. CHẠY bằng scripts/prod-db.py (prod-db sở hữu transaction — file KHÔNG có begin/commit).
-- ═══════════════════════════════════════════════════════════════════════════
set local lock_timeout = '5s';

-- ── 0) Cổng: đủ hàm/bảng phụ thuộc (không thay hàm nào nên không cần md5) ─────────────────────
do $gate$
declare k text; drift text[] := '{}';
begin
  foreach k in array array['is_teacher', 'cl_session_checkpoints', 'lsp_sync', 'class_public_identity'] loop
    if not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = k) then
      drift := drift || format('thiếu hàm %s', k);
    end if;
  end loop;
  if to_regprocedure('tva_private.can_read_class_curriculum(uuid)') is null then drift := drift || 'thiếu tva_private.can_read_class_curriculum(uuid)'::text; end if;
  if to_regprocedure('tva_private.lesson_session_released(uuid)') is null then drift := drift || 'thiếu tva_private.lesson_session_released(uuid)'::text; end if;
  foreach k in array array['class_checkpoint_keys', 'learning_checkpoint_passes', 'learning_session_progress', 'class_sessions', 'class_lesson_content', 'class_schedule'] loop
    if to_regclass('public.' || k) is null then drift := drift || format('thiếu bảng %s', k); end if;
  end loop;
  if cardinality(drift) > 0 then raise exception 'DỪNG — production khác repo: %', array_to_string(drift, '; '); end if;
end $gate$;

-- ── 1) Mẫu tham chiếu của đáp án (chỉ máy chủ): tempo, số ô, vị trí Kick/Snare… — đầu vào cho AI hỗ trợ chấm sau này ──
alter table public.class_checkpoint_keys add column if not exists reference jsonb;

-- ── 2) Lượt làm câu kiểm tra (một dòng CÒN HIỆU LỰC / người / câu; lượt bị Thầy mở lại được giữ làm lịch sử) ──
create table if not exists public.learning_exam_attempts (
  id                uuid primary key default gen_random_uuid(),
  learner_user_id   uuid not null references auth.users(id) on delete cascade,
  content_key       text not null,
  program_code      text not null check (program_code ~ '^[A-Z0-9_]{1,32}$'),
  session_no        int  not null check (session_no between 1 and 9999),
  checkpoint_id     text not null check (checkpoint_id ~ '^[0-9A-Za-z][0-9A-Za-z._-]{0,15}$'),
  class_schedule_id uuid references public.class_schedule(id) on delete set null,
  attempt_no        int  not null check (attempt_no >= 1),
  question          jsonb not null,                       -- bản chụp lúc làm: câu hỏi, lựa chọn, âm thanh, điểm, mẫu tham chiếu
  answer            jsonb not null,                       -- {"choices": [...]}
  correct           boolean not null,
  score             numeric(6,2) not null check (score >= 0),
  max_score         numeric(6,2) not null check (max_score > 0),
  created_at        timestamptz not null default clock_timestamp(),
  voided_at         timestamptz,
  voided_by         uuid,
  constraint learning_exam_attempts_key_check check (content_key = 'C:' || program_code || ':' || session_no::text || ':' || checkpoint_id),
  constraint learning_exam_attempts_score_max_check check (score <= max_score),
  constraint learning_exam_attempts_void_check check ((voided_at is null) = (voided_by is null)),
  constraint learning_exam_attempts_no_uq unique (learner_user_id, content_key, attempt_no)
);
-- Đúng MỘT lượt còn hiệu lực cho mỗi (người, câu): bảo vệ ở tầng dữ liệu, kể cả khi hai yêu cầu đến cùng lúc.
create unique index if not exists learning_exam_attempts_live_uq on public.learning_exam_attempts (learner_user_id, content_key) where voided_at is null;
create index if not exists learning_exam_attempts_class_idx on public.learning_exam_attempts (class_schedule_id, session_no) where voided_at is null;
alter table public.learning_exam_attempts enable row level security;     -- không policy, không grant: chỉ qua RPC
revoke all on table public.learning_exam_attempts from public, anon, authenticated;

-- ── 3) Chấm MỘT câu kiểm tra: máy chủ chấm + lưu; gọi lại trả kết quả đã lưu ─────────────────────
create or replace function public.lt_answer_exam(p_class uuid, p_session_no int, p_checkpoint_id text, p_choices text[])
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_cls public.class_schedule%rowtype;
  v_sid uuid; v_block jsonb; v_quiz jsonb; v_accepts jsonb; v_exam jsonb;
  v_mode text; v_opts text[]; v_choices text[]; v_correct_set text[];
  v_points numeric; v_key public.class_checkpoint_keys%rowtype;
  v_ck text; v_live public.learning_exam_attempts%rowtype; v_row public.learning_exam_attempts%rowtype;
  v_correct boolean; v_no int;
begin  -- EXAM_ATTEMPTS_V1
  if v_uid is null then raise exception 'LT_NOT_AUTHENTICATED' using errcode = '42501'; end if;
  if public.is_teacher() then raise exception 'LT_TEACHER_CANNOT_SUBMIT' using errcode = '42501'; end if;
  select * into v_cls from public.class_schedule where id = p_class;
  if not found or coalesce(v_cls.program_code, '') !~ '^[A-Z0-9_]{1,32}$' then
    raise exception 'LT_CHECKPOINT_NOT_FOUND' using errcode = '22023';
  end if;
  if not tva_private.can_read_class_curriculum(p_class) then raise exception 'LT_NO_ACCESS' using errcode = '42501'; end if;

  -- checkpoint THẬT trong blocks đã xuất bản (không tin client)
  select s.id, x.b into v_sid, v_block
    from public.class_sessions s
    join public.class_lesson_content c on c.session_id = s.id and c.status = 'published'
    cross join lateral jsonb_array_elements(c.blocks) with ordinality x(b, ord)
   where s.class_id = p_class and s.session_number = p_session_no and s.event_type = 'lesson'
     and jsonb_typeof(x.b) = 'object' and x.b ->> 'kind' = 'checkpoint' and x.b ->> 'id' = p_checkpoint_id
     and coalesce(x.b ->> 'id', '') ~ '^[0-9A-Za-z][0-9A-Za-z._-]{0,15}$'
   order by x.ord limit 1;
  if v_sid is null then raise exception 'LT_CHECKPOINT_NOT_FOUND' using errcode = '22023'; end if;
  if not tva_private.lesson_session_released(v_sid) then raise exception 'LT_SESSION_LOCKED' using errcode = '42501'; end if;
  v_accepts := v_block -> 'accepts'; v_quiz := v_block -> 'quiz'; v_exam := v_block -> 'exam';
  if coalesce(jsonb_typeof(v_accepts), '') <> 'array' or not (v_accepts ? 'exam') or coalesce(jsonb_typeof(v_quiz), '') <> 'object'
     or coalesce(jsonb_typeof(v_exam), '') <> 'object' or coalesce(v_exam ->> 'points', '') !~ '^[0-9]{1,3}(\.[0-9]{1,2})?$'
     or (v_exam ->> 'points')::numeric <= 0 then
    raise exception 'LT_NOT_EXAM' using errcode = '22023';
  end if;
  v_points := (v_exam ->> 'points')::numeric;
  v_mode := v_quiz ->> 'mode';
  if v_mode is null or v_mode not in ('single', 'multiple') or coalesce(jsonb_typeof(v_quiz -> 'options'), '') <> 'array' then
    raise exception 'LT_NOT_EXAM' using errcode = '22023';
  end if;
  select array_agg(o ->> 'id') into v_opts from jsonb_array_elements(v_quiz -> 'options') o where jsonb_typeof(o) = 'object';

  v_ck := 'C:' || v_cls.program_code || ':' || p_session_no::text || ':' || p_checkpoint_id;
  perform pg_advisory_xact_lock(hashtextextended('learning_exam:' || v_uid::text || ':' || v_ck, 0));

  -- ĐÃ có lượt còn hiệu lực → trả đúng kết quả đã lưu (gọi lại sau lỗi mạng / bấm đúp / đổi máy; không chấm lại, không trừ thêm)
  select * into v_live from public.learning_exam_attempts where learner_user_id = v_uid and content_key = v_ck and voided_at is null;
  if found then
    return jsonb_build_object('answered', true, 'already_answered', true, 'correct', v_live.correct, 'score', v_live.score, 'max_score', v_live.max_score,
                              'attempt_no', v_live.attempt_no, 'choices', v_live.answer -> 'choices', 'answered_at', v_live.created_at);
  end if;

  -- lựa chọn gửi lên: có, không trùng, không rỗng, đều là lựa chọn THẬT; single = đúng 1
  select array_agg(distinct x order by x) into v_choices from unnest(p_choices) x;
  if v_choices is null or cardinality(p_choices) > 20 or cardinality(v_choices) <> cardinality(p_choices)
     or exists (select 1 from unnest(p_choices) x where x is null or not (x = any(coalesce(v_opts, '{}'))))
     or (v_mode = 'single' and cardinality(v_choices) <> 1) then
    raise exception 'LT_BAD_ANSWER' using errcode = '22023';
  end if;

  -- buổi phải ĐÃ MỞ với người học (đồng bộ lười như lt_answer_checkpoint)
  perform public.lsp_sync(v_uid, p_class, v_cls.program_code);
  if not exists (select 1 from public.learning_session_progress p
                 where p.learner_user_id = v_uid and p.program_code = v_cls.program_code and p.session_no = p_session_no) then
    raise exception 'LT_SESSION_LOCKED' using errcode = '42501';
  end if;

  select * into v_key from public.class_checkpoint_keys where session_id = v_sid and checkpoint_id = p_checkpoint_id;
  if not found or v_key.mode <> v_mode or exists (select 1 from unnest(v_key.correct) k where not (k = any(coalesce(v_opts, '{}')))) then
    raise exception 'LT_QUIZ_NOT_READY' using errcode = '22023';   -- giáo trình xuất bản thiếu/lệch đáp án: không chấm bừa, KHÔNG tốn lượt
  end if;

  select array_agg(distinct k order by k) into v_correct_set from unnest(v_key.correct) k;
  v_correct := v_choices = v_correct_set;                          -- multiple: đúng CẢ TẬP

  select coalesce(max(a.attempt_no), 0) + 1 into v_no from public.learning_exam_attempts a where a.learner_user_id = v_uid and a.content_key = v_ck;
  insert into public.learning_exam_attempts
    (learner_user_id, content_key, program_code, session_no, checkpoint_id, class_schedule_id, attempt_no, question, answer, correct, score, max_score)
  values (v_uid, v_ck, v_cls.program_code, p_session_no, p_checkpoint_id, p_class, v_no,
          jsonb_build_object('block_md5', md5(v_block::text), 'question', v_quiz -> 'question', 'mode', v_mode, 'options', v_quiz -> 'options',
                             'audio', v_quiz -> 'audio', 'exam', v_exam, 'reference', v_key.reference),
          jsonb_build_object('choices', to_jsonb(v_choices)), v_correct, case when v_correct then v_points else 0 end, v_points)
  returning * into v_row;

  return jsonb_build_object('answered', true, 'already_answered', false, 'correct', v_row.correct, 'score', v_row.score, 'max_score', v_row.max_score,
                            'attempt_no', v_row.attempt_no, 'choices', v_row.answer -> 'choices', 'answered_at', v_row.created_at);
end $$;

-- ── 4) Kết quả CỦA CHÍNH MÌNH trong một buổi (thay điểm nhớ trên máy) ──────────────────────────
create or replace function public.lt_exam_state(p_class uuid, p_session_no int)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_prog text;
begin
  if v_uid is null then raise exception 'LT_NOT_AUTHENTICATED' using errcode = '42501'; end if;
  select program_code into v_prog from public.class_schedule where id = p_class;
  if v_prog is null or v_prog !~ '^[A-Z0-9_]{1,32}$' then return jsonb_build_object('items', '[]'::jsonb, 'total', 0, 'max_total', 0); end if;
  if public.is_teacher() or not tva_private.can_read_class_curriculum(p_class) then
    return jsonb_build_object('items', '[]'::jsonb, 'total', 0, 'max_total', 0);
  end if;
  return (
    select jsonb_build_object(
      'items', coalesce(jsonb_agg(jsonb_build_object('checkpoint_id', a.checkpoint_id, 'correct', a.correct, 'score', a.score, 'max_score', a.max_score,
                                                     'attempt_no', a.attempt_no, 'choices', a.answer -> 'choices', 'answered_at', a.created_at)
                                  order by a.created_at), '[]'::jsonb),
      'total', coalesce(sum(a.score), 0), 'max_total', coalesce(sum(a.max_score), 0))
    from public.learning_exam_attempts a
    where a.learner_user_id = v_uid and a.program_code = v_prog and a.session_no = p_session_no and a.voided_at is null);
end $$;

-- ── 5) Thầy: kết quả cả lớp trong một buổi + LỊCH SỬ các lượt làm ──────────────────────────────
-- Quyền: is_teacher() — cùng mô hình với lt_respond (hệ thống chưa có "Thầy riêng của từng lớp"); chỉ thấy lượt thuộc lớp p_class.
-- Mỗi câu của mỗi học sinh: kết quả HIỆN TẠI (hoặc kết quả gần nhất nếu Thầy đã mở lại và học sinh chưa làm lại: reopened=true)
-- + attempts = mọi lượt (cả lượt đã vô hiệu) kèm đáp án đã chọn và thời gian. Tổng điểm chỉ cộng lượt đang hiệu lực.
create or replace function public.lt_exam_results(p_class uuid, p_session_no int)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_prog text;
begin
  if auth.uid() is null or not public.is_teacher() then raise exception 'LT_TEACHER_ONLY' using errcode = '42501'; end if;
  select program_code into v_prog from public.class_schedule where id = p_class;
  if v_prog is null then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(l.r order by l.r ->> 'name', l.r ->> 'learner_id') from (
      select jsonb_build_object(
        'learner_id', c.learner_user_id,
        'name', coalesce((select i.name from public.class_public_identity(c.learner_user_id) i limit 1), 'Học viên'),
        'total', sum(case when c.reopened then 0 else c.score end), 'max_total', sum(case when c.reopened then 0 else c.max_score end),
        'items', jsonb_agg(c.item order by c.checkpoint_id)) as r
      from (
        select a.learner_user_id, a.checkpoint_id,
               (bool_and(a.voided_at is not null)) as reopened,
               coalesce(max(a.score) filter (where a.voided_at is null), 0) as score,
               coalesce(max(a.max_score) filter (where a.voided_at is null), 0) as max_score,
               jsonb_build_object(
                 'checkpoint_id', a.checkpoint_id,
                 'reopened', bool_and(a.voided_at is not null),
                 'correct', (array_agg(a.correct order by a.voided_at is null desc, a.attempt_no desc))[1],
                 'score', (array_agg(a.score order by a.voided_at is null desc, a.attempt_no desc))[1],
                 'max_score', (array_agg(a.max_score order by a.voided_at is null desc, a.attempt_no desc))[1],
                 'attempt_no', (array_agg(a.attempt_no order by a.voided_at is null desc, a.attempt_no desc))[1],
                 'answered_at', (array_agg(a.created_at order by a.voided_at is null desc, a.attempt_no desc))[1],
                 'options', (array_agg(a.question -> 'options' order by a.attempt_no desc))[1],
                 'attempts', jsonb_agg(jsonb_build_object(
                    'attempt_no', a.attempt_no, 'choices', a.answer -> 'choices', 'correct', a.correct, 'score', a.score, 'max_score', a.max_score,
                    'answered_at', a.created_at, 'voided_at', a.voided_at) order by a.attempt_no desc)) as item
          from public.learning_exam_attempts a
         where a.class_schedule_id = p_class and a.program_code = v_prog and a.session_no = p_session_no
         group by a.learner_user_id, a.checkpoint_id) c
      group by c.learner_user_id) l), '[]'::jsonb);
end $$;

-- ── 6) Thầy mở lại MỘT câu cho MỘT người (vd lỗi kỹ thuật phía học sinh): lượt cũ vô hiệu, giữ lịch sử ──────
create or replace function public.lt_exam_reopen(p_learner uuid, p_class uuid, p_session_no int, p_checkpoint_id text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_prog text; v_ck text; v_id uuid;
begin
  if v_uid is null or not public.is_teacher() then raise exception 'LT_TEACHER_ONLY' using errcode = '42501'; end if;
  select program_code into v_prog from public.class_schedule where id = p_class;
  if v_prog is null then raise exception 'LT_CHECKPOINT_NOT_FOUND' using errcode = '22023'; end if;
  v_ck := 'C:' || v_prog || ':' || p_session_no::text || ':' || coalesce(p_checkpoint_id, '');
  perform pg_advisory_xact_lock(hashtextextended('learning_exam:' || p_learner::text || ':' || v_ck, 0));
  update public.learning_exam_attempts set voided_at = clock_timestamp(), voided_by = v_uid
   where learner_user_id = p_learner and content_key = v_ck and voided_at is null and class_schedule_id = p_class   -- chỉ lượt thuộc lớp này
  returning id into v_id;
  if v_id is null then raise exception 'LT_NOT_FOUND' using errcode = '22023'; end if;
  return jsonb_build_object('reopened', true, 'attempt_id', v_id);
end $$;

-- ── 7) Quyền: chỉ authenticated; anon/public không gọi được ────────────────────────────────────
revoke all on function public.lt_answer_exam(uuid, int, text, text[]) from public, anon;
revoke all on function public.lt_exam_state(uuid, int) from public, anon;
revoke all on function public.lt_exam_results(uuid, int) from public, anon;
revoke all on function public.lt_exam_reopen(uuid, uuid, int, text) from public, anon;
grant execute on function public.lt_answer_exam(uuid, int, text, text[]) to authenticated;
grant execute on function public.lt_exam_state(uuid, int) to authenticated;
grant execute on function public.lt_exam_results(uuid, int) to authenticated;
grant execute on function public.lt_exam_reopen(uuid, uuid, int, text) to authenticated;

notify pgrst, 'reload schema';
