# Khai báo mã hoá (Apple Export Compliance) — TVA Guitar

Cập nhật 29/11/2026. Owner duyệt phương án: gỡ mã hoá đóng kèm không dùng tới.

## Khai báo hiện dùng
`ios/App/App/Info.plist`: `ITSAppUsesNonExemptEncryption = false` — tương đương trả lời
“None of the algorithms mentioned above” ở App Store Connect (nên ASC không hỏi lại).

## Cơ sở
- Kết nối mạng: HTTPS bằng mã hoá của iOS. Băm SHA-256: WebCrypto của hệ thống.
- Không có lệnh encrypt/decrypt trong mã app; framework nhúng chỉ Capacitor, Cordova.
- jsPDF kèm bộ đặt mật khẩu PDF (MD5 + RC4 40-bit tự cài) mà app không dùng → **gỡ khi build** (`vite.jspdf.ts`).
  Build ≤ 34 (gồm bản 1.6.x, khai “No”) còn chứa đoạn này.

## Chốt tự động (script phát hành dừng nếu không đạt)
- `npm run test:pdf-export` — mã đã cắt; PDF giống bản gốc từng byte; đòi mật khẩu thì báo lỗi.
- `python3 scripts/check-no-bundled-crypto.py <dist | App.app | ipa>` — dấu hiệu mã hoá đóng kèm, tên thư viện mật mã, khoá Info.plist.
- Khi nâng jsPDF hoặc đụng xuất PDF: `node tests/pdf-export/browser/run.mjs` (hai chức năng xuất thật, cần Chrome).

## PHẢI rà lại khai báo khi
thêm thư viện/SDK/pod mới · cần đặt mật khẩu hay mã hoá tệp · mã hoá đầu cuối, VPN, thuật toán tự cài.
Chốt tự động chỉ bắt dấu hiệu đã biết, không chứng minh tuyệt đối. Đây là ghi chép kỹ thuật, không phải tư vấn pháp lý.
