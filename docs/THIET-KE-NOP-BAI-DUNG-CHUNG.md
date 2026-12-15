# Nộp bài và đánh giá năng lực dùng chung: đề xuất chờ Owner duyệt

Lập 15/12/2026. Trạng thái: **đề xuất**. Chưa đổi code, CSDL, giáo trình; chưa phát hành.
Bổ sung cho `BAN-GIAO-NOP-BAI-DUNG-CHUNG.md`. Khảo sát bằng mã trong repo; **chưa truy vấn production**.

## 1. Đề xuất chính

**Không xây hệ thứ hai.** Mở rộng hệ Trả bài (`learning_threads`) và Bài trả trong giáo trình (`checkpoint`) đang chạy.
Phần thêm mới chỉ gồm: kho tệp riêng tư, bảng tệp đính kèm, bảng lượt làm, bảng điểm.
Mọi thay đổi CSDL đều là thêm vào; dữ liệu cũ không sửa, không chuyển đổi.

## 2. Hiện trạng

| Yêu cầu | Đã có | Còn thiếu |
|---|---|---|
| 1. Trắc nghiệm tự chấm | Máy chủ chấm một/nhiều đáp án, đáp án ở bảng chỉ máy chủ đọc (`lt_answer_checkpoint`) | Điểm, lưu câu đã chọn; câu kiểm tra làm lại KHÔNG giới hạn (xem Q5 đã đổi) |
| 1. Có âm thanh, hình | Giao diện đã viết ở nhánh Đệm hát 2 | Chưa lên `main` |
| 2. Thực hành, tự luận | Bài trả → Hàng đợi Thầy → Đạt / Cần làm lại | Không |
| 3. Gửi bài | Văn bản; link YouTube/TikTok/Facebook/ngoài | Ảnh, ghi âm, tệp âm thanh, video tải thẳng |
| 4. Lưu theo tài khoản | Bài trả và trạng thái Đạt | Điểm bài kiểm tra đang nhớ trên máy học sinh |
| 5. Chấm theo tiêu chí | Nhận xét, kết luận, đính kèm bài giảng | Điểm từng tiêu chí |
| 6. Dữ liệu cho AI | Mira đọc được bài trả + đề qua vé ngắn hạn, soạn nháp nhận xét (đang pilot) | Tệp, đề có cấu trúc, điểm |
| 7. Web và app | App dùng chung màn Buổi học và màn Bài trả (`class-mobile/MobileShell`) | App đóng gói web: phải phát hành bản mới |

## 3. Kiến trúc

### 3.1. Lượt làm và điểm tự chấm

- Bảng mới `learning_attempts`: người học, khoá bài `C:<chương trình>:<buổi>:<id>`, lớp, **bản chụp câu hỏi**, câu trả lời (jsonb), đúng/sai, điểm, điểm tối đa, lượt thứ mấy, thời điểm. Chỉ ghi qua RPC.
- `class_checkpoint_keys` thêm cột tuỳ chọn: điểm, số lượt tối đa, mẫu tham chiếu (tempo, số ô, vị trí Kick/Snare).
- Câu kiểm tra có RPC riêng, **làm lại không giới hạn** (Owner đổi 15/12): mỗi lượt là một dòng mới (không sửa/xoá), điểm hiện tại = lượt gần nhất, Thầy xem mọi lượt. Mỗi lần nộp mang `request_id`: nộp lại cùng mã (mạng đứt/bấm đúp/đổi máy) trả lượt đã lưu, không tạo lượt thừa.
- Trắc nghiệm cũ giữ nguyên cách dùng, chỉ thêm việc ghi lượt làm.
- Loại câu mới sau này (sắp xếp, gõ nhịp) dùng cùng bảng, chỉ thêm nhánh chấm. Chưa làm bây giờ.

### 3.2. Tệp bài nộp

- Kho Supabase **riêng tư** `submissions`, đường dẫn `{uid}/{lượt tải}/{n}.{đuôi}`; xem bằng đường dẫn ký có hạn. Theo mẫu kho `chord-sheet-sources` đã chạy.
- Bảng mới `learning_attachments`: lượt trao đổi, loại (ảnh / âm thanh / video), định dạng, dung lượng, thời lượng, kích thước. Một bài nộp được nhiều tệp.
- Trình duyệt tải tệp lên trước, rồi gọi RPC nộp bài. Máy chủ kiểm tệp có thật, đúng chủ, đúng loại và trần dung lượng.
- Người xem: chính chủ, Thầy, và bạn cùng lớp nếu bài để chế độ lớp. Bài bị ẩn thì không cấp đường dẫn mới.
- Bài chỉ có tệp, không có chữ: máy chủ ghi nội dung «Đã gửi 2 ảnh». Không phải đổi ràng buộc cũ, và app cũ vẫn hiện được dòng này.
- Link ngoài giữ nguyên cột `media_url` như hiện nay.

### 3.3. Chấm theo tiêu chí

- Tiêu chí công khai nằm ngay trong khối bài trả: `rubric: [{id, ten, diem}]`.
- Bảng mới `learning_grades`: bài nộp được chấm, **bản chụp tiêu chí**, điểm thành phần, điểm tổng, nhận xét, người chấm (`thầy` / `máy` / `AI đề xuất`), trạng thái (`đề xuất` / `đã trả`). Chấm lại = thêm dòng, không ghi đè.
- RPC chấm ghi điểm và gọi `lt_respond` trong một giao dịch, nên Đạt / mở buổi kế chạy như cũ.
- Học sinh thấy điểm từng tiêu chí trong màn bài trả. `ExamSummary` đọc điểm từ máy chủ, bỏ localStorage.

