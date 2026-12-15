# Nộp bài dùng chung — Đợt 1: điểm câu kiểm tra lưu ở máy chủ

Nhánh `feat/nop-bai-dot1` (xếp trên `content/dh2-chang1` @396a71e8). Thiết kế tổng: `THIET-KE-NOP-BAI-DUNG-CHUNG.md`. **Chưa phát hành.**

## Đã làm
- Loại nộp mới `accepts:['exam']` (+ `exam:{no,points}`): câu kiểm tra tự chấm MỘT lượt, điểm lưu theo tài khoản (`learning_exam_attempts`).
  App cũ không biết loại này nên KHÔNG cho học sinh làm → không thể mất lượt ở app cũ.
- RPC mới (cộng thêm, không sửa hàm cũ): `lt_answer_exam`, `lt_exam_state`, `lt_exam_results`, `lt_exam_reopen`.
  Không ghi `learning_checkpoint_passes`, không gọi `lsp_try_complete`, không chặn mở buổi kế → cơ chế Trả bài + Thầy chấm Đạt giữ nguyên.
- Không mất lượt do lỗi kỹ thuật: máy chủ trả lại kết quả đã lưu khi gọi lại; lỗi trước khi ghi không tốn lượt; app đối chiếu sau lỗi mạng; âm thanh đề chưa tải thì không cho Xác nhận; Thầy «Mở lại» từng câu (lịch sử giữ).
- Thầy xem điểm cả lớp theo buổi, kèm **Lịch sử bài làm**: mặc định chỉ hiện kết quả gần nhất; bấm «Lịch sử bài làm» thấy mọi lượt (thời gian nộp, đáp án đã chọn, đúng/sai, điểm, lượt đã bị mở lại). Khi Thầy «Mở lại», kết quả cũ GIỮ NGUYÊN và ghi «đã mở lại — chờ làm lại»; chỉ không còn cộng vào tổng. Giao diện học sinh không có lịch sử.
- Quyền xem lịch sử/mở lại: `is_teacher()` — cùng mô hình `lt_respond` (hệ thống chưa có Thầy riêng từng lớp), giới hạn trong lượt thuộc lớp được hỏi. Học sinh (kể cả chính chủ) gọi → `LT_TEACHER_ONLY`. Lịch sử không chứa đáp án chuẩn/mẫu tham chiếu.

## Thứ tự triển khai (khi Owner duyệt)
1. `prod-db.py`: preflight (`db/exam_attempts_v1_preflight.sql`) → dryrun → migrate (`exam_attempts_v1_setup.sql`) → postflight. Cổng giữ buổi đã xác minh chỉ đọc ngày 15/12 (mục dưới); chạy lại đối chiếu md5 ngay trước khi migrate.
2. Nhập khoá đáp án 2 câu vào `class_checkpoint_keys` (ngoài git).
3. Đổi `accepts` của Câu 1–2 từ `quiz` sang `exam` (nội dung) → xuất bản.
4. Web deploy; app cần bản mới (gộp phát hành app cùng đợt 2–3).

## Quay lui
`db/exam_attempts_v1_rollback.sql`: gỡ RPC; giữ bảng + điểm nếu đã có dữ liệu. Trả `accepts` về `quiz`.

## Đã kiểm / chưa kiểm
- Đã: DB trên cụm PG17 tạm (`scripts/test-exam-attempts-db.sh`), 789 test class-social (gồm 15 test mới), Chrome thật trên bản thử với máy chủ giả (`scripts/dh2/xem-truoc/kiem-nop-bai.mjs`, 14 bước).
- Chưa: production, tài khoản thật, thiết bị thật (iPhone/Android), app đóng gói.
- Câu hỏi trắc nghiệm cũ (`quiz`) giữ nguyên, chưa ghi lượt làm.

## Xác minh production chỉ đọc (15/12/2026) — chưa migrate
- `tva_private.lesson_session_released(uuid)`: SQL, STABLE SECURITY DEFINER, nhãn **STAGE_OPEN_V1** = «buổi không có bản ghi giữ (`class_lesson_hold`) VÀ (đã có `class_stage_opening` HOẶC buổi không cần mở chặng)». md5 định nghĩa: **`cb865a3d44ca9546d1911c2d90134d8f`**.
- **Sửa lỗi ghi trước đó:** giá trị `41321181179e9d516f4aa70f51cfc0eb` ghi trong kế hoạch là phỏng đoán SAI, không phải md5 thật của production; không dùng.
- `lt_answer_checkpoint` đang chạy trên production (nhãn LESSON_HOLD_V2) gọi đúng hàm này cùng chữ ký, báo `LT_SESSION_LOCKED`. `lt_answer_exam` gọi hệt → cùng luật giữ buổi.
- Tương thích app cũ (kết luận từ đọc mã bản cũ + kiểm trên cụm tạm; CHƯA thử trên app đóng gói/thiết bị thật): app cũ với `accepts:['exam']` → `quizOf` = null, `submitModes.supported` = false ⇒ không có đường làm bài. Máy chủ: `lt_answer_checkpoint` → `LT_NOT_QUIZ`, `lt_submit_checkpoint` → `LT_CHECKPOINT_UNSUPPORTED`.
- Lỗi thiếu `@capacitor/app`: KHÔNG phải lỗi mã. Gói đã khai báo `^8.1.2` + khoá trong `package-lock.json`; worktree dùng `node_modules` liên kết từ bản cài cũ của repo khác nên thiếu. Bản phát hành cài sạch từ lockfile không dính; chỉ `tsc -b`/`build:native` trong worktree này báo lỗi tới khi cài gói.
