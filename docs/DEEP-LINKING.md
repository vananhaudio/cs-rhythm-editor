# Deep Linking — cổng dùng chung của TVA Guitar

Một hệ thống duy nhất cho mọi tính năng. TeamLab (bài hát đã xuất bản) chỉ là đích đầu tiên.
**Không xây cổng, hộp nhận link hay bộ phân tích URL thứ hai.**

## Đường đi của một link
```
Android https → deeplink/LinkGateActivity ─ open ───────────────→ MainActivity ─┐
                                          ├ embed/invalid/unsupported → trình duyệt (đích danh gói)
                                          └ reject → mở app như bấm biểu tượng  │
iOS https (AASA) · tvaguitar:// (cả hai) ───────────────────────────────────────┴→ deepLinkInbox → resolveDeepLink
                                                                                   ├ đích → màn của tính năng
                                                                                   ├ fallback → LinkFallback (Mở trên web)
                                                                                   └ null (embed, reject) → giữ nguyên màn
```
## Một nguồn luật, một bộ ca kiểm
| | File |
|---|---|
| LUẬT (host, scheme, danh sách đích, mẫu tham số) | `src/deeplink/rules/deeplink-rules.json` — TS import, Android đóng vào assets |
| Thuật toán (2 bản, buộc phải khớp) | `src/deeplink/classifyLink.ts` · `android/…/deeplink/LinkClassifier.java` |
| Bộ ca dùng chung | `tests/deeplink/shared/url-cases.json` — chạy ở cả `npm run test:deeplink` và `./gradlew :app:testDebugUnitTest` |

Loại kết quả: `reject` · `embed` · `open` · `invalid` · `unsupported`. `webUrl` luôn được dựng lại trên `https://class.vananhaudio.com`.

**Sửa thuật toán:** sửa cả hai bản, thêm ca, chạy cả hai bộ test. Netlify chỉ chạy phần JS — **phải tự chạy gradle test**.
Bộ ca viết tay từng KHÔNG bắt được một chỗ lệch (`U+2028`: regex JS và Java hiểu khác nhau); tìm ra bằng so sánh chéo URL ngẫu nhiên.
Đổi regex → so sánh chéo lại, đừng chỉ tin bộ ca.

## Thêm một tính năng mới
1. `deeplink-rules.json`: thêm `{ id, pathPrefix, paramPattern, paramMaxLength }`. `paramPattern` chỉ dùng cú pháp regex JS và Java hiểu giống nhau.
2. `resolveDeepLink.ts`: thêm kiểu đích + dòng `DEEP_LINK_TARGETS`; thêm màn của nó. Đích cần đăng nhập PHẢI đi qua cổng đăng nhập (1.9.0, chưa có).
3. Thêm ca vào `url-cases.json`.
4. `AndroidManifest.xml`: thêm `<data>` vào bộ lọc của `LinkGateActivity`. **Không cần sửa Java.**
5. AASA: **chỉ mở rộng khi bản app xử lý được đã tới người dùng** (AASA áp ngay cho mọi bản iOS có Associated Domains).
   Bản cũ từ 1.8.0 sẽ hiện màn "chưa hỗ trợ → Mở trên web". Đổi AASA phải theo `tests/deeplink/os/README.md`.

Luật hiện chỉ hỗ trợ một tham số sau tiền tố đường dẫn. Đường dẫn nhiều tham số hoặc dạng `#` cần mở rộng thuật toán (cả hai bản).
