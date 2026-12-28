-- =====================================================================
-- RLS SETUP — Thầy Văn Anh Guitar LMS (wojmdilyflffvdtpovmq)
-- Mục tiêu: chặn anon key (ai cũng có trong bundle JS) đọc/ghi/xóa dữ liệu.
--
-- Chiến lược (mức nền — siết theo từng-hàng là bước SAU, tách riêng):
--   1. Bật RLS trên MỌI bảng public.
--   2. Hầu hết bảng -> role 'authenticated' TOÀN QUYỀN (thầy + học viên dùng như cũ).
--      NGOẠI LỆ app_users -> authenticated CHỈ ĐƯỢC ĐỌC (không cho học viên tự
--      UPDATE role='admin' để leo quyền; đổi role chỉ qua SQL/service_role).
--   3. CHỈ 6 bảng nội dung (không PII) -> role 'anon' ĐƯỢC SELECT.
--      anon KHÔNG được ghi/xóa bất cứ đâu, KHÔNG đọc bảng PII.
--   * Bảng tự-quản-RLS (edu_groups/edu_group_members/edu_group_claim_tokens của
--     tính năng "Cộng đồng") có policy HẸP riêng do migration của nó đặt —
--     vòng lặp dưới BỎ QUA, không áp policy rộng lên chúng.
--
-- edu_students / student_taps / flow_progress KHÔNG cho anon đọc — app đã
-- được sửa (deploy) để không còn đọc chúng khi chưa đăng nhập.
--
-- Idempotent: chạy lại nhiều lần vô hại. delete_my_account là SECURITY
-- DEFINER (owner postgres) nên RLS không chặn — giữ nguyên.
-- =====================================================================

-- ── KIỂM TRA TRƯỚC: nếu trả về dòng nào, BÁO LẠI, đừng chạy phần dưới ──
-- (loop bật RLS cần role chạy SQL là chủ sở hữu bảng; Supabase editor = postgres)
--   SELECT tablename, tableowner FROM pg_tables
--   WHERE schemaname = 'public' AND tableowner <> 'postgres';

-- ── STEP 1: Bật RLS trên mọi bảng public ──
DO $$
DECLARE t record;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public'
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', t.tablename);
  END LOOP;
END $$;

