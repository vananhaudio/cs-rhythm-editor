# Nộp bài dùng chung — Đợt 2 + 3: kết quả kiểm, kế hoạch phát hành, rollback, bàn giao

Nhánh `feat/nop-bai-dot2` (remote `wipremote`), từ main 98e5ad87. **ĐÃ phát hành WEB + DB production 16/12/2026 (Owner duyệt). Chưa phát hành app iPhone/Android (phiên riêng, gộp đợt 1–3). Chưa bật nội dung cho bài trả nào (xem mục 8).**

## 1. Bản thử cho Owner (Chrome trên Mac mini)
`~/Projects/nop-bai-dot23-work/MO-XEM-TRUOC.command` — bấm đúp: mở Chrome tại `http://127.0.0.1:5308/` (chỉ máy này truy cập được). Dựng lại: `sh scripts/nop-bai/xem-truoc/dung.sh`.
Máy chủ GIẢ chạy trong tab (không kết nối ra ngoài, CSP chặn), có thanh trên cùng: đổi vai **Học sinh ↔ Thầy**, **giả lập mất mạng** (lúc tải tệp / trước khi máy chủ nhận / sau khi máy chủ đã lưu), «Làm lại từ đầu». Có thể dùng ảnh/tệp âm thanh thật từ máy; mẫu ở `~/Projects/nop-bai-dot23-work/mau/`.
Giáo trình thử: Buổi 1, bài 1.1 (ảnh + âm thanh + 3 tiêu chí) và 1.2 (chỉ chữ/link).

## 2. Kết quả kiểm (15/12/2026, Mac mini; log ở `~/Projects/nop-bai-dot23-work/ket-qua/`)
| Kiểm | Kết quả |
|---|---|
| Chrome thật, `scripts/nop-bai/kiem-dot23.mjs` | **51/51 ĐẠT**, 0 lỗi JS (chụp 12 màn) |
| DB tạm `test-submission-media-db.sh` | 77 PASS / 0 FAIL |
| DB tạm `test-submission-rubric-db.sh` | 48 PASS / 0 FAIL |
| **Tích hợp 3 đợt** `test-nop-bai-tich-hop-db.sh` (đợt 1→2→3 cùng cluster, rollback 3→2) | 24 PASS / 0 FAIL |
| Hồi quy `test-exam-attempts-db.sh` (đợt 1) | 79 PASS |
| Hồi quy `test-learning-threads-db.sh` | 516 PASS |
| `test:class-social` 808 · `class-mobile` 64 · `lesson-compat` 4 · `mira-grading` 49 · `class-learning` 7 · `class-safety` 8 | 0 fail |
Ba test cũ phải cập nhật vì hình dạng `submitModes`/`CheckpointPrompt` có thêm trường (`image`,`audio`,`accepts`,`rubric`) — thay đổi có chủ đích. `tsc` chỉ còn lỗi môi trường cũ (`@capacitor/*` thiếu trong node_modules liên kết).
Chrome kiểm: chọn 7 ảnh→nhận 5; xoá/thay ảnh; ảnh 3000×2000 thu nhỏ 2000 px; từ chối .txt và tệp 25 MB; ghi âm bằng micro giả; mất mạng lúc tải tệp và **sau khi máy chủ đã lưu** (không tạo bài thứ hai); Thầy xem ảnh/nghe ghi âm/phóng to; chấm tiêu chí, tổng 8,5/10; Cần làm lại không gõ chữ; học sinh nộp lại bằng ảnh; Thầy chọn Đạt; lịch sử 2 lần chấm; bài chỉ chữ chạy như cũ; màn 360 px không tràn.

