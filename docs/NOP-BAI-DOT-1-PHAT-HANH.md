# Nộp bài dùng chung — Đợt 1: phương án PHÁT HÀNH và KHÔI PHỤC

Trạng thái 15/12/2026: **chuẩn bị xong, CHƯA chạy migration, CHƯA phát hành.** Chờ Owner nghiệm thu giao diện bản thử, rồi một lần duyệt tổng thể.
Chức năng: xem `NOP-BAI-DOT-1.md` (làm lại không giới hạn từ 15/12 theo Owner: bảng điểm chỉ thêm dòng, không sửa/xoá; hàm «Thầy mở lại» đã bỏ). Phạm vi đã chốt: giữ nguyên phân quyền giáo viên hiện tại (`is_teacher()`), chưa phân quyền theo lớp; không đợt 2.

## 1. Gói phát hành
| Phần | Nguồn | Ghi chú |
|---|---|---|
| SQL | `db/exam_attempts_v1_{preflight,setup,postflight,rollback}.sql` | Thuần bổ sung: bảng `learning_exam_attempts`, cột `class_checkpoint_keys.reference`, 3 RPC `lt_answer_exam` / `lt_exam_state` / `lt_exam_results`. KHÔNG thay hàm cũ nào. |
| Web | nhánh `release/nop-bai-dot1` @ `771f8989` (xếp trên main a1b4a5c3) | CHỈ mã + SQL. KHÔNG có nội dung DH2, KHÔNG có thay đổi ký âm trống (`LessonScore`), không `src/data`. |
| Nội dung | phiên Giáo trình Đệm hát 2 | Câu 1–2 đổi `accepts` `quiz`→`exam` + khoá đáp án vào `class_checkpoint_keys` (ngoài git). **Việc của phiên giáo trình, làm SAU cùng**. |
| App | gộp phát hành app cùng đợt 2–3 | Đợt này KHÔNG cần app mới để an toàn (xem mục 3). |

**Lưu ý phạm vi mã (đã đo):** nhánh phát hành mang theo phần *trình bày* mà câu kiểm tra cần (nhãn «Bài kiểm tra · N điểm», nút nghe `quiz.audio`, hình `quiz.figures`, khối `de`, `SachBlocks.tsx`) — các thay đổi này nằm sẵn ở nhánh nội dung giáo trình, cộng thêm có điều kiện vào `LessonDocument`. Ảnh hưởng tới bài cũ: (1) đoạn văn có cặp dấu `*chữ*` sẽ in đậm/nghiêng (`RichText`); (2) tiêu đề rỗng không in thẻ `<h2>`; (3) `objectives` không bắt buộc với bài kiểu trang sách. Bài SOLO/HT hiện có không dùng các dạng này nhưng NÊN soát nhanh bằng mắt sau khi lên web.

## 2. Quy trình phát hành (một lần duyệt tổng thể; tự dừng khi bất thường)
Mỗi bước có **kiểm tự động** và **điều kiện DỪNG**. Bất kỳ kiểm nào hỏng ⇒ dừng, không làm bước kế, báo Owner kèm bằng chứng.

0. **Điều kiện đầu:** `df` ≥ 15 GiB; `repo-guard check` sạch cho nhánh phát hành; chụp mốc production chỉ đọc: md5 6 hàm (`lt_answer_checkpoint` baa2d5f3…, `lsp_try_complete` 37b58a2d…, `class_learning_state` fd0c91cf…, `lt_submit_checkpoint` 13151b5f…, `lt_respond` d85407c5…, `cl_session_checkpoints` fb8e2137…), md5 `tva_private.lesson_session_released` = **cb865a3d44ca9546d1911c2d90134d8f**, đếm hàng `learning_threads` 542 · `learning_thread_events` 1364 · `learning_checkpoint_passes` 695 · `class_checkpoint_keys` 80 (số có thể tăng nhẹ — ghi lại lúc chạy). DỪNG nếu md5 khác mốc (có người đã đổi hàm → so lại trước khi tiếp).
1. **Preflight** `prod-db.py query db/exam_attempts_v1_preflight.sql` ⇒ `GATE = PASS` (đã PASS ngày 15/12). DỪNG nếu STOP.
2. **Dryrun** `prod-db.py dryrun db/exam_attempts_v1_setup.sql --lock-timeout 3s` ⇒ không lỗi. DỪNG nếu lỗi/timeout.
3. **Migrate** `prod-db.py migrate db/exam_attempts_v1_setup.sql --confirm wojmdilyflffvdtpovmq --lock-timeout 3s`. Chỉ có `ALTER TABLE class_checkpoint_keys ADD COLUMN` (khoá ngắn) — không tạo policy nên không khoá `auth.users`/`storage`. Lỗi lock ⇒ thử lại tối đa 3 lần cách 30 giây rồi DỪNG.
4. **Postflight** `db/exam_attempts_v1_postflight.sql` ⇒ PASS; **md5 6 hàm cũ KHÔNG đổi**; đếm hàng 4 bảng cũ không giảm; `has_function_privilege('anon', 3 RPC, 'execute')` = false; `learning_exam_attempts` bật RLS, 0 policy, 0 grant. DỪNG nếu sai ⇒ chạy rollback SQL (mục 4).
5. **Web:** hợp nhất `release/nop-bai-dot1` vào `main` (không force) sau khi chạy lại trên nhánh: `tsc` (trừ lỗi môi trường `@capacitor/app`), `npm run test:class-social` (789), `npm run test:class-mobile` (64), `bash scripts/test-exam-attempts-db.sh`. Đẩy `main` ⇒ Netlify tự deploy. Kiểm: trang `timming.vananhaudio.com` trả 200; bundle mới được phục vụ (tên chunk đổi, có chuỗi `lt_answer_exam`); soát bằng mắt một buổi SOLO (hiển thị bài cũ không đổi). DỪNG nếu deploy lỗi/trang trắng ⇒ khôi phục deploy trước (mục 4).
6. **Nội dung (phiên giáo trình):** xuất bản Câu 1–2 `accepts:['exam']` + khoá trong MỘT giao dịch (mẫu `prod-migrations/solo01-buoi02-quiz` ở repo private: chặn md5 cũ + chặn khi đã có bài nộp, tự kiểm sau ghi). Postflight `exam_attempts_v1_postflight.sql` phải PASS (không còn câu `exam` thiếu khoá/điểm). **Chưa chạy bước này khi chưa có khoá đáp án và chưa được phiên giáo trình/Owner chốt.**
7. **Nghiệm thu sau phát hành (Owner):** làm thử bằng tài khoản thật trên web và app thật (tôi KHÔNG giả danh học viên, KHÔNG ghi bài thử vào production). Việc cần Owner: mở Buổi 1, làm Câu 1–2 bằng tài khoản học viên thử (thử «Làm lại» vài lần), xem điểm + lịch sử bằng tài khoản Thầy.

