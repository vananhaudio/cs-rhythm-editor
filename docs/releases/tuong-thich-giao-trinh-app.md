# Tương thích giáo trình ↔ app (chuẩn nền tảng, mọi khóa)

## Vì sao
App iOS/Android đóng gói sẵn web bên trong (không `server.url`). Giáo trình lưu trong DB nên đổi ngay trên web, còn app đã cài chỉ hiển thị được những loại khối nó biết lúc build.
15/12/2026: Đệm hát 2 Buổi 1–2 dùng khối mới (ảnh trống, nút nghe, thanh chấm, YouTube trong bài, câu kiểm tra `exam`); app 1.8.1 trở về trước bỏ lặng các khối này.

## Chuẩn "mức hiển thị" (`src/lesson/rendererLevel.ts`)
- `RENDERER_LEVEL` = mức của trình hiển thị trong bản build. Mức 1 = app ≤ 1.8.1 (không có chuẩn này). Mức 2 = thêm các khối kể trên.
- Mỗi loại khối khai mức tối thiểu; khối lạ với bản build hiện dòng "Cập nhật ứng dụng để xem phần này" (không bỏ lặng).
- **Giới hạn thật:** dòng báo chỉ có trong bản app build từ chuẩn này trở đi. App ≤ 1.8.1 đã cài không sửa được bằng mã; chỉ nhắc cập nhật (App Update Manager).

## Quy trình
1. Thêm thành phần trình bày mới → đăng ký mức = `RENDERER_LEVEL + 1`, tăng `RENDERER_LEVEL`. `npm run test:lesson-compat` bắt khối chưa đăng ký.
2. Trước khi xuất bản giáo trình dùng thành phần đó: chạy quét (chỉ đọc) với mức app đang ở kho:
   ```
   python3 ~/Projects/cs-prod-db-infra/scripts/prod-db.py query <tệp.sql> | npx tsx --tsconfig tsconfig.app.json scripts/lesson-compat.ts --app-level <mức app ở kho>
   ```
   `<tệp.sql>`: `select coalesce(json_agg(json_build_object('id',c.session_id,'title',n.title,'blocks',c.blocks)),'[]')::text from public.class_lesson_content c join public.class_sessions n on n.id=c.session_id where c.status='published';`
   Thoát mã 1 nếu có buổi vượt mức → báo Owner: xuất bản sau khi app mới có ở kho, hoặc chấp nhận người dùng app cũ thấy dòng nhắc/thiếu phần.
3. Bảng mức app theo phiên bản: 1.8.1 (iOS 40/Android 21) và cũ hơn = 1; bản build từ `release/app-compat` trở đi = 2.

## Kết quả quét production 15/12/2026 (app mức 1)
52 buổi đã xuất bản; chỉ 2 buổi vượt mức: Đệm hát 2 Buổi 1 và Buổi 2. Các khóa khác không phụ thuộc bản app mới.
