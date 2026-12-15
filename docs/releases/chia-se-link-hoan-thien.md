# Hoàn thiện chia sẻ bài hát TeamLab (15/12/2026) — đầu mối: Mac mini

Kế thừa toàn bộ Deep Linking 1.8.0/1.8.1 của MacBook (L1, L2, L3 đích chờ cho phòng Studio, L6 hai kiểu chia sẻ, L7 gợi ý mở app).
Doc này chỉ ghi PHẦN BỔ SUNG và đợt nghiệm thu duy nhất. **CHƯA merge main, CHƯA deploy, CHƯA build.**

## Đối chiếu 8 tiêu chí nghiệm thu
| # | Tiêu chí | Trạng thái |
|---|---|---|
| 1 | Zalo → đúng bài | Đã có (link `/teamlab/song/<slug>`, slug bất biến). Zalo iOS không kích hoạt Universal Link → web mở đúng bài + thanh "Mở trong TeamLab" |
| 2 | Cần đăng nhập → đăng nhập xong tới đúng đích | **MỚI (web)**: TeamLab chuyển khách tới `/start?return=<đường dẫn+hash>` thay vì `/me` trơn; Class `/start` đã hỗ trợ `return`. Chốt chống vòng lặp 15 giây. App: đích chờ phòng Studio đã có từ build 40. Bài công khai không cần đăng nhập. Đăng nhập chỉ email+mật khẩu (không có dịch vụ ngoài) nên đích không rời khỏi trang |
| 3 | Đã cài app → mở thẳng bài | Đã có (Universal Link/App Links cho bài hát; đã thử iOS/Android giả lập) |
| 4 | Chưa cài app → web đúng bài | Đã có |
| 5 | Nút "Mở trong TeamLab" | **MỚI**: đổi nhãn thanh L7 (trước: "Mở ứng dụng"). L7 đang bật ở production cho 1.8.0 |
| 6 | Chia sẻ từ Web/App → link https hợp lệ | L1 đã có (gốc cố định `https://class.vananhaudio.com`). **MỚI**: hộp chia sẻ gốc cho Android (WebView không có Web Share): `@capacitor/share` + cầu `window.__tvaNativeShare`; Studio nhúng gọi qua `window.parent` |
| 7 | Tách chia sẻ bài công khai / mời vào phòng | Đã có (L6 `ShareSongSheet`); quyền không đổi. Bài của Team RIÊNG TƯ vẫn chỉ có "Mời vào phòng" (cần đổi DB mới có link nghe — chưa làm) |
| 8 | Link cũ không hỏng | **MỚI**: `tests/deeplink/legacy-links.test.ts` (14 ca: bài, tham số Zalo, scheme, phòng, Band, hash riêng tư, embed, link `capacitor://` hỏng của 1.7.0); test authGuard giữ hash cũ |

## Nhánh (đã push, chưa merge)
- App `feat/share-link-complete` (từ main fdc40482): nhãn nút, `@capacitor/share`, `src/lib/nativeShare.ts`, legacy-links, `ios-embed/teamlab.ref` → `23773a91…`.
- TeamLab web `feat/share-link-complete` (từ main 8f4ad95): đăng nhập giữ đích; cầu chia sẻ.
- TeamLab nhúng `feat/share-link-embed` (từ `0f70eb5` = dòng nhúng cũ): chỉ thêm cầu chia sẻ gốc (cherry-pick).

## Kiểm thử đã chạy trên Mac mini
App: test:deeplink 31/31 (gồm native-share 2, legacy-links 14) · test:og 82 · app-update 21 · class-mobile 64 · `tsc -b` sạch · e2e L7 trình duyệt thật: ca nhãn/intent/scheme/iframe/đóng PASS;
4 ca "mặc định tắt/không che nút/độc lập iOS-Android/embed" HỎNG vì chúng so với production đã BẬT L7 (cờ `APP_PROMPT_*_RELEASED=1.8.0`) — không phải do thay đổi này, cần viết lại mốc.
TeamLab web: authGuard + workspaceRoute + songShare + classHome + publicSong (65 ca) đạt; tsc 7 lỗi CÓ SẴN, không thêm. Nhúng: songShare 13/13.
E2E `workspace-path` đã cập nhật theo hành vi mới nhưng CHƯA CHẠY (Mac mini không có Playwright).

