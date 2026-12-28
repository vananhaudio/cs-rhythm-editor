# Thư viện theo tác phẩm — hướng dẫn quản trị

Vào `/thuvien`. Màn hình chính là danh sách **Tác phẩm**. Một tác phẩm chứa bản nhạc MusicXML, hợp âm, Nhịp Phách
(Bản phối: chưa có). Menu **⋯** trên cùng: hai danh sách cũ, nạp kiểu cũ, Nâng cao.

## Tìm và mở
Gõ tên bài hoặc tác giả (không cần dấu). Bộ lọc: Tất cả · Bản nhạc · Hợp âm · Nhịp Phách · Bản phối.
Bấm một tác phẩm → bấm sản phẩm để mở. Nhịp Phách chỉ mở công cụ, chưa mở đúng bài.

## Quản trị (admin)
| Muốn | Làm |
|---|---|
| Tạo tác phẩm | Danh sách → **Tạo tác phẩm** |
| Sửa tên, tác giả, tên khác, đánh dấu thử nghiệm | Trang tác phẩm → **Sửa** |
| Chuyển / gỡ một sản phẩm | **⋯** ở dòng sản phẩm (gỡ không xóa; sản phẩm vào "Chưa xếp") |
| Tách một tác phẩm | **Tách tác phẩm…** → chọn sản phẩm, đặt tên mới |
| Gộp hai tác phẩm làm một | **Hợp nhất vào tác phẩm khác…** → xem trước → Hợp nhất |
| Xem lại, hoàn tác | **Lịch sử thay đổi** → Hoàn tác (bấm hai lần) |
| Xếp sản phẩm mới nạp | Danh sách → **Chưa xếp vào tác phẩm** |
| Rà trùng | Danh sách → **Gợi ý trùng** |
| Dọn tác phẩm rỗng | Trang tác phẩm → **Lưu trữ tác phẩm trống** |

## Nạp sản phẩm
- **Sản phẩm mới** (một bản riêng): trang tác phẩm → *Bản nhạc MusicXML mới…* hoặc *Bài hợp âm mới…*.
- **Phiên bản mới** của bản nhạc đã có: **⋯** ở bản đó → *Phiên bản…* → chọn tệp. Bản cũ được giữ, chọn lại bằng *Dùng bản này*.
- Sửa hợp âm: **⋯** → *Mở trong trình soạn hợp âm*.

Phiên bản mới thay bản đang xem ở thư viện. Dự án TeamLab và bài Nhịp Phách đã tạo trước đó giữ bản chép riêng, không đổi.

## Cần biết
- Đợt liên kết ban đầu (24/12/2026) không hoàn tác được từ giao diện; sửa bằng Chuyển / Gỡ / Tách.
- Hoàn tác báo "đã có thay đổi mới hơn" → hoàn tác thao tác mới trước.
- Tác phẩm chỉ còn sản phẩm đã gỡ thì không hiện trong danh sách.
- Đừng đặt tên bài làm căn cứ gộp: hai bài trùng tên có thể khác nhau.

## Bật / tắt giao diện mới
`edu_tools.music_library.config.works_ui`. Tắt (xóa khóa này) → giao diện cũ trở lại khi tải lại trang; dữ liệu không đổi.