## 2b. Sửa sau nghiệm thu Owner 16/12 (2 lỗi)
1. **«Chụp ảnh» mở cửa sổ chọn tệp.** Gốc: dùng `<input capture>` — chỉ điện thoại mới hiểu, máy tính bỏ qua `capture` nên mở chọn tệp. Sửa: component `CameraCapture` dùng `getUserMedia` (xem trước → Chụp → Chụp lại/Dùng ảnh này, tắt camera khi đóng); thiết bị không mở được camera bằng trình duyệt mới lùi về ô chọn tệp camera hệ thống. Lỗi không camera / bị chặn quyền có thông báo riêng.
2. **Ghi âm xong phát lại không có tiếng.** Gốc (đo thật): micro mặc định của Mac mini là PreSonus AudioBox không cắm mic → thu ≈ -59 dB, bản ghi im lặng thật; trình phát không lỗi. Sửa: thanh đo mức theo thời gian thực + tên micro + cảnh báo «chưa nghe thấy tiếng» + ô chọn micro (camera USB cho tiếng) + cảnh báo bản ghi im lặng. Thêm: ghi AAC/m4a; ca chỉ ghi được WebM/Opus → đổi sang WAV để Safari/iPhone nghe được.
Kiểm bằng THIẾT BỊ THẬT (`kiem-thiet-bi-that.mjs`, 26 kiểm ×2 chế độ): camera 1080P USB Camera 1920×1080 chụp ảnh thật (không phải khung đen); micro camera USB ghi thật, bản ghi m4a/AAC RMS 0,16 · ffmpeg độc lập mean -15 dB / max 0 dB; micro mặc định (AudioBox) bị phát hiện im lặng; Chrome phát lại tiến thời gian, không lỗi; Thầy nhận ĐÚNG từng byte (SHA-256 trùng) và giải mã ra cùng RMS; ca ép WebM → WAV cũng đạt. Hồi quy: Chrome 51/51, `test:class-social` 816, `class-mobile` 64, `mira-grading` 49.

## 3. Giới hạn & chi phí Supabase (đọc chỉ-đọc production 15/12)
Hiện có 15 bucket, 2 861 tệp ≈ **1,47 GB** (đã vượt mức 1 GB của gói Free ⇒ dự án đang ở gói trả phí, không cần nâng thêm). DB 768 MB; 1 382 sự kiện Learning Thread. Bucket mới `submissions` giới hạn 20 MB/tệp, private. Giới hạn tệp toàn dự án và hạn mức gói **không đọc được từ DB** — Owner xem ở Dashboard → Storage settings (cần ≥ 20 MB/tệp).
Ước tính: 1 bài nộp thường 5 ảnh (~0,3–0,6 MB sau thu nhỏ) + ghi âm 1–3 phút (~1–2,5 MB) ≈ 2–5 MB; tối đa ~7 MB. 1 000 bài nộp ≈ 2–5 GB (≈ 0,05–0,1 USD/tháng nếu quá hạn mức, giá lưu trữ ~0,021 USD/GB). Băng thông: ảnh/âm thanh phát qua URL ký 4 giờ; theo dõi egress sau tuần đầu. Không đề xuất nâng gói.

## 4. Kế hoạch phát hành (khi Owner duyệt; mỗi bước một đợt)
Điều kiện: Owner nghiệm thu bản thử; đĩa ≥15 GiB; đợt 1 đã ở production (đã có).
1. **Kiểm cài đặt storage**: Dashboard → Storage → giới hạn tệp toàn dự án ≥ 20 MB.
2. **DB** qua `~/Projects/cs-prod-db-infra/scripts/prod-db.py`: `submission_media_v1_preflight` (GATE=PASS) → dryrun → migrate `submission_media_v1_setup.sql` → postflight. Rồi `submission_rubric_v1` y như vậy. Mỗi file idempotent, không begin/commit.
3. **Web**: gộp nhánh vào main khi Owner duyệt (Netlify tự deploy `timming.vananhaudio.com`). App cũ vẫn chạy: bài chữ không đổi (md5 hàm cũ giữ nguyên).
4. **Nội dung**: bật ảnh/âm thanh hoặc tiêu chí cho từng bài trả ở Admin (accepts thêm `image`/`audio` NHƯNG phải giữ `text`; thêm `rubric`). Thử một bài trước, bằng tài khoản Thầy + học sinh thử của Owner.
5. **Kiểm sau phát hành** bằng tài khoản thật (chưa làm được ở đây): nộp ảnh + ghi âm trên Chrome, Safari iPhone, Android; Thầy nghe/chấm; xoá tài khoản thử.
6. **App native**: cần bản build mới (`tva-release <commit> both` trên MacBook, ngoài phạm vi Mac mini). Info.plist đã có mô tả micro/camera; nên rà lại câu chữ quyền micro cho nộp bài. Android đã có RECORD_AUDIO.

