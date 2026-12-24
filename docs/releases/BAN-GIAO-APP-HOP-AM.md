# Bàn giao cho phiên App TVA Guitar: hợp âm bị tắt trong app (24/12/2026)

**Hiện tượng:** app báo "Hợp âm chuẩn hóa chưa được bật trên máy chủ này".

**Nguyên nhân:** `chooseChordBackend` (`src/thuvien/chordLibrary.ts`) trả `disabled` khi bản build production không có
`VITE_CHORD_LIBRARY_BACKEND=rpc`. Biến này được đặt cho web trên Netlify; bản build app không nhận được. App không gọi
máy chủ. Lỗi có từ trước MBO 01; không liên quan `edu_tools.enabled` hay `config.works_ui`.
Kết luận từ mã nguồn + thông báo Owner thấy; chưa soi trực tiếp gói app đã dựng.

**Ảnh hưởng (trong app):** danh sách hợp âm ở Thư viện, trang xem `/hopam`, xem và phát thẻ hợp âm trên bảng tin.
Học viên cũng gặp. Web không thuộc phạm vi lỗi này.

**Khắc phục**
1. Đưa `VITE_CHORD_LIBRARY_BACKEND=rpc` vào cấu hình build native (cách đặt biến native đang dùng của phiên App).
2. Nối chốt: `package.json` → `"build:native": "node scripts/kiem-cau-hinh-native.mjs && tsc -b && vite build --mode native && …"`.
   Nối SAU bước 1, nếu không build sẽ dừng. Cập nhật `docs/releases/native-bundle-gate.md`.
3. Bản `rpc` cũng mở đường phân tích/OCR của Thư viện (`ThuVienPage.tsx`, `PRODUCTION_ANALYZER/EXTRACTOR`): thử trên máy thật.
4. Phát hành bản app mới; nghiệm thu: mở "Khói thuốc đợi chờ (Bản full)" trong Thư viện và một thẻ hợp âm trên bảng tin.

**Lưu ý:** bản app build từ `main` sau 24/12 chứa giao diện "Tác phẩm" (bật theo `config.works_ui`, đang bật) cho người
vào được `/thuvien`. Cần thử màn này trên điện thoại trước khi gửi kho.
