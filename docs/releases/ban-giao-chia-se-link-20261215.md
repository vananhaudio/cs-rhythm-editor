# Bàn giao: chia sẻ link bài hát TeamLab (Deep Linking) — 15/12/2026

Người bàn giao: phiên Mac mini (đầu mối Deep Linking). Người nhận: phiên nâng cấp App chung.
Hồ sơ chi tiết (8 tiêu chí, hồ sơ build MacBook, đợt nghiệm thu E1–E11): `docs/releases/chia-se-link-hoan-thien.md`.

## 1. Trạng thái: WEB ĐÃ PHÁT HÀNH, Owner chốt nghiệm thu Web
| Hạng mục | Giá trị |
|---|---|
| TeamLab #13 | gộp main `79e7803`; rollback tag `pre-share-link-e130776` |
| App #107 | gộp main `98e5ad87`; rollback tag `pre-share-link-dea07bc1` |
| #108 (preview), #12 (MacBook) | đã đóng, không gộp |
| Production sau phát hành | 15/15: bài mở đúng, OG cho Zalo, nghe ngay, link phòng giữ đích qua đăng nhập, link hash cũ, link cũ/`zarsrc`, slug lạ không lộ, thanh "Mở trong TeamLab", nút Chia sẻ/Sao chép dùng `https://class.vananhaudio.com/...` |
| Nghiệm thu quyền thật | Thành viên về đúng bài riêng tư; người ngoài đăng nhập được nhưng 0 hàng RLS, không thấy bài; phòng công khai thật: người ngoài chỉ thấy "Không tìm thấy phòng thu này". Tài khoản/dữ liệu thử đã xoá (projects = 12 như trước). |

Test dùng lại: `tests/deeplink/web/` — `share-acceptance.e2e.mjs` (W1–W11 trên preview/production), `share-buttons.e2e.mjs` (nút Chia sẻ/Sao chép), `login-return.e2e.mjs` (đăng nhập→về đúng phòng, Supabase giả). Cách chạy ở đầu mỗi tệp.

Chưa kiểm được: Zalo thật trên điện thoại, nghe bằng tai, link phòng công khai của THÀNH VIÊN thật (cần Team thử công khai hoặc thêm vào Band thật — chưa làm vì ảnh hưởng người dùng thật; luồng đã đạt trên bản giả lập).

## 2. Bàn giao App native — CHƯA LÀM (không build riêng)
Mã nguồn đã vào main (#107). Còn lại, cần máy có Xcode (MacBook):
1. `pod install` (đã thêm `CapacitorShare` vào `ios/App/Podfile`; `Podfile.lock` CHƯA cập nhật).
2. Tăng build iOS 40→41, Android versionCode 21→22 sau khi kiểm App Store Connect / Play Console.
3. Build bằng `tva-release`, TestFlight + Play Internal (mỗi lần tải lên cần Owner duyệt).
4. Sau build: `codesign -d --entitlements - App.app`; xác nhận plugin Share có trong Pods và Gradle.
5. Nhúng TeamLab: `ios-embed/teamlab.ref` = `23773a91643e281d58edcabe7f8e295115ca7a84` (nhánh `feat/share-link-embed` của repo TeamLab; cầu `window.__tvaNativeShare`).
6. Nghiệm thu thiết bị thật E1–E3, E7, E9–E11 (xem hồ sơ chính).

## 3. L5 (AASA + App Links cho link phòng Studio) — CHƯA BẬT
Bản nháp: `docs/releases/l5-aasa-phong-studio.draft.diff` (chưa áp dụng). Lý do dừng: đổi AASA/manifest làm hỏng `association.test.ts` và khoá băm `tests/deeplink/os-verified.json`; cần iOS Simulator + deploy preview để chạy `tests/deeplink/os/ios-universal-links.sh` rồi cập nhật băm. Chỉ bật khi 1.8.1+ đã công khai và có môi trường kiểm an toàn.

## 4. Ghi chú vận hành
- Mac mini KHÔNG có Xcode, CocoaPods, iOS Simulator, Android emulator, `tva-release`.
- SSH Mac mini → MacBook (100.114.26.90): lúc 15/12 từ timeout chuyển sang từ chối khoá (publickey). Chưa xử lý theo chỉ đạo Owner.
- `repo-guard finish`: KHÔNG XÁC NHẬN được toàn cục (treo vì MacBook không kiểm được; liệt kê ~35 repo của phiên khác chưa commit). Ba worktree thuộc nhiệm vụ (`cs-deeplink-share`, `teamlab-share`, `teamlab-share-embed`) sạch, đã push.
- Hook `vg-ai-guard` (`guard.py` luật `SRC`) từng chặn nhầm chuỗi `).env` trong test; không sửa hook theo chỉ đạo Owner.
- Còn tồn: 10 test TeamLab hỏng sẵn trên main (không thuộc nhiệm vụ); Team riêng tư chưa có link nghe công khai (cần đổi DB/RPC, cần duyệt riêng).
- Bằng chứng nghiệm thu quyền (ảnh, JSON, SQL tạo/xoá): `~/Projects/_local/deeplink-teamlab-nghiem-thu-20261215/` trên Mac mini (lưu lâu dài, không chứa mật khẩu).
