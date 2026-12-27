# Bàn giao phiên nâng cấp App chung: link "Mời vào phòng tập" (17/12/2026)

## YÊU CẦU BẮT BUỘC (Owner)
Bấm link trong App phải **mở thẳng Studio**, không phải bấm "Vào phòng thu" thêm lần nào.
Chưa đăng nhập → đăng nhập xong tự vào đúng Studio. Giữ nguyên phân quyền.

## Hiện trạng
- Web đã phát hành (TeamLab main ba655d8).
- App 1.8.2 đã nhận link phòng (`useStudioRoomLink` → `StudioPage`), nhưng đường phòng CHƯA khai trong AASA/manifest nên link mở ở trình duyệt.
- App Store ngày 17/12 còn 1.8.0.

## Việc cần làm
1. **Bỏ màn "Chuẩn bị thu" trong App** (cần bản build mới):
   - TeamLab `src/lib/studioArrival.ts` đang CỐ Ý bỏ qua `?classapp=1`. Cho phép khi khung App báo "mở từ link" (đề xuất tham số `vaothang=1`), có test.
   - Class `useStudioRoomLink`/`StudioPage.studioSrc`: gắn tham số đó CHỈ khi mở từ link (chọn bài trong App giữ như cũ).
   - Cập nhật `ios-embed/teamlab.ref` (đang 23773a9) tới commit TeamLab có thay đổi trên.
   - Người chưa được phân vai vẫn ở "Chuẩn bị thu" (không có gì để thu).
2. **Mở App từ link** (PR nháp #113, nhánh này):
   - CHỈ gộp sau khi App Store đã phát hành bản >= 1.8.2 (1.8.0 gặp link phòng sẽ báo không hỗ trợ).
   - Chạy `bash tests/deeplink/os/ios-universal-links.sh` trên máy có Xcode. Test `os-verified` đang đỏ CÓ CHỦ ĐÍCH cho tới khi đó. Không sửa tay mã băm.
   - Android: intent-filter mới cần bản build mới.
3. **Thanh "Mở trong TeamLab"** (nếu bật APP_PROMPT_*): khách bấm link phòng nay được chuyển tới `/start?return=…`, nên thanh trên trang phòng không còn hiện cho khách. Trong Zalo (Universal Links không tự mở) cần cho thanh hiện ở trang đăng nhập có return là phòng.
4. Nghiệm thu máy thật: link từ Zalo → App → đúng Studio → thu được, cả đã và chưa đăng nhập.

Kiểm thử Web liên quan: TeamLab `tests/e2e/studio-invite.e2e.mjs`; Class `tests/deeplink/web/share-acceptance.e2e.mjs` (11/11 trên production 17/12, bản cập nhật nằm ở nhánh này).
