# Deep Linking — hạ tầng dùng chung (khảo sát 30/11/2026, CHỜ DUYỆT, chưa sửa mã)

## Mục tiêu Owner chốt
Chia sẻ nội dung nào trong hệ TVA Guitar thì người nhận mở đúng nội dung đó trong app. Không tự xuất bản, không đổi quyền.
Đồng ý nguyên tắc tách "bài hát" (công khai) và "phòng Studio" (cần đăng nhập). CHƯA duyệt thay link phòng bằng link bài,
hoặc tự chuyển hướng link phòng cũ (thay mục 3 trong 1.8.0-khao-sat-chia-se.md). Giữ nguyên DB, quyền, trình phát, thu âm.

Mức bằng chứng: đọc mã (TeamLab 9280d776 = bản nhúng; cs-rhythm-editor). Chưa chạy; chưa kiểm RLS trên production.

## Luồng chung đề xuất
link → inbox (đã có) → bảng tuyến (kiểm tham số) → mức truy cập
  công khai  → màn công khai (đã có: bài hát)
  tài khoản  → nhớ đích → đăng nhập + các cổng → mở màn đích → quyền do chính màn/server quyết
  không hỗ trợ → thông báo + "Mở trên web" / "Cập nhật"

## Bảng tuyến (hợp đồng link)
Mỗi dòng: id · đường dẫn HTTPS chuẩn · tham số hợp lệ · mức truy cập · màn xử lý · phiên bản app tối thiểu ·
bật gợi ý mở app · adapter xem trước · nhãn chia sẻ. Mở rộng DEEP_LINK_ROUTES hiện có; test giữ khớp AASA/manifest.
Tái dùng: netlify/og (registry + routeCoverage), src/share (ShareRef: tool_artifact, class, class_session, chord_sheet,
share_note; "tham chiếu không cấp quyền"). TeamLab là repo riêng → giữ bản sao hợp đồng + test đối chiếu.

## RỦI RO QUYẾT ĐỊNH: lệch phiên bản
AASA nằm trên server, áp ngay cho mọi bản iOS có Associated Domains. Build 36 gặp đường dẫn ngoài DEEP_LINK_ROUTES thì
bỏ qua (deepLinkInbox: !target → return) → nếu AASA thêm link phòng, app bật lên mà không làm gì, người dùng không tới web.
Hiện AASA chỉ có bài hát nên chưa ảnh hưởng. Vì vậy:
1) Bản công khai đầu tiên phải có lưới an toàn "chưa hỗ trợ → mở web/cập nhật" (mở web không được lặp về app — cần thử máy thật).
2) Chỉ mở rộng AASA khi máy thử đã có bản xử lý được; trước đó thử bằng tvaguitar://open/<đường dẫn> (không cần AASA).
3) 1.7.0 không có Associated Domains → không bị ảnh hưởng.
Lưới an toàn này cũng là cách xử lý điều kiện chặn "Android giữ link ngoài phạm vi".

## 1. Mở phòng Studio trong app
- Có sẵn: Studio nhúng; bản nhúng đã đọc hash #/project/<pid>/team/<tid> lúc khởi động và giải sau đăng nhập.
- Link Team công khai chỉ có slug + teamId → app đổi slug → projectId bằng đọc bảng projects (quyền đọc hiện có;
  TeamLab đang select *; app đã đọc projects ở myBandsApi) → dùng hash. Có thể CHƯA cần sửa TeamLab cho bước mở cơ bản.
- Cần sửa app: studioSrc nhận teamId; key của StudioPage gồm teamId (hiện chỉ projectId, đổi phòng cùng Team sẽ không điều hướng);
  MobileView studio thêm teamId; MobileShell nhận đích chờ.
- Thiếu: không giải được Team → TeamLab lặng lẽ về danh sách; cần thông báo "không tìm thấy hoặc chưa có quyền".
- Đang ở Studio: nạp phòng khác sẽ dựng lại iframe → có thể mất bản đang thu. Giao thức nhúng chưa báo trạng thái thu.
  Lát đầu: Studio đang mở → hỏi, mặc định ở lại. Sau: TeamLab gửi thêm trạng thái bận.
- Quyền: cùng mã TeamLab + cùng phiên → theo quy tắc hiện hành. Chưa kiểm thực tế người không phải thành viên thấy gì.
- Team riêng tư dùng hash /teamlab/#/…: Android không lọc được fragment; server không thấy fragment (không xem trước/gợi ý riêng).
  iOS AASA lọc được "#". Cần dạng đường dẫn chỉ gồm ID → Owner quyết riêng (hiện quy tắc: Team riêng tư không bao giờ dùng path).