-- ── STEP 2+3: XÓA SẠCH policy cũ + tạo lại policy sạch ──
-- (xóa MỌI policy hiện có trên từng bảng — gồm policy rác cũ cho anon/public
--  tên lạ — rồi tạo lại đúng những policy cần. Đây là điểm khác bản đầu:
--  bản đầu chỉ xóa policy do nó đặt tên nên policy rác cũ vẫn sót, vẫn lộ.)
DO $$
DECLARE
  t record;
  p record;
  -- 6 bảng nội dung (KHÔNG PII) được anon đọc:
  content_tables text[] := ARRAY[
    'edu_courses', 'edu_modules', 'edu_course_lessons',
    'edu_tools', 'flows', 'timming_songs'
  ];
  -- Bảng tự quản RLS riêng (policy hẹp do migration tính năng đặt) — BỎ QUA:
  self_managed text[] := ARRAY[
    -- Thư viện theo tác phẩm (db/music_library_v1_setup.sql): bảng ĐÓNG, chỉ RPC music_*; kho MusicXML có policy HẸP riêng.
    -- Áp policy rộng = học viên đọc phiên bản giới hạn, sửa/gỡ bài trong kho.
    'musicxml_library', 'music_works', 'music_work_items', 'music_xml_versions', 'music_xml_current',
    'music_product_access', 'music_events', 'music_function_patches', 'music_match_decisions',
    -- Bản phối của tác phẩm (db/music_arrangement_v1_setup.sql): bảng ĐÓNG, chỉ RPC music_arr_*.
    'music_arrangements', 'music_arrangement_versions',
    -- Nguồn gốc bản chuẩn hóa (db/music_xml_variant_v1_setup.sql): bảng ĐÓNG, chỉ RPC music_xml_variant_*.
    'music_xml_variants',
    -- App Update Manager V1 (db/app_update_v1_setup.sql): bảng ĐÓNG, chỉ RPC app_update_policy_* đọc/ghi.
    'app_update_policy', 'app_update_policy_log',
    -- 1001 Câu chuyện (db/story_security_lat0_setup.sql): quyền hẹp riêng — áp policy rộng = mở lại lỗ hổng.
    'story_chunks', 'story_private', 'story_categories', 'story_series', 'categories', 'series',
    'edu_groups', 'edu_group_members', 'edu_group_claim_tokens',
    -- Bản tin hôm nay (db/home_feed_v2.sql): anon/auth chỉ ĐỌC item published; teacher mới ghi.
    'home_feed_items',
    -- Share Note V1 (db/share_note_v1_setup.sql): bảng ĐÓNG, chỉ RPC share_note_* (SECURITY DEFINER) đọc/ghi — áp policy rộng = lộ câu hỏi của học viên.
    'share_notes',
    -- Server-driven learning state (db/learning_state_setup.sql): cấu hình hành trình/tiên quyết —
    -- mọi người đọc, chỉ teacher ghi. ĐỪNG áp policy rộng (học viên sẽ sửa được hành trình).
    'journey_tracks', 'journey_curriculum', 'course_prereqs',
    -- Class membership (db/class_membership_setup.sql): catalog nhãn quyền lợi — mọi người đọc,
    -- chỉ teacher ghi. Chỉ để hiển thị, KHÔNG phải bảng quyền.
    'membership_benefits',
    -- Chặng của lớp (db/class_model_t3_t4.sql): mọi người đọc, teacher ghi.
    'class_stages',
    -- Kho tri thức (db/kho_tri_thuc_setup.sql): CHỈ authenticated đọc published; teacher mới ghi.
    'knowledge_videos',
    -- Content Access Policy (db/content_access_policy_setup.sql): anon/auth đọc
    -- nội dung visible; teacher/admin mới ghi. ĐỪNG áp policy rộng lên các bảng này,
    -- nếu không học viên authenticated có thể tự sửa required_tier/visibility.
    'edu_courses', 'edu_modules', 'edu_course_lessons',
    'student_action_logs',
    -- Thư viện bài hát Nhịp Phách (db/nhipphach_library_setup.sql): đọc theo
    -- capability library.read, ghi theo library.save; phiên bản BẤT BIẾN (trigger
    -- chặn UPDATE/DELETE). Áp policy rộng lên đây là cho học viên sửa kho của thầy.
    'nhipphach_scores', 'nhipphach_score_versions',
    -- Band — Tuyển thành viên V1 (db/band_recruit_v1_setup.sql): RLS bật, KHÔNG policy; khách/học viên
    -- chỉ đi qua RPC band_* (SECURITY DEFINER). Áp policy rộng = mọi tài khoản đọc SĐT ứng viên.
    'bands', 'band_recruitments', 'band_rule_versions', 'band_applications', 'band_members', 'band_member_roles',
    -- Class UGC Safety V1 (db/class_ugc_safety_v1_setup.sql): RLS bật, KHÔNG policy; báo cáo/chặn/đồng ý/từ cấm chỉ đi qua RPC
    -- (SECURITY DEFINER). Áp policy rộng = học viên đọc báo cáo của nhau, tự sửa trạng thái báo cáo hoặc gỡ từ cấm.
    'class_reports', 'class_user_blocks', 'class_ugc_consent', 'class_ugc_blocklist',
    -- Thư viện hợp âm chuẩn hoá V1 (db/chord_library_v1_setup.sql): RLS bật, KHÔNG policy; mọi thứ đi qua
    -- RPC chord_sheet_* (SECURITY DEFINER). Áp policy rộng = học viên đọc bản private của nhau.
    'chord_sheets', 'chord_sheet_versions',
    -- Extraction PDF → chord-extraction/1 (db/chord_library_v1_3_extractions_setup.sql): cùng khuôn — RLS bật, KHÔNG policy,
    -- chỉ RPC chord_extraction_* (SECURITY DEFINER, quyền review). Áp policy rộng = mọi tài khoản đọc/ghi kết quả đọc nguồn.
    'chord_sheet_extractions',
    -- Preset công cụ Nhịp Phách (db/nhipphach_presets_setup.sql): dữ liệu THEO
    -- TÀI KHOẢN, policy hẹp `user_id = auth.uid() AND is_teacher()`. ĐỪNG áp
    -- policy rộng lên hai bảng này — làm thế là mọi người đọc preset của nhau.
    'nhipphach_presets', 'nhipphach_prefs',
    -- Lịch sử xử lý Nhịp Phách (db/nhipphach_jobs_setup.sql): cũng theo tài khoản.
    'nhipphach_jobs', 'nhipphach_job_items',
    -- Ma trận quyền tính năng (db/nhipphach_capabilities_setup.sql): CHỈ thầy
    -- đọc và sửa. Áp policy rộng lên đây là học viên tự bật quyền cho mình.
    'tool_capabilities',
    -- Trang tuyển sinh class.vananhaudio.com — policy HẸP riêng (xem db/class_tuyensinh_setup.sql).
    -- articles: anon đọc bài published. leads: anon CHỈ ghi (không đọc). ĐỪNG để vòng lặp áp policy rộng.
    'articles', 'leads',
    -- Quyền mở khoá từng khoá: authenticated ĐỌC, chỉ thầy GHI (xem db/course_access_setup.sql)
    'edu_course_access',
    -- Strum Score học sinh tự soạn: mỗi HS chỉ CRUD bài của mình, thầy chỉ đọc (xem db/student_strum_drafts.sql)
    'student_strum_drafts',
    -- Lịch lớp: anon ĐƯỢC ĐỌC (trang tuyển sinh /class) — policy cs_anon_read + cs_auth_all
    -- do db/class_schedule_setup.sql đặt. ĐỪNG để vòng lặp xoá cs_anon_read (mất lịch công khai).
    'class_schedule',
    -- Gói đăng ký (Đợt 1 — db/packages_setup.sql): policy hẹp riêng (authenticated đọc, thầy ghi)
    'packages', 'student_packages', 'student_package_history',
    -- Buổi học: dữ liệu vận hành nội bộ, chỉ authenticated (policy cses_auth_all
    -- do db/journey_os_stage1.sql đặt) — giữ nguyên, anon không đọc.
    'class_sessions',
    -- Lớp đang học Step 2C: policy membership + curriculum entitlement riêng.
    -- Không để script nền áp authenticated ALL lên giáo trình/quyền.
    -- ('class_stages' đã nằm ở nhóm "Chặng của lớp" phía trên.)
    'class_lesson_content', 'class_curriculum_access',
    -- 1001 Câu chuyện cùng Guitar (/story): anon CHỈ đọc bài published;
    -- người kể chỉ CRUD bài của mình khi chưa gửi biên tập; thầy toàn quyền.
    -- Policy hẹp do db/story_setup.sql đặt — ĐỪNG để vòng lặp áp policy rộng
    -- (sẽ cho học sinh sửa bài của nhau + tự xuất bản).
    'stories', 'story_comments',
    -- Báo cáo nội dung (Guideline 1.2): ai cũng GHI được (kể cả anon),
    -- CHỈ thầy đọc/xử lý. Policy hẹp do db/story_reports.sql đặt.
    'story_reports',
    -- Class Social — bài đăng cộng đồng (db/class_social_posts_setup.sql): thành viên Class
    -- đọc; CHỈ tác giả ghi/sửa/xoá bài của mình. Áp policy rộng = học sinh sửa/xoá bài nhau.
    'class_posts',
    -- Class Social — bình luận/tag/đính kèm (db/class_social_learning_loop_setup.sql):
    -- thành viên đọc; tác giả ghi bình luận của mình; CHỈ thầy tạo tag + gắn tag/đính kèm.
    'class_post_comments', 'class_tags', 'class_comment_tags', 'class_comment_resources',
    -- Sản phẩm công cụ chia sẻ (db/social_bms_artifact_v1_setup.sql): chủ bài + thành viên Class ĐỌC;
    -- KHÔNG ai ghi thẳng (chỉ qua RPC). Áp policy rộng = người xem sửa/xoá bài BMS của chủ bài.
    'tool_artifacts',
    -- Lượt thích Feed (db/feed_likes_v1_setup.sql): KHÔNG policy, KHÔNG quyền bảng — chỉ ghi/đọc qua RPC feed_like_set / feed_like_summary.
    'feed_likes',
    -- Bình luận thread/publication (db/feed_comments_v2_setup.sql): KHÔNG policy/quyền bảng — chỉ RPC feed_comment_*.
    'feed_comments',
    -- Ảnh bìa hồ sơ (db/profile_media_setup.sql): thành viên Class đọc; CHỈ chính chủ ghi.
    'profile_media',
    -- Bạn bè + tường (db/class_social_friends_wall_setup.sql): friendships KHÔNG ai đọc/ghi thẳng
    -- (chỉ qua RPC); edu_students chỉ chính chủ + thầy (hết lộ email/SĐT của người khác).
    -- Áp policy rộng lại = mở lại email/SĐT mọi học sinh cho mọi tài khoản đăng nhập.
    'friendships', 'edu_students',
    -- Learning Thread P1 (db/learning_threads_p1_setup.sql): KHÔNG policy nào, REVOKE hết — mọi đọc/ghi
    -- qua RPC lt_* (SECURITY DEFINER). Áp policy rộng = học sinh đọc/sửa bài Trả/Hỏi + phản hồi của nhau.
    'learning_lesson_settings', 'learning_threads', 'learning_thread_events',
    -- Student 360 P1 (db/student_360_p1_setup.sql): KHÔNG policy, REVOKE hết — chỉ qua RPC student_360_*.
    -- Áp policy rộng = học viên đọc/sửa hồ sơ chắt lọc (kể cả mục chỉ-cho-Thầy) của nhau.
    'student_360_facts', 'student_360_fact_log',
    -- Mira cạnh màn chấm bài V1 (db/mira_grading_v1_setup.sql): băm khoá Mira + băm vé — KHÔNG policy, REVOKE hết, chỉ qua RPC mira_grading_*.
    -- Áp policy rộng = học viên đọc/ghi vé hay khoá của Thầy.
    'mira_grading_keys', 'mira_grading_tickets', 'mira_grading_pilot',
    -- Lớp của tôi V1 (db/class_checkpoints_v1_setup.sql): tiến độ buổi — KHÔNG policy, chỉ qua RPC.
    -- Áp policy rộng = học sinh tự ghi opened_at/completed_at (tự mở buổi, sửa lịch sử).
    'learning_session_progress',
    -- Quiz Checkpoint V1 (db/quiz_checkpoint_v1_setup.sql): ĐÁP ÁN trắc nghiệm + kết quả ĐẠT — KHÔNG policy, chỉ server/RPC.
    -- Áp policy rộng = học sinh đọc được đáp án và tự ghi ĐẠT.
    'class_checkpoint_keys', 'learning_checkpoint_passes', 'learning_exam_attempts',
    -- Submission Media V1 (db/submission_media_v1_setup.sql): tệp nộp bài + sổ chống trùng — KHÔNG policy, chỉ qua RPC.
    'learning_attachments', 'learning_media_submissions', 'learning_media_release',
    -- Submission Rubric V1 (db/submission_rubric_v1_setup.sql): kết quả chấm theo tiêu chí — KHÔNG policy, chỉ qua RPC.
    'learning_grades',
    -- Class System Chat V1 (db/class_system_chat_v1_setup.sql): thông báo hệ thống — KHÔNG policy, chỉ qua RPC.
    -- Áp policy rộng = học sinh đọc thông báo của nhau và tự ghi thông báo "từ hệ thống".
    'class_system_notices', 'class_system_notice_reads',
    -- Billing Foundation (BƯỚC 8A — db/billing_setup.sql): anon KHÔNG policy nào;
    -- authenticated chỉ teacher SELECT (xem Admin); mọi write qua SECURITY DEFINER
    -- functions. ĐỪNG để vòng lặp áp policy rộng (sẽ lộ dữ liệu tài chính).
    'billing_customers', 'billing_provider_customers', 'billing_products',
    'billing_subscriptions', 'billing_payments', 'billing_events',
    -- App Subscription entitlement (db/entitlements_setup.sql): học viên chỉ đọc
    -- effective entitlement qua RPC; source records chỉ teacher/admin xem/ghi.
    'student_entitlements', 'edu_enrollments', 'edu_course_lessons', 'edu_courses'
  ];
  -- Bảng authenticated CHỈ ĐƯỢC ĐỌC, không ghi (chặn tự leo quyền qua role):
  read_only_auth text[] := ARRAY['app_users'];
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public'
  LOOP
    -- Bỏ qua bảng tự-quản-RLS: giữ nguyên policy hẹp của chúng
    IF t.tablename = ANY (self_managed) THEN CONTINUE; END IF;

    -- (1) xóa MỌI policy hiện có trên bảng này
    FOR p IN SELECT policyname FROM pg_policies
             WHERE schemaname = 'public' AND tablename = t.tablename
    LOOP
      EXECUTE format('DROP POLICY %I ON public.%I;', p.policyname, t.tablename);
    END LOOP;

    -- (2) authenticated: read-only cho app_users, toàn quyền cho phần còn lại
    IF t.tablename = ANY (read_only_auth) THEN
      EXECUTE format('CREATE POLICY rls_authenticated_read ON public.%I FOR SELECT TO authenticated USING (true);',
        t.tablename);
    ELSE
      EXECUTE format('CREATE POLICY rls_authenticated_all ON public.%I FOR ALL TO authenticated USING (true) WITH CHECK (true);',
        t.tablename);
    END IF;

    -- (3) anon CHỈ SELECT, và chỉ trên bảng nội dung
    IF t.tablename = ANY (content_tables) THEN
      EXECUTE format('CREATE POLICY rls_anon_select ON public.%I FOR SELECT TO anon USING (true);',
        t.tablename);
    END IF;
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';

-- ── KIỂM TRA SAU: liệt kê policy đang có ──
--   SELECT tablename, policyname, roles, cmd
--   FROM pg_policies WHERE schemaname = 'public' ORDER BY tablename, policyname;
