# Nộp bài dùng chung — Đợt 2: nộp bài đa phương tiện (ảnh + ghi âm)

Trạng thái: **code xong, kiểm trên DB tạm + Chrome thật với máy chủ giả. CHƯA migration production, CHƯA gộp main, CHƯA phát hành.**
Nhánh: `feat/nop-bai-dot2` (đẩy lên `wipremote`). Nền: main 98e5ad87 (đã có đợt 1).

## Học sinh làm được gì
- Bài trả khai báo `accepts:['text','image','audio']` → khung nộp hiện 4 lối: **Chụp ảnh** (mở CAMERA THẬT: màn xem trước trực tiếp → Chụp → Chụp lại / Dùng ảnh này; không có camera hoặc chưa cấp quyền → báo rõ và chỉ sang «Chọn ảnh»), **Chọn ảnh** (ô chọn tệp), **Ghi âm** (micro, tối đa 5 phút, tự dừng; có **thanh đo mức âm thanh** + tên micro đang dùng + ô chọn micro khi máy có nhiều micro), **Chọn tệp âm thanh**.
- Ghi âm im lặng được phát hiện: đang ghi 2 giây mà chưa có tiếng → cảnh báo ngay; ghi xong mà gần như không có tiếng → báo «Bản ghi gần như KHÔNG có tiếng (micro: …)» (vẫn cho gửi nếu học sinh chủ ý).
- Định dạng âm thanh: ghi bằng **AAC trong MP4 (m4a)** (Chrome, Safari, iPhone, Android đều phát); nếu thiết bị chỉ ghi được WebM/Opus thì **tự đổi sang WAV 22,05 kHz mono** (5 phút ≈ 13 MB < 20 MB) trước khi nộp.
- Tối đa **5 ảnh** (≤10 MB mỗi ảnh; ảnh tự thu nhỏ cạnh dài 2000 px, JPEG) và **1 âm thanh** (≤5 phút, ≤20 MB). HEIC của iPhone tự đổi sang JPEG.
- Xem lại ảnh, nghe lại ghi âm, **Thay / Xoá** trước khi gửi. Ảnh thừa bị từ chối bằng thông báo tiếng Việt.
- Nút Gửi ghi rõ «Gửi bài (4 ảnh và 1 bản ghi âm)». Có thể gửi không kèm chữ (máy chủ tự ghi «Đã gửi N ảnh…»).
- Mất mạng / tải lỗi: báo rõ, **giữ nguyên bản nháp** (ảnh + âm thanh + chữ) để bấm Gửi lại. Gửi lại không tạo bài thứ hai (idempotent theo `request_id`).
- Thầy xem ảnh (bấm để phóng to), nghe ghi âm ngay trong màn Trả bài; học sinh xem lại bài của mình.

## Thiết kế (bọc, không thay hàm đang chạy)
- `lt_submit_media(...)` **gọi `lt_submit_checkpoint` trong cùng transaction** → mọi luật cũ (quyền lớp, khoá buổi, Thầy không nộp, thread bị ẩn, visibility) vẫn áp. md5 9 hàm đang chạy **không đổi** (kiểm tự động).
- Hệ quả: bài nhận ảnh/âm thanh **phải liệt kê cả `'text'`** trong accepts (để app cũ vẫn nộp chữ được). Bộ kiểm giáo án (`checkpointProblems`) chặn Xuất bản nếu thiếu.
- Kho riêng tư: bucket `submissions` (private, 20 MB, allowlist mime). Đường dẫn `{uid}/{request_id}/{slot 0-9}.{ext}`; request_id vừa là khoá chống trùng vừa là thư mục.
- Bảng `learning_attachments`, `learning_media_submissions`, `learning_media_release`: RLS bật, **không policy, không grant** (chỉ RPC SECURITY DEFINER). Đã thêm vào `self_managed` của `rls_setup.sql`.
- Chặn ở tầng kho (trigger + policy trên `storage.objects`): chỉ chủ thư mục ghi, Thầy không ghi, ≤6 tệp/thư mục, ≤30 tệp chưa đính kèm/người, **không xoá được tệp đã nộp** (trừ khi xoá tài khoản).
- Đọc: chủ bài + Thầy; thread «class» → bạn cùng lớp (thành viên canonical); thread «private» → chỉ chủ + Thầy; bài bị ẩn → chỉ Thầy. URL ký 4 giờ.
- Xoá tài khoản: `submissions_prepare_account_deletion()` mở khoá xoá tệp, app gọi `purgeMySubmissionFiles()` trước `delete_my_account` (lỗi bỏ qua, không chặn xoá).

## Tệp
SQL: `db/submission_media_v1_{setup,preflight,postflight,rollback}.sql`, test `db/tests/submission_media_v1_test.sql` + `scripts/test-submission-media-db.sh`.
Client: `src/learning-thread/{mediaModel,mediaApi,mediaCapture}.ts`, `MediaPicker.tsx`, sửa `StudentComposer`, `ThreadView` (Attachments), `ThreadPage`, `ClassSessionPage`, `checkpoint.ts`, `DeleteAccountPage`, `MobileStudentPortal`.

## Giới hạn đã biết
- Đã kiểm camera + micro THẬT của Mac mini trên Chrome (`scripts/nop-bai/kiem-thiet-bi-that.mjs`). Chưa thử trên **iPhone/Android thật** và **tài khoản thật**; Safari/iPhone chưa chạy thật (m4a/WAV là định dạng chuẩn của Safari).
- Nguyên nhân lỗi «ghi âm xong nghe không có tiếng» trên Mac mini 16/12: micro MẶC ĐỊNH của hệ thống là PreSonus AudioBox (không cắm mic, đo ≈ -59 dB = im lặng) nên bản ghi trống thật. Sửa: thanh đo mức, cảnh báo im lặng, chọn micro khác (camera USB có tiếng). Nếu muốn dùng micro mặc định: Cài đặt hệ thống → Âm thanh → Đầu vào.
- Tệp mồ côi (tải lên nhưng không nộp) chỉ dọn được bằng service role; hiện giới hạn 30 tệp chưa đính kèm/người giữ mức chặn.
- Video: **không** tải trực tiếp (giữ link video như đợt 1).
- App native (iOS/Android) cần bản build mới mới có tính năng; Info.plist đã có mô tả micro + camera, Android đã có RECORD_AUDIO (camera qua chọn tệp hệ thống nên không cần quyền CAMERA).