- Android cho Team công khai: pathPattern /teamlab/band/.*/room/studio/.* (CHƯA kiểm chứng) — không nhận trang Band.

## 2. Nhớ đích qua đăng nhập
- App đăng nhập email+mật khẩu ngay trong app (không thấy OAuth/OTP). Cổng: tải phiên → khách → thiếu hồ sơ → nội quy → MobileShell;
  TeamLab còn màn buộc đổi mật khẩu.
- Một kho "đích chờ": id tuyến + tham số đã kiểm (không lưu URL thô), thời điểm, người dùng lúc nhận.
  Lưu bền (qua tắt app), hết hạn 30 phút (đề xuất), dùng một lần, link mới đè link cũ, xoá khi huỷ/đăng xuất/đổi sang tài khoản khác.
  Chỉ tiêu thụ khi qua hết cổng. Thiếu quyền → thông báo, xoá đích, không lặp. Có nút "Để sau".
- authReturn.ts (web, ?return=) giữ nguyên; dùng lại nguyên tắc kiểm đích. Nhớ đích trên web TeamLab là việc riêng, chưa đề xuất.

## 3. Link HTTPS chuẩn
- TeamLab: link gửi đi ghép từ trang đang chạy chỉ ở studioShareUrl (App.tsx:536, TeamRoom.tsx:1826).
- Class: PublicationCard đúng (SHARE_ORIGIN). Còn GroupManager (link mời, origin đang chạy) và DailyMailPage (BASE_URL) cần xét ngữ cảnh.
- Hằng origin lặp: CLASS_WEB_ORIGIN, SHARE_ORIGIN, LINK_ORIGIN, TeamLab SHARE_ORIGIN, Solo01 CANONICAL.
- Đề xuất: mỗi repo một hàm tạo link từ id tuyến + tham số, origin cố định, không đọc window.location; chốt test với origin
  capacitor://localhost, https://localhost, preview → luôn ra https://class.vananhaudio.com. Team riêng tư: giữ dạng hash, đổi gốc.
- App chỉ nhận bản sửa TeamLab khi build mới (teamlab.ref); bản nhúng hiện cũ hơn web main.

## 4. Gợi ý mở / tải app dùng chung
- Chèn ở một chỗ: Edge Function xem trước (og.ts, og-teamlab.ts đã phủ /teamlab/song, /teamlab/band) theo bảng tuyến:
  thẻ apple-itunes-app + một script chung. Không viết riêng từng màn. Hash riêng tư không nhìn thấy từ server.
- Không hiện: trong app, ?embed, iframe, máy tính, tuyến chưa có bản app CÔNG KHAI hỗ trợ. Có công tắc tắt. Không che trình phát/nút thu.
- Safari: Smart App Banner (app-argument cần thử). Zalo/khác: nút tvaguitar:// + nút App Store riêng (không biết app đã cài hay chưa).
  Android: intent:// có fallback CH Play. Không có "cài xong tự mở đúng bài".

## 5. Mở rộng (màn tương ứng trong app CHƯA rà từng mục)
bài hát (xong, công khai) · phòng Studio Team công khai · phòng Team riêng tư · buổi học /me/classes/<id>/sessions/<n> · lớp ·
hợp âm · vùng khoanh bản nhạc · sản phẩm công cụ. Link mời nhóm có mã bí mật: xét riêng, không đưa vào đợt đầu.

## Các lát (mỗi lát duyệt riêng)
L0 Nghiệm thu build 36/19 bằng nút chia sẻ thật (Bảng tin Class); kiểm "Copy link bài" trong app. Không sửa mã.
L1 Link chuẩn HTTPS (TeamLab web; app nhận ở build sau).
L2 Lưới an toàn + bảng tuyến tối thiểu + sửa chặn Android. BẮT BUỘC trước 1.8.0 công khai.
L3 Nhớ đích qua đăng nhập (thử bằng tvaguitar://).
L4 Mở phòng Studio Team công khai trong app (tvaguitar://), thông báo quyền, chặn gián đoạn thu; máy thật: thành viên,
   người đăng nhập không phải thành viên, khách; micro/thu/nghe lại.
L5 Bật AASA + manifest cho link phòng, chỉ sau khi L2–L4 đạt trên máy thật.
L6 Giao diện hai mục đích chia sẻ (thêm "Chia sẻ bài hát" khi đã xuất bản; link phòng giữ nguyên). Có thể làm sau L1.
L7 Gợi ý mở/tải app, bật sau khi bản hỗ trợ đã công khai.
L8 Team riêng tư (sau khi quyết dạng đường dẫn), rồi buổi học và loại khác.
Đề xuất phát hành: 1.8.0 = bài hát + L2; phòng Studio ở 1.9.0 (L3–L5).
