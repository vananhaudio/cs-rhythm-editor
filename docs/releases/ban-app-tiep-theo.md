# Cải tiến web chờ đưa vào bản app tiếp theo

App phát hành đóng gói web bên trong: thay đổi web chỉ tới người dùng app khi build một phiên bản mới từ mã đã chứa thay đổi đó.
Khi chuẩn bị bản app mới: đối chiếu danh sách này, nghiệm thu trên máy thật, ghi vào hồ sơ phiên bản rồi xoá mục đã phát hành.

## Phản hồi bài trả trong Trò chuyện (PR #97, 30/11/2026)

- Không thuộc gói 1.7.0 đã gửi kho (Android 18, iOS 35); không đổi hai gói đó, không tăng version/build trong PR này.
- Điều kiện tích hợp: commit build phải chứa commit gộp PR #97. Nhánh app tách trước đó (ví dụ `feat/deep-linking-1.8.0`) phải hợp nhất `main` trước khi build.
- Nếu phải build lại 1.7.0: build từ `main` mới sẽ kèm cải tiến này; muốn loại ra thì build từ đúng commit phát hành cũ cộng bản vá cần thiết.
- Không cần migration, quyền native, plugin hay cấu hình mới. Build như thường lệ bằng `tva-release` (xem `native-bundle-gate.md`).
- Nghiệm thu máy thật (iPhone và Android), tab Trò chuyện:
  1. Có khu "Phản hồi bài trả" ở đầu; số chưa đọc trên tab Trò chuyện gồm phản hồi chưa đọc.
  2. Bấm một phản hồi → mở đúng bài trả ở phần kết quả; quay lại thì số chưa đọc đã giảm.
  3. Đọc ở mục Thông báo → khu phản hồi và số trên tab Trò chuyện cập nhật theo, và ngược lại.
- Mô tả kỹ thuật và giới hạn: `docs/CLASS-SYSTEM-CHAT-V3.md` (mục cuối).
