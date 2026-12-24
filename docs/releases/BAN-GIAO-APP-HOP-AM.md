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

## Đồng bộ giao diện thư viện Tác phẩm (Owner chốt 24/12, cùng bản app này)
Một mã giao diện thư viện cho web và app (`src/thuvien`); app vẫn đóng gói, không bật `server.url`, không nhúng web.
Build từ `main` (có MBO 01, PR #114) là app nhận giao diện Tác phẩm theo công tắc `edu_tools.music_library.config.works_ui`
(đang bật, dùng chung với web). Hai danh sách cũ còn giữ trong giai đoạn chuyển tiếp; giữ nguyên liên kết cũ, không đổi dữ liệu.

**Nghiệm thu (Owner, iPhone + Android):** Thư viện hiện danh sách Tác phẩm và dùng được trên màn nhỏ · mở hợp âm trong
Thư viện và trên bảng tin · mở bản nhạc Hạ Trắng · Nhịp & Phách và Studio chọn được bài · liên kết `/hopam/` cũ mở được.

## Sau bản app này (chưa giao): bỏ hai danh sách cũ
MBO 01 đã đóng 24/12. Bổ sung vào trang Tác phẩm: gỡ/khôi phục sản phẩm; nháp và duyệt hợp âm; sửa tên, tác giả từng
sản phẩm; mở Rhythm Scroll; nạp bài cho người có quyền biên tập nhưng không có quyền `manage`. Đủ rồi mới bỏ hai màn
danh sách cũ, giữ trình xem/soạn, địa chỉ cũ và dữ liệu.
