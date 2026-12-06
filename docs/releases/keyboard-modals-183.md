# Bàn phím cho mọi hộp thoại có ô nhập (sau build 40 ĐẠT)
Build 40 nghiệm thu ĐẠT phần "Tìm bạn bè": cơ chế `useVisualViewportBox` (src/lib) ổn định. Nhánh này áp CÙNG cơ chế cho các hộp còn lại, không làm cơ chế riêng.

## Đã áp (ngoài 5 sheet của build 40)
- Hộp dùng chung `.cs-composer-modal` (Trả bài `AssignmentComposer`, `KhoResourcePicker`) và `.cs-media-dialog` (Sửa hồ sơ `ProfileEditDialog`): CSS theo `--vv-top/--vv-h` (desktop căn theo vùng nhìn thấy; mobile: Trả bài toàn vùng nhìn thấy, Sửa hồ sơ là sheet neo ĐÁY vùng nhìn thấy).
- `story/ReportButton`, hộp đăng nhập `ClassLandingPage`, `SupportFlow`, sheet "Cài đặt hồ sơ" của `MobileStudentPortal`, sheet lưu bài `TapTempoTool`, hai hộp Nhịp & Phách (`panelStyles.phu/hop` dùng chung cho `ScoreLibraryPanel`, `MasterLibraryPanel`).

## Cổng chặn chung
`tests/class-mobile/keyboardGuard.test.ts`: file nào có ô nhập + lớp phủ cố định mà không dùng `useVisualViewportBox` thì test ĐỎ, trừ danh sách `KHONG_AP_DUNG` (mỗi mục có lý do):
- Công cụ soạn thảo Thầy/admin trên máy tính; trang kỹ thuật nội bộ.
- 4 màn TOÀN MÀN HÌNH của học viên (`FlowPlayer`, `TapMode`, `TapWithSong`, `SubscriptionPage`): đổi sang vùng nhìn thấy sẽ đổi bố cục (vd. FlowPlayer 100dvh không cuộn) ⇒ cần quyết định riêng + thử máy thật. CHƯA sửa.

## Kiểm
- `run-modal-vv-css.mjs` (WebKit, chuỗi E2E chung): hộp Trả bài + Sửa hồ sơ nằm gọn trong vùng nhìn thấy khi vùng chỉ còn 330px/520px, kể cả khi iOS cuộn (offsetTop>0); chưa có biến → như cũ. Giả lập vùng nhìn thấy, KHÔNG phải bàn phím thật.
- Chưa thử trên iPhone thật; chưa đo MobileStudentPortal/TapTempo/Nhịp & Phách/ReportButton/Landing/SupportFlow bằng hình học (chỉ có cổng hook).
- E2E DB tạm thêm cột `class_lesson_content.content_version` (giống production sau V3b) cho `e2e-share-note.sh`, `e2e-universal-share.sh`.
