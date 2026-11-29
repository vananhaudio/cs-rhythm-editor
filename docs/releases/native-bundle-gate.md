# Chốt chặn gói native (App + TeamLab)

## Sự cố
iOS **1.6.1 (32)** được phát hành **không có `public/teamlab/`**. Trong app, Studio nạp
`/teamlab/index.html?classapp=1`; Capacitor iOS không tìm thấy tệp nên báo lỗi tải cho khung → trắng màn hình.

- Nguyên nhân: script archive riêng chạy `npm run build` (web) + `npx cap copy ios`.
  TeamLab chỉ được đóng gói bởi `npm run build:native` (`scripts/build-teamlab-embed.mjs`).
- Cùng lệnh sai đó cũng làm mất tuỳ chỉnh chế độ native cho font Google (không chặn hiển thị).
- So gói 1.6.1 iOS ↔ Android (bỏ khác biệt do mã băm): chỉ khác TeamLab (20 tệp), thẻ font, và CSS sửa có chủ đích.
- Không liên quan deploy web: app dùng gói web nằm trong native, không tải web live.

## Chốt: `scripts/check-native-bundle.py`
Dừng khi thiếu: `index.html`/tệp nó gọi · `teamlab/index.html`/tệp nó gọi · chunk được mã tham chiếu (cả hai app) ·
chế độ nhúng của TeamLab · module bắt buộc (`REQUIRED_CHUNKS`) · tệp trong `public/` · dấu hiệu build `--mode native`.

| Nơi chạy | Khi nào | Bắt được script tự viết? |
|---|---|---|
| Xcode build phase "TVA: kiểm gói web native" | mọi build/archive **Release** | Có |
| Gradle `checkNativeBundle` (trước `preReleaseBuild`) | mọi build **release** | Có |
| `scripts/mobile-release.sh` | `dist/` và gói cuối | — |
| `tva-release`, `upload-ios.sh` (MacBook) | IPA/AAB cuối | — |

Build Debug không kiểm (dùng khi phát triển).

Thêm module bắt buộc mới: bổ sung vào `REQUIRED_CHUNKS` hoặc `check()`, kèm ca trong
`npm run test:native-bundle`. Chốt chỉ chứng minh **đủ tài nguyên**; vẫn phải nghiệm thu Studio trên máy.

## Luật phát hành
Chỉ phát hành qua `tva-release <commit> ios|android|both`. Không viết script build/archive riêng.

## Nghiệm thu Studio (bắt buộc mỗi bản)
1. Chạy `python3 scripts/check-native-bundle.py <ipa|aab>`.
2. Cài bản build, đăng nhập tài khoản có Band → Ban Nhạc → **Mở Studio (TeamLab)**: thấy Band/bài, không trắng, không báo lỗi.
3. Thêm → **Studio thu âm (TeamLab)** mở được.
4. Trên máy thật: nghe một Take; thu thử chỉ ở Band thử nghiệm (dừng thu là bản thu **tự tải lên** dự án Band).
