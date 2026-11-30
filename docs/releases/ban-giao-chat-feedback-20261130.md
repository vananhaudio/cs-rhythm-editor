# Bàn giao: Phản hồi bài trả trong Trò chuyện (30/11/2026) — ĐÃ LÊN PRODUCTION

## Phát hành
- PR #97, commit gộp `bd5e9f7496b43edb1d34a40945dc23f06b937ed0` (main trước đó `42b1c180`). Owner nghiệm thu bằng tài khoản học sinh trên bản xem trước và duyệt production ngày 30/11.
- Netlify phục vụ bundle mới trên `class.vananhaudio.com` và `timming.vananhaudio.com`: `index-51e4i2Wb.js` → `index-B8pWaW0o.js`.
- Chỉ tầng hiển thị web: không đổi `android/`, `ios/`, `db/`, `supabase/`, `netlify/`, `package*.json`, cấu hình Capacitor/Netlify. Không chạy migration.

## Kiểm tra sau triển khai
1. Production thật, vai khách: `/me/chat` và `/classapp` (class), `/me/chat` (timming) — không lỗi JavaScript, không HTTP ≥ 400.
2. Điều hướng và đồng bộ chưa đọc: 20/20 bước của `run-chat-feedback.mjs` ĐẠT trên **mã đang chạy ở production**.
   - Cách chạy: máy chủ tạm trên máy lấy file tĩnh từ production, chỉ thay địa chỉ backend (nằm ở một file `index-*.js`), chuyển dữ liệu vào PostgreSQL/PostgREST tạm; trình duyệt bị chặn phân giải tên miền Supabase. Công cụ này là bản tạm, không đưa vào repo.
   - Gồm: bấm phản hồi → đúng bài trả `?focus=ket-qua`; đọc ở Trò chuyện → chuông và menu giảm; đọc hết ở chuông → Trò chuyện cập nhật; phản hồi mới và đọc ở thiết bị khác tự khớp; bộ lọc; quyền; web 320–1440; khung `/classapp`.
3. Giới hạn: phiên triển khai không đăng nhập tài khoản thật và không đọc/ghi dữ liệu production. Chưa thử trên app native hay iPhone thật.

## Giới hạn Owner đã chấp nhận
- Chỉ trong 100 thông báo gần nhất (mọi loại).
- Đã đọc theo con trỏ chung: đọc một mục thì mọi thông báo cũ hơn cũng thành đã đọc.

## App
- Gói 1.7.0 đã gửi kho không đổi. Việc tích hợp vào bản app tiếp theo: `docs/releases/ban-app-tiep-theo.md` (đã ở `main`).

## Hoàn tác
- Revert commit gộp: `git revert -m 1 bd5e9f74` rồi đưa vào `main` (Netlify tự deploy). Không có thay đổi database cần hoàn tác.