Thứ tự DB → Web → Nội dung đảm bảo: DB mới không ai gọi; web mới không đổi gì khi chưa có câu `exam`; nội dung đi sau cùng nên lúc đó mọi tầng đã sẵn sàng.

## 2b. Ghi chú vận hành sau khi đổi quy định lượt
- Dữ liệu chỉ tăng (mỗi lượt một dòng, vài trăm byte). Học sinh chưa có quyền ghi/sửa/xoá bảng; không có cách xoá lượt qua giao diện.
- Khôi phục không còn thao tác «mở lại»: nếu cần xoá điểm sai do lỗi dữ liệu đề, xử lý bằng SQL có kiểm soát (Owner duyệt), không qua app.

## 3. Tương thích app cũ đã đóng gói (đã kiểm 15/12)
- Dựng mã đúng bản đã phát hành (main a1b4a5c3 = 1.8.1) trên cùng bản thử, đề có `accepts:['exam']` — kiểm bằng Chrome thật: app cũ **không vỡ trang**, Câu 1–2 chỉ hiện «Bài trả này sẽ mở khi có công cụ nộp bài phù hợp», **không có ô chọn/nút Xác nhận nào**, bấm thử mọi nút **không ghi lượt nào** ở máy chủ, không lỗi JavaScript.
- Máy chủ (cụm tạm): `lt_answer_checkpoint` từ chối khối `exam` (`LT_NOT_QUIZ`), `lt_submit_checkpoint` từ chối (`LT_CHECKPOINT_UNSUPPORTED`).
- ⇒ Học sinh dùng app cũ **không thể mất lượt**; câu `exam` không bắt buộc nên không chặn mở buổi kế. Hạn chế: app cũ không làm được Câu 1–2 (thấy dòng báo ở trên, kèm chữ «Trả bằng: exam» chưa đẹp) cho tới khi có app mới.
- Chưa kiểm: iPhone/Android thật, bản app đóng gói thật (chỉ mã web đúng bản phát hành chạy trong Chrome).

## 4. KHÔI PHỤC (thứ tự ngược)
1. **Nội dung:** trả `accepts` Câu 1–2 về `quiz` bằng `rollback.sql` của gói nội dung (private). Học sinh đã có điểm vẫn giữ điểm trong bảng.
2. **Web:** Netlify → Deploys → Publish deploy trước đó (tức thì, không cần build); hoặc `git revert` merge commit trên main. Chỉ lùi web khi web lỗi; DB giữ nguyên được vì không ai gọi.
3. **DB:** `prod-db.py migrate db/exam_attempts_v1_rollback.sql --confirm wojmdilyflffvdtpovmq` — gỡ 3 RPC; **giữ** bảng `learning_exam_attempts` và cột `reference` nếu đã có dữ liệu (không mất điểm của học sinh); chỉ xoá hẳn khi bảng rỗng. Đã kiểm trên cụm tạm: rollback ×2 an toàn, cài lại được, md5 hàm cũ khớp sau rollback.
4. **Khẩn cấp (chỉ 1 việc cần làm ngay):** nếu câu kiểm tra gây hại cho học sinh ⇒ bước 1 (đưa câu về `quiz`) là đủ để chặn mọi lượt mới.

## 5. Ngoài phạm vi đợt 1
Ảnh/ghi âm/tệp (đợt 2), chấm theo tiêu chí (đợt 3), video (đợt 4), AI gợi ý điểm (đợt 5), phân quyền giáo viên theo lớp, lịch sử cho câu trắc nghiệm cũ.
