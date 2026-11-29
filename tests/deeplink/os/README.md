# Deep Linking — test bằng cơ chế thật của hệ điều hành

| | Mô phỏng/tĩnh (`npm run test:deeplink`) | Thật (thư mục này) |
|---|---|---|
| Chạy ở | mọi nơi, Netlify/CI | macOS + iOS Simulator · máy ảo/thiết bị Android ≥ 12 |
| Chứng minh | đúng cấu hình đã chốt, logic phân giải URL | iOS/Android thật sự mở app hay trình duyệt |

**Vì sao cần:** 30/11/2026 bộ mô phỏng đạt, nhưng iOS coi luật loại `/teamlab/song/*/*` khớp cả `/teamlab/song/<slug>` → không link nào mở app.

## Đổi AASA — đúng thứ tự
1. Đẩy nhánh, mở PR → lấy địa chỉ riêng của deploy (`<deployid>--reliable-genie-43d4dc.netlify.app`).
2. `LINK_HOST=<địa chỉ đó> bash tests/deeplink/os/ios-universal-links.sh` → 8/8 thì script ghi `../os-verified.json`.
3. Commit `os-verified.json` cùng AASA, rồi mới xin duyệt gộp.
4. Sau deploy: chạy lại không đặt `LINK_HOST` (đường máy chủ Apple). Chưa kịp cập nhật thì `LINK_MODE=developer` để thử trước.

## Bẫy của máy chủ Apple (app-site-association.cdn-apple.com)
- Giữ bản đệm **riêng theo Accept-Encoding**. `curl` trơn có thể thấy file mới trong khi thiết bị (gzip) vẫn nhận file cũ.
  Kiểm bằng `curl --compressed -H 'Accept-Encoding: gzip'`. Đệm tới ~6 giờ.

## Android
`android-app-links.sh` — xem chú thích đầu file. Xác minh THẬT trên tên miền thật chỉ đạt với bản Google Play ký.
Thử trọn quy trình xác minh khi chưa có bản đó: preview có `assetlinks.json` khai khoá debug + APK đổi host sang preview
(nhánh tạm, **không bao giờ gộp**, xoá ngay sau khi thử).

## Không test nào ở đây chứng minh
Hành vi trong Zalo/Messenger, âm thanh nghe được, hay máy thật.
