# Nộp bài dùng chung — Đợt 1: điểm câu kiểm tra lưu ở máy chủ

Nhánh `feat/nop-bai-dot1` (xếp trên `content/dh2-chang1` @396a71e8). Thiết kế tổng: `THIET-KE-NOP-BAI-DUNG-CHUNG.md`. **Chưa phát hành.**

## Đã làm
- Loại nộp mới `accepts:['exam']` (+ `exam:{no,points}`): câu kiểm tra tự chấm, **làm lại KHÔNG giới hạn**, điểm lưu theo tài khoản (`learning_exam_attempts`).
  App cũ không biết loại này nên KHÔNG cho học sinh làm → không thể mất lượt ở app cũ.
- **Quy định số lượt (Owner đổi 15/12):** sau khi nộp, học sinh có nút «Làm lại»; không giới hạn, không cần xin phép hay chờ Thầy. MỖI lượt lưu một dòng mới (đáp án, đúng/sai, điểm, thời gian, bản chụp câu hỏi), không sửa/xoá lượt cũ. Mặc định hiển thị điểm lượt GẦN NHẤT. Bấm «Làm lại» không xoá điểm cũ — điểm chỉ đổi khi lượt mới đã được máy chủ lưu; có nút «Hủy» để quay về. Không còn «Thầy mở lại» (đã bỏ hàm `lt_exam_reopen`): không phát sinh việc cho Thầy.
- RPC mới (cộng thêm, không sửa hàm cũ): `lt_answer_exam(…, p_request_id)`, `lt_exam_state`, `lt_exam_results`.
- **Không mất / không tạo thừa lượt vì lỗi kỹ thuật:** mỗi lần nộp mang `request_id` (tạo khi bắt đầu lượt; dùng lại khi nộp lại sau lỗi). Máy chủ gặp lại mã đó trả đúng lượt đã lưu. Lỗi xảy ra trước khi ghi không tạo lượt. Sau lỗi mạng app tự đối chiếu: lượt gần nhất mang đúng mã = đã nhận → hiện kết quả; chưa nhận → báo lượt chưa ghi, điểm cũ giữ nguyên. Âm thanh đề chưa tải thì không cho Xác nhận (mỗi lượt kiểm lại).
- Thầy xem điểm cả lớp theo buổi (lượt gần nhất) kèm **Lịch sử bài làm**: mặc định gọn; bấm để xem mọi lượt (thời gian nộp, đáp án đã chọn, đúng/sai, điểm). Giao diện học sinh không có lịch sử của ai khác.
- Quyền xem lịch sử: `is_teacher()` — cùng mô hình `lt_respond` (hệ thống chưa có Thầy riêng từng lớp), giới hạn trong lượt thuộc lớp được hỏi. Học sinh (kể cả chính chủ) gọi → `LT_TEACHER_ONLY`. Lịch sử không chứa đáp án chuẩn/mẫu tham chiếu. Học sinh không có quyền ghi/sửa/xoá bảng lượt làm.
- Không giới hạn lượt = học sinh có thể thử từng phương án để dò đáp án (Owner đã chấp nhận vì mục tiêu khuyến khích tự học); mỗi lượt chỉ vài trăm byte nên dung lượng không đáng kể. Không có trần cứng; nếu sau này cần chống lạm dụng thì thêm giới hạn tốc độ, không đổi cấu trúc.
- Câu 3 (Thầy chấm tay) và trắc nghiệm cũ `quiz` giữ nguyên.

## Thứ tự triển khai (khi Owner duyệt)
1. `prod-db.py`: preflight (`db/exam_attempts_v1_preflight.sql`) → dryrun → migrate (`exam_attempts_v1_setup.sql`) → postflight. Cổng giữ buổi đã xác minh chỉ đọc ngày 15/12 (mục dưới); chạy lại đối chiếu md5 ngay trước khi migrate.
2. Nhập khoá đáp án 2 câu vào `class_checkpoint_keys` (ngoài git).
3. Đổi `accepts` của Câu 1–2 từ `quiz` sang `exam` (nội dung) → xuất bản.
4. Web deploy; app cần bản mới (gộp phát hành app cùng đợt 2–3).

## Quay lui
`db/exam_attempts_v1_rollback.sql`: gỡ RPC; giữ bảng + điểm nếu đã có dữ liệu. Trả `accepts` về `quiz`.

## Đã kiểm / chưa kiểm
- Đã: DB trên cụm PG17 tạm (`scripts/test-exam-attempts-db.sh`), test class-social (gồm 18 test của đợt 1), Chrome thật trên bản thử với máy chủ giả (`scripts/dh2/xem-truoc/kiem-nop-bai.mjs`, 22 bước, gồm làm lại 6 lượt, mất mạng, lịch sử của Thầy).
- Chưa: production, tài khoản thật, thiết bị thật (iPhone/Android), app đóng gói.
- Câu hỏi trắc nghiệm cũ (`quiz`) giữ nguyên, chưa ghi lượt làm.

## Xác minh production chỉ đọc (15/12/2026) — chưa migrate
- `tva_private.lesson_session_released(uuid)`: SQL, STABLE SECURITY DEFINER, nhãn **STAGE_OPEN_V1** = «buổi không có bản ghi giữ (`class_lesson_hold`) VÀ (đã có `class_stage_opening` HOẶC buổi không cần mở chặng)». md5 định nghĩa: **`cb865a3d44ca9546d1911c2d90134d8f`**.
- **Sửa lỗi ghi trước đó:** giá trị `41321181179e9d516f4aa70f51cfc0eb` ghi trong kế hoạch là phỏng đoán SAI, không phải md5 thật của production; không dùng.
- `lt_answer_checkpoint` đang chạy trên production (nhãn LESSON_HOLD_V2) gọi đúng hàm này cùng chữ ký, báo `LT_SESSION_LOCKED`. `lt_answer_exam` gọi hệt → cùng luật giữ buổi.
- Tương thích app cũ (kết luận từ đọc mã bản cũ + kiểm trên cụm tạm; CHƯA thử trên app đóng gói/thiết bị thật): app cũ với `accepts:['exam']` → `quizOf` = null, `submitModes.supported` = false ⇒ không có đường làm bài. Máy chủ: `lt_answer_checkpoint` → `LT_NOT_QUIZ`, `lt_submit_checkpoint` → `LT_CHECKPOINT_UNSUPPORTED`.
- Lỗi thiếu `@capacitor/app`: KHÔNG phải lỗi mã. Gói đã khai báo `^8.1.2` + khoá trong `package-lock.json`; worktree dùng `node_modules` liên kết từ bản cài cũ của repo khác nên thiếu. Bản phát hành cài sạch từ lockfile không dính; chỉ `tsc -b`/`build:native` trong worktree này báo lỗi tới khi cài gói.
