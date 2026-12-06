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
1. `deeplink-rules.json`: thêm `{ id, since, pathPrefix, paramPattern, paramMaxLength }` (`since` = phiên bản app ĐẦU TIÊN mở được đích này; gợi ý web dựa vào nó). `paramPattern` chỉ dùng cú pháp regex JS và Java hiểu giống nhau.
2. `resolveDeepLink.ts`: thêm kiểu đích + dòng `DEEP_LINK_TARGETS`; thêm màn của nó. Đích cần đăng nhập KHÔNG mở ở `DeepLinkHost`: nhớ vào "đích chờ" (`pendingDestination.ts`: bền, hết hạn 30 phút, dùng một lần, chỉ lưu đích đã kiểm dạng) rồi khung đã đăng nhập (`MobileShell`, ví dụ `useStudioRoomLink`) tiêu thụ — mẫu: `studioRoom` (1.8.1).
   Route app mở được qua `tvaguitar://`/nút trên web nhưng CHƯA khai ở AASA/manifest: đặt `"associated": false` trong luật (test đối chiếu bỏ qua route này); bật AASA (L5) chỉ sau khi bản app đã công khai và thử trên máy thật.
3. Thêm ca vào `url-cases.json`.
4. `AndroidManifest.xml`: thêm `<data>` vào bộ lọc của `LinkGateActivity`. **Không cần sửa Java.**
5. AASA: **chỉ mở rộng khi bản app xử lý được đã tới người dùng** (AASA áp ngay cho mọi bản iOS có Associated Domains).
   Bản cũ từ 1.8.0 sẽ hiện màn "chưa hỗ trợ → Mở trên web". Đổi AASA phải theo `tests/deeplink/os/README.md`.

Luật hiện chỉ hỗ trợ một tham số sau tiền tố đường dẫn. Đường dẫn nhiều tham số hoặc dạng `#` cần mở rộng thuật toán (cả hai bản).

## Gợi ý mở / tải app trên web (L7) — dùng chung, MẶC ĐỊNH TẮT
`netlify/app-prompt/` chạy trong lõi edge function chung (`og.ts`, TeamLab dùng chung). Trang nào app mở được (cùng file luật,
cùng `classifyLink`) và là tài nguyên công khai đã xác định được thì có gợi ý; thêm tính năng mới không phải sửa phần này.
Edge function chỉ phủ các đường dẫn trong `config.path` / `excludedPath` — đích mới nằm ngoài đó thì thêm vào đấy.

| Nơi mở | Người dùng thấy |
|---|---|
| Safari iPhone/iPad | Smart App Banner của Apple (`apple-itunes-app`) |
| Zalo, Chrome, Facebook… trên iOS | Thanh dưới: Mở ứng dụng (`tvaguitar://`) · Tải ứng dụng (App Store) · đóng (ẩn 7 ngày) |
| Android | Thanh dưới: Mở ứng dụng (`intent://`, chưa có app → Google Play) · Tải ứng dụng · đóng |
| Máy tính, trong app, iframe, `?embed`, `?classapp` | Không gì cả |

Không tự chuyển trang, không hẹn giờ. HTML giống nhau cho người và crawler.

**Bật (chỉ khi bản đó đã CÔNG KHAI trên đúng kho):** biến môi trường Netlify của site class, rồi deploy lại:
`APP_PROMPT_IOS_RELEASED=1.8.0` · `APP_PROMPT_ANDROID_RELEASED=1.8.0` — độc lập nhau. **Tắt:** xoá biến, deploy lại.
Giá trị nhỏ hơn `since` hoặc không đúng dạng `x.y.z` = tắt. Biến khai trong `netlify.toml` KHÔNG tới được edge function — đặt trên giao diện Netlify.

**Thử trên preview** (`…--<site>.netlify.app` hoặc localhost): thêm `?app_prompt=ios,android` (hoặc `ios`, `android`, `off`).
Trên `class.vananhaudio.com` tham số này không có tác dụng.

**Kiểm:** `npm run test:og` (cổng build Netlify) · trình duyệt: `tests/deeplink/web/app-prompt.e2e.mjs`.
Chưa kiểm được trên máy: Smart App Banner thật, trình duyệt trong Zalo có cho mở `tvaguitar://` / `intent://` không.
