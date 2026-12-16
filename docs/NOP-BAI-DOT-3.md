# Nộp bài dùng chung — Đợt 3: chấm bài theo tiêu chí

Trạng thái: như đợt 2 (chưa production). Nhánh `feat/nop-bai-dot2`.

## Giáo trình khai báo tiêu chí
Trong khối checkpoint: `rubric:[{id,ten,diem,goiY?}]` — 1–10 tiêu chí, `diem` nguyên 1–100, `id` khớp `^[0-9A-Za-z][0-9A-Za-z_-]{0,15}$` và không trùng. Không áp cho bài quiz/exam. `checkpointProblems`/`rubricProblems` chặn Xuất bản nếu sai.

## Thầy chấm
- Màn Trả bài hiện khung «Chấm theo tiêu chí»: mỗi tiêu chí một ô điểm (bước 0,5), tổng tự cộng, nút «Cho đủ điểm» / «Xoá điểm».
- Chấm đủ điểm → bấm **Đạt** hoặc **Cần làm lại** là xong, **không bắt gõ nhận xét** (máy chủ ghi «Đã chấm: x/y điểm.»). Để trống hết điểm → đường Trả lời cũ như trước.
- Học sinh thấy tiêu chí **trước khi nộp** (cả lần nộp lại) và thẻ điểm từng tiêu chí + tổng sau khi Thầy chấm.

## Máy chủ
- `lt_grade(thread, scores, body, verdict, tag_ids, resources, media_url, provider, external_media_id)`: chỉ Thầy; bắt buộc đủ mọi tiêu chí, 0..diem, bước 0,5; chấm bài nộp **mới nhất chưa ẩn**; gọi `lt_respond` cùng transaction → Đạt/Cần làm lại/mở buổi kế như cũ. Bấm đúp trong 15 s trả lại kết quả cũ.
- `learning_grades`: **chỉ thêm**, giữ bản chụp tiêu chí lúc chấm + điểm + tổng (máy chủ cộng) → lịch sử mọi lượt nộp/chấm; sửa tiêu chí sau này không làm đổi điểm cũ. Cột `grader_kind` (`teacher`|`ai_proposal`) để dành, **chưa có chấm AI**.
- `lt_grades(thread)`: chủ bài + Thầy xem; bạn cùng lớp **không** xem điểm.
- Test: `db/tests/submission_rubric_v1_test.sql` (`scripts/test-submission-rubric-db.sh`, 48 kiểm).

## Giới hạn
Không chấm AI. Chưa kiểm bằng tài khoản Thầy thật. Điểm chưa đưa vào bảng điểm/xếp hạng (chỉ hiển thị trong Trả bài).