## 5. Rollback
Thứ tự ngược: (1) Admin gỡ `image`/`audio`/`rubric` khỏi bài trả (bài về chỉ-chữ); (2) web về bản trước (revert merge hoặc Netlify rollback); (3) DB: `submission_rubric_v1_rollback.sql` rồi `submission_media_v1_rollback.sql`. Rollback **giữ** bảng, bucket và tệp nếu đã có dữ liệu (không xoá bài của học sinh); chỉ gỡ hàm/trigger/policy. Đã kiểm trong test (rollback ×2, có dữ liệu, cài lại). Dữ liệu đã nộp không mất.

## 6. Đã làm / chưa làm
**Đã làm**: toàn bộ yêu cầu đợt 2 và 3 ở mức code + test tự động + bản thử; chống trùng, mất mạng, giới hạn; kho riêng tư theo quyền hiện có; lịch sử chấm; giữ cơ chế Đạt/Cần làm lại; tích hợp 3 đợt.
**Chưa làm / cần Owner**: nghiệm thu bản thử; thử trên **iPhone & Android thật** và tài khoản thật (chỉ Chrome desktop + micro/camera giả); xác nhận giới hạn Storage; dọn tệp mồ côi định kỳ (cần service role, chưa có công việc nền); phát lại webm trên iPhone; app native build mới; điểm chưa đưa vào bảng điểm; không có video trực tiếp và không có chấm AI (đúng phạm vi).
**Rủi ro biết trước**: bài có image/audio bắt buộc giữ `text` (ràng buộc chuyển tiếp để app cũ không hỏng); preview dùng máy chủ giả nên quyền thật chỉ được kiểm ở DB tạm.

## 7. Bản đồ tệp
SQL `db/submission_media_v1_*`, `db/submission_rubric_v1_*`, `db/tests/{submission_media_v1,submission_rubric_v1,nop_bai_tich_hop}_test.sql`, `db/tests/local/storage_stub.sql`; script `scripts/test-{submission-media,submission-rubric,nop-bai-tich-hop}-db.sh`; bản thử `scripts/nop-bai/`; client `src/learning-thread/*`, `src/lesson/checkpoint.ts`; tài liệu `docs/NOP-BAI-DOT-2.md`, `NOP-BAI-DOT-3.md`.

## 8. Nhật ký phát hành production 16/12/2026
Owner nghiệm thu đợt 2–3 đạt và duyệt phát hành web theo một lần duyệt tổng thể. Mốc trước/sau: `~/VisualGuard-Evidence/20261216/nop-bai-dot23-phat-hanh/` (hết hạn 30/12).
1. **Storage**: bucket `lessons` đang giới hạn 50 MB/tệp, đã có tệp 37 MB, bucket `sao-luu-visionguard` có tệp 48 MB ⇒ giới hạn toàn dự án ≥ 48 MB, đủ cho 20 MB/tệp.
2. **Mốc trước**: md5 `prosrc` 7 hàm đợt 1/Learning Thread; hàng `learning_threads` 553, `learning_thread_events` 1393, `class_lesson_content` 52; 15 bucket, 2861 đối tượng.
3. **DB**: `submission_media_v1_preflight` GATE=PASS → dryrun → migrate (sha256 0b110889…) → postflight GATE=PASS. `submission_rubric_v1` preflight PASS → dryrun → migrate (sha256 6ba24532…) → postflight GATE=PASS. Cả hai chỉ THÊM đối tượng mới.
4. **Sau DB**: md5 7 hàm cũ KHÔNG đổi; số hàng và số bucket/đối tượng như cũ (chỉ thêm bucket `submissions` rỗng và bảng mới).
5. **Gộp main**: fast-forward `98e5ad87 → 950269c9` (main không đổi trong lúc làm). Netlify phục vụ chunk `index-BvBMRFFy.js` có `lt_submit_media`; `/`, `/me/queue`, `/admin` trả 200.
6. **Chưa làm**: bước 4 (bật `image`/`audio`/`rubric` cho từng bài) — các bài trả hiện có đều `video_link`/`text` do phiên giáo trình quản lý, cần Owner/Thầy chọn bài và soạn tiêu chí; bước 5 kiểm bằng tài khoản thật và thiết bị thật; app native.
7. **Rollback**: như mục 5 (bài chưa bật nội dung ⇒ chỉ cần revert web hoặc chạy hai tệp rollback; chưa có dữ liệu học sinh).
