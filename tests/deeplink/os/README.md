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

`android-in-app.mjs` — màn trong app (APK debug): màn thoát, "Mở trên web" không lặp, Back, không mở lại link cũ, không có trình duyệt.
`FORCE_VERIFY=1`: trình xác minh chạy ngầm sẽ ghi đè trạng thái ép (APK debug) nên script ép lại trước mỗi ca.

## iOS: chưa tự động hoá được cú chạm "Mở trên web"
Cú bấm bằng mã vào link `target=_blank` bị WKWebView chặn (không có thao tác người dùng) → **không** dùng nó để kết luận.
01/12/2026 đã đo bằng bản dò tạm (chỉ trong Simulator): app tự điều hướng ra ngoài (cùng lệnh `UIApplication.shared.open`)
tới `/me/chat` và `/teamlab/song/SaiSlug` (đường sau NẰM TRONG AASA) → đều ra Safari, không quay lại app. Chạm thật: kiểm trên máy thật.

## Không test nào ở đây chứng minh
Hành vi trong Zalo/Messenger, âm thanh nghe được, hay máy thật.