### 3.4. Chuẩn bị cho AI (chỉ thiết kế, không gọi AI)

Đề có cấu trúc, mẫu tham chiếu, tiêu chí, tệp và điểm Thầy chấm đã đủ làm đầu vào và đối chứng.
AI chỉ ghi được dòng `đề xuất`; học sinh chỉ thấy điểm Thầy đã trả.
Gửi bản ghi của học sinh cho dịch vụ ngoài cần Owner quyết riêng khi tới đợt đó.

## 4. Tương thích web, app và dữ liệu cũ

| Rủi ro | Cách xử lý |
|---|---|
| **App 1.8.1 đang cài hiện câu kiểm tra nhưng không phát âm thanh, học sinh mất lượt** | Câu kiểm tra dùng loại nộp mới `exam`, không dùng `quiz`. App cũ thấy loại lạ nên không cho bấm |
| App cũ không tải được tệp | Trong giai đoạn chuyển, bài nhận tệp vẫn kèm `text` hoặc `video_link` |
| App cũ xem bài có tệp | Thấy dòng «Đã gửi …», không thấy tệp |
| Bài nộp, tiến độ cũ | Không migration dữ liệu; RPC cũ giữ tham số |
| Điểm đang nhớ trên máy (bản xem trước) | Không nhập lên máy chủ: chưa phát hành, không xác minh được |

Câu 1.4, 1.5 hiện khai `accepts:['quiz']`; đổi sang `exam` là việc của phiên biên tập trước khi phát hành Buổi 1.

Trên app:
- Chụp/chọn ảnh dùng ô chọn tệp của WebView, không cần plugin mới. iOS đã khai quyền camera và micro; Android đã khai micro.
- Phải sửa lời giải thích quyền micro trên iOS (đang ghi bản thu chỉ lưu tạm trên máy) và khai lại nhãn quyền riêng tư trên kho ứng dụng.
- Ghi âm: iOS ra mp4, Android có thể ra webm. Ưu tiên mp4; **phải thử máy thật** việc iPhone cũ phát tệp webm.

Xoá tài khoản: `delete_my_account` không tự xoá tệp trong kho. Đợt 2 phải có bước xoá tệp (kho ứng dụng yêu cầu), và dọn tệp tải lên mà không nộp.

## 5. Các đợt triển khai

| Đợt | Nội dung | Cỡ | Kết quả dùng được |
|---|---|---|---|
| 0 | Owner chốt mục 6; đọc production (gói Supabase, trần tải tệp, dung lượng kho, số bài trả) | Nhỏ | Con số thật |
| 1 | Lượt làm + điểm bài kiểm tra ở máy chủ | Vừa | Phát hành được bài kiểm tra Buổi 1 trên web |
| 2 | Ảnh, ghi âm, tệp âm thanh | Lớn | Nộp bài thực hành ngay trong Class |
| 3 | Chấm theo tiêu chí, trả điểm | Vừa | Trọn quy trình câu thực hành |
| App | Một bản app gộp đợt 1–3 | Vừa | iOS và Android |
| 4 | Video tải thẳng | Vừa | Sau khi biết chi phí |
| 5 | AI đề xuất điểm | Riêng | Thầy duyệt |

Mỗi đợt: nhánh riêng tách từ `origin/main`; SQL có preflight / postflight / rollback; kiểm trên PostgreSQL tạm; kiểm giao diện theo Curriculum Guard; Owner nghiệm thu trên web thật rồi mới sang đợt sau.
Tạo policy kho sẽ khoá `auth.users` và `storage` trong lúc chạy, nên chạy giờ vắng.
Giao diện bài kiểm tra (`QuizCheckpoint`, `examScore`) đang ở nhánh `content/dh2-chang1`: đợt 1 lấy riêng phần mã đó, không đụng nội dung.

## 6. Cần Owner quyết

| # | Câu hỏi | Đề xuất |
|---|---|---|
| Q1 | Video tải thẳng ngay từ đầu? | Chưa. Dùng link; làm ở đợt 4 |
| Q2 | Trần mỗi lần nộp | 5 ảnh (thu nhỏ còn 2000 px); ghi âm 5 phút; tệp âm thanh 20 MB |
| Q3 | Giữ tệp bao lâu | Theo tài khoản; riêng video xét lại khi làm đợt 4 |
| Q4 | Ai xem được tệp | Mặc định «Chỉ Thầy», học sinh tự chọn chia sẻ cho lớp. Bài kiểm tra luôn chỉ Thầy |
| Q5 | Câu kiểm tra được làm mấy lần | **Đã đổi 15/12 theo Owner:** không giới hạn; học sinh tự bấm «Làm lại», không cần Thầy mở; lưu đủ lịch sử (đáp án, điểm, thời gian); mặc định hiện lượt gần nhất. (Đề xuất ban đầu «một lượt + Thầy mở lại» đã bỏ.) |
| Q6 | Điểm có chặn mở buổi kế không | Không; giữ luật Đạt như hiện nay |

## 7. Ngoài phạm vi

Ngân hàng câu hỏi, bảng điểm tổng hợp cả lớp, xếp hạng, hạn nộp, chống gian lận, ghi âm nhận xét của Thầy.