## KHÔNG làm được trên Mac mini — cần MacBook/Owner
- Mac mini KHÔNG có Xcode, CocoaPods, iOS Simulator, Android emulator, `tva-release`. Build iOS/Android, `pod install` (Podfile.lock sẽ đổi vì thêm CapacitorShare — Podfile đã sửa tay), ký, TestFlight/Play: chạy trên MacBook. MacBook hiện không truy cập được từ Mac mini (ssh timeout).
- **L5 (AASA + App Links cho link phòng Studio) CHƯA bật**: luật bắt buộc thử trên iOS Simulator + deploy preview (`tests/deeplink/os/README.md`). Bản nháp: `docs/releases/l5-aasa-phong-studio.draft.diff` (rules + AASA + manifest + test). Hiện link phòng mở app qua thanh "Mở trong TeamLab" (`tvaguitar://`) và đích chờ. Chỉ gộp AASA khi 1.8.1+ đã công khai.
- Số build: iOS đang 40, Android versionCode 21 → tăng khi build.

## ĐỢT NGHIỆM THU THIẾT BỊ DUY NHẤT (sau khi có preview web + build mới)
Chuẩn bị: PR của 2 repo TeamLab + app → deploy preview; iPhone cài build mới (TestFlight); Android cài AAB (Internal testing).
| # | Thao tác | Đạt khi |
|---|---|---|
| E1 | Safari riêng tư → Home TeamLab → Nghe ngay → Chia sẻ → Zalo (Cloud của tôi); app đăng xuất + tắt; chạm link trong Zalo | mở web đúng bài; thanh "Mở trong TeamLab" → chạm → app mở đúng bài; ▶ nghe ≥ 15 giây |
| E2 | Như E1 nhưng app đang chạy (đã đăng nhập, ở một màn dễ nhớ) → chạm link → Đóng | đúng bài; Đóng về màn cũ |
| E3 | Máy chưa cài app (hoặc gỡ app) → chạm link Zalo | web đúng bài; "Tải ứng dụng" → kho |
| E4 | Studio → Chia sẻ → "Mời vào phòng tập" → gửi Zalo cho tài khoản/khách; khách (chưa đăng nhập) chạm link trên Safari | tới trang đăng nhập Class; đăng nhập → vào ĐÚNG phòng (không về trang chủ) |
| E5 | Như E4 với link dạng cũ `…/teamlab/#/project/…/team/…` (Team riêng tư) | đăng nhập xong vào đúng phòng |
| E6 | Người đã đăng nhập nhưng KHÔNG phải thành viên mở link phòng | không thấy nội dung riêng tư; thông báo rõ |
| E7 | Trong app (iPhone): Studio → Chia sẻ → hộp chia sẻ iOS → Zalo; Android: cùng thao tác | iPhone: hộp iOS; Android: hộp chia sẻ Android (không còn chỉ "Đã sao chép"); link bắt đầu `https://class.vananhaudio.com` |
| E8 | Máy tính: Home → Chia sẻ / Sao chép liên kết; dán trình duyệt | mở đúng bài |
| E9 | Dán link vào Zalo/Messenger/iMessage, xem thẻ xem trước | có ảnh + tên bài (bài công khai); link phòng/bài riêng tư KHÔNG lộ tên |
| E10 | Mở lại 3 link đã chia sẻ trước đây (bài, phòng Studio Team công khai, Band) | vẫn đúng như trước |
| E11 | Studio thu + nghe lại sau khi cài bản mới | như 1.8.1 |
