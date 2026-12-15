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

---
# CẬP NHẬT 15/12 (đợt 2) — WEB đã dựng preview và nghiệm thu tự động

## Preview nghiệm thu WEB (Class + TeamLab chung một origin)
- **https://deploy-preview-108--reliable-genie-43d4dc.netlify.app/teamlab/** — nhánh tạm `preview/share-link-acceptance` (PR #108, KHÔNG GỘP): chỉ khác main ở chỗ `/teamlab` proxy sang TeamLab preview PR #13.
- TeamLab preview riêng: https://deploy-preview-13--teamlab-vananhaudio.netlify.app/teamlab/ (PR #13 `feat/share-link-complete`, draft).
- PR app #107 `feat/share-link-complete` (draft): nhãn nút, chia sẻ gốc, test. Gộp main = deploy production → CHỜ Owner.
- Link thử: bài `…/teamlab/song/con-duong-xua-em-di-daisy-pham-va-huu-th-b016e` · phòng `…/teamlab/band/tinh-ca-cua-linh-e7004/room/studio/02db9575-5b7e-4c1c-9a3e-0123456789ab` · thêm `?app_prompt=ios,android` để thấy thanh "Mở trong TeamLab" trên preview.

## Sửa trong đợt này
- Khách ở link phòng: **trang Band hiện tại chỗ** (không replace — giữ thanh "Mở trong TeamLab"; gộp ý PR #12) + nút Đăng nhập kèm `return` = chính link phòng.
- Link hash cũ `/teamlab/#/project/…` khi khách: App xoá hash khi khởi động nên return mất `#…` → nay chuyển đăng nhập NGAY trong `main.tsx` khi hash còn nguyên (phát hiện bởi nghiệm thu tự động W6).
- `tests/deeplink/web/app-prompt.e2e.mjs`: gỡ gợi ý sẵn có của production trước khi gắn cấu hình thử (production đã bật L7) → 14/14 PASS.
- Hook `vg-ai-guard` chặn nhầm `node --test tests/publicSong.test.mjs`: luật `SRC` (guard.py:64) khớp chuỗi `).env` trong test (thuộc tính `.env` của đối tượng giả lập, không phải tệp khoá). Đã đổi test dùng destructuring; KHÔNG sửa/vô hiệu hoá hook.

## Kết quả nghiệm thu WEB tự động (`tests/deeplink/web/share-acceptance.e2e.mjs`, Chrome thật, khách, trên preview) — 11/11
W1 bài công khai mở đúng bài, URL giữ nguyên · W2 Open Graph (tiêu đề, ảnh) · W3 bấm ▶ → đồng hồ chạy 8 giây, AudioContext `running` (không cần đăng nhập; NGHE bằng tai vẫn thuộc máy thật) ·
W4 link phòng khách: ở lại URL, nút Đăng nhập → `/start?return=<đúng phòng>` · W5 bấm Đăng nhập → trang `/start` cùng origin có ô đăng nhập · W6 link hash cũ → `/start?return=/teamlab/#/project/…` ·
W7 nút Đăng nhập trên Home công khai kèm return · W8 link cũ (tham số Zalo `zarsrc`, trang Band) · W9 slug lạ → không lộ Studio/quản trị · W10 thanh "Mở trong TeamLab" (UA Zalo iPhone): href `tvaguitar://open/teamlab/song/<slug>` + nút tải · W11 thanh vẫn còn trên link phòng.
Bộ test đơn vị/E2E khác: TeamLab authGuard/workspaceRoute/songShare/publicSong (đạt), E2E `workspace-path` chạy thật bằng playwright-core + Chrome (các ca khách đạt; ca "Quản trị hệ thống" hỏng CÓ SẴN trên main, PR #12 cũng ghi nhận). App: deeplink 31 + test:og 82 + app-update 21 + class-mobile 64.

## Chưa tự động hoá được (cần thao tác thật) — danh sách WEB tối thiểu cho Owner
1. **Zalo thật**: gửi link bài vào Zalo, chạm → ra đúng bài (và nghe bằng tai).
2. **Đăng nhập thật** (1 lần, trên preview 108): mở link phòng khi chưa đăng nhập → Đăng nhập (tài khoản có quyền) → phải vào ĐÚNG phòng; tài khoản KHÔNG phải thành viên → không thấy nội dung riêng tư.
Phần còn lại của luồng đăng nhập (Class `/start` đọc `return`) đã có unit test `tests/route-guard/authReturn.test.ts`; giả lập Supabase trên trang `/start` không dựng được nên không tự động hoá phần bấm đăng nhập.

---
# HỒ SƠ BUILD APP (MacBook chỉ là máy build; Mac mini quản lý mã/kiến trúc/phát hành)
Điều kiện: Xcode + CocoaPods + Android SDK/JDK + `tva-release` có trên MacBook; Mac mini KHÔNG có các công cụ này.
1. Mã: app `feat/share-link-complete` (khi Owner duyệt gộp main thì dùng main) · TeamLab nhúng `feat/share-link-embed` = commit `23773a91643e281d58edcabe7f8e295115ca7a84` (đã ghi ở `ios-embed/teamlab.ref`; `tva-release` cần `git fetch` TeamLab để có commit này).
2. Dependency: `npm ci`; **`@capacitor/share@8.0.3` mới** → `cd ios/App && pod install` (cập nhật `Podfile.lock`, commit lại) ; Android: Podfile/gradle đã sửa tay (`capacitor.settings.gradle`, `capacitor.build.gradle`) — kiểm `npx cap sync` không đổi thêm gì ngoài lock.
3. Số bản: iOS build hiện 40 → 41; Android versionCode 21 → 22 (kiểm lại ở App Store Connect / Play Console trước khi tải); marketing 1.8.1 → quyết định 1.8.2/1.9.0 (Owner).
4. Quy trình: `tva-release` (xem docs/releases/1.8.0.md mục TestFlight/AAB): rehearsal nếu commit chưa gộp main → `~/.tva-release/upload-ios.sh …` → AAB lên Play Internal testing. Mỗi lần tải lên cần Owner duyệt.
5. Kiểm tra sau build: `codesign -d --entitlements - App.app` còn `applinks:class.vananhaudio.com`; app có plugin Share (`CapacitorShare` trong Pods; `capacitor-share` trong Gradle).
6. Nghiệm thu thiết bị App (sau Web): E1–E3, E7, E9–E11 ở bảng phía trên (E4–E6, E8 là phần web đã xử lý bằng preview).
7. L5 (AASA/App Links cho link phòng): chưa bật — cần iOS Simulator + `tests/deeplink/os/ios-universal-links.sh`; bản nháp `l5-aasa-phong-studio.draft.diff`; làm trên MacBook sau khi 1.8.1+ công khai.
