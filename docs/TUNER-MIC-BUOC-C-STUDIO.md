# Bước C (v2) — Phối hợp quyền micro MicOwner ↔ TeamLab Studio (06/12/2026)

Nhánh `feat/mic-owner-b` (mã) và `integrate/mic-owner-bc` (= main 6b925ab9 [1.8.1 build 39] + B + C, dùng cho TestFlight build 41). **Chưa merge, chưa phát hành App Store.** Mặc định TẮT; bản nghiệm thu bật bằng biến build `VITE_MIC_OWNER=1`; công tắc khẩn của người thử: `localStorage['tva.micOwner']='0'`.

## Thay đổi so với bản đầu (theo yêu cầu của Owner)
Bản đầu dùng tin nhắn `mic-request/release`: Studio vẫn tự `getUserMedia` mà MicOwner không chặn được, tức chỉ **ghi nhận** sau khi đã tranh chấp, và iframe tải lại có thể reset nhầm quyền. **Đã bỏ.** Thiết kế mới (không sửa TeamLab, `ios-embed/teamlab.ref` không đổi; nhánh TeamLab `feat/class-embed-mic` bị thay thế, không dùng):

1. Màn Studio mở → `claimExternal('studio')` **trước khi iframe được nạp** (`StudioPage` không render iframe cho tới khi giữ được quyền; quá 1,5 s vẫn mở để không chặn học sinh). Chủ đang giữ micro (tuner…) bị thu hồi và **đóng xong** trước.
2. Suốt thời gian Studio mở, chức năng khác xin micro qua MicOwner nhận `busy`: **phiên thu không bao giờ bị thu hồi hay gián đoạn**.
3. Màn Studio đóng (thoát, chuyển màn, huỷ khung) → nhả. Quyền gắn với **màn**, không gắn với tài liệu trong iframe, nên **tải lại iframe / "Thử lại" không reset quyền**.
4. `claimExternal` nay chạy **ưu tiên, đồng bộ**: chặn yêu cầu mới (`busy`) và huỷ ngay yêu cầu đang mở dở (vd. hộp thoại quyền tuner chưa trả lời). Lỗi này do test mới phát hiện (trước đó Studio phải chờ sau yêu cầu dở và yêu cầu dở có thể mở micro sau khi Studio đã giữ).
5. Không còn tin nhắn → hết lớp lỗi "trùng / muộn / không đến / sai nguồn": không có giao thức để sai. Studio không cần gửi gì, nên không thể làm kẹt quyền; không dùng bộ đếm giờ.

Giới hạn thiết kế (nói rõ): quyền giữ cả lúc Studio chỉ đang xem (không thu); chỉ chủ đi qua MicOwner được điều phối. Các detector cũ (Bước D) và công cụ chạy trong iframe riêng vẫn tự mở micro; hiện chúng không đồng thời với màn Studio.

## Bằng chứng
| Kiểm tra | Kết quả |
|---|---|
| `tests/mic/studioMic.test.ts` (giữ/nhả, busy, đóng khi chờ, tuner chờ hộp thoại, lỗi MicOwner, 300 thao tác ngẫu nhiên) | 8/8; đột biến: 4/4 bị bắt |
| `micOwner` 24, tuner cờ tắt 10, tuner cờ bật 10, class-mobile 55 (gồm bottomInset/diagLog/inAppLinks của 1.8.1) | đạt hết; `tsc -b` sạch; lint mã mới sạch |
| **Studio THẬT** (`tests/mic/e2e-studio`): TeamLab đúng commit đóng gói `0f70eb5`, `?classapp=1`, iframe cùng origin, engine thu âm thật (`useAudioEngine` + MediaRecorder), micro giả của Chrome, Supabase giả (0 ghi) | ALL PASS: tuner đóng xong **trước** khi iframe tồn tại; Studio đang thu → tuner xin 5 lần đều `busy`, host không mở micro, bản thu PASS/OK (webm); tải lại iframe → vẫn `busy`, thu lại PASS/OK; đóng Studio → tuner mở lại; đóng Studio giữa lúc thu → không kẹt; từ chối quyền → REC-PREPARE như cũ; cờ tắt → iframe nạp ngay, MicOwner không can thiệp |

Quan sát phụ (không sửa): sau khi điều hướng trong Studio, địa chỉ iframe mất `?classapp=1`; nếu tải lại đúng địa chỉ đó Studio chuyển về đăng nhập Class. Người dùng không có thao tác tải lại iframe; "Thử lại" dùng lại địa chỉ gốc của `StudioPage`.

## Chưa kiểm (nói rõ)
iOS thật (WKWebView, `AVAudioSession`, ra nền, cuộc gọi, Bluetooth), thu nhiều track của phòng thu thật và dữ liệu Band thật; Android thật — **chưa nghiệm thu**. Micro trong E2E là micro giả của Chrome nên không đánh giá chất lượng âm.

## Rollback
Tức thì: người thử đặt `localStorage tva.micOwner=0` (hoặc bản sau build không có `VITE_MIC_OWNER`). Mã: revert các commit B/C; không migration, không đổi native, không đổi TeamLab. Phát hành: chưa phát hành.

## Kịch bản nghiệm thu iPhone (TestFlight 1.8.1 build 41; chỉ những gì cần máy thật, ~6 phút)
Tự động đã bao: thứ tự nhả/giữ, busy khi đang thu, tải lại iframe, đóng giữa lúc thu, từ chối quyền (Studio thật + micro giả). Anh chỉ cần xác nhận phần mà máy ảo/giả lập không có:
1. **Tuner**: mở tuner, gảy 1 dây. Đạt: kim lên ≤ 1 s, kim mượt như bản 1.8.1; bấm "Nghe mẫu dây" âm không nhỏ hơn.
2. **Tuner → Studio → thu**: từ tuner vào Studio (Band thử), thu 10 s, nghe lại bằng tai. Đạt: thu được, nghe rõ, mức như 1.8.1, không có hộp thoại hay bước thừa.
3. **Studio → Tuner**: thoát Studio vào tuner ngay. Đạt: tuner nghe lại ngay, không bị hỏi quyền lại, kim hoạt động.
4. **Ra nền khi đang thu Studio** 10 s rồi quay lại. Đạt: bản thu không đứt/mất (nếu iOS tự dừng thu ở nền, ghi lại chính xác điều gì xảy ra, không đoán).
5. **Cuộc gọi đến** lúc ở tuner, cúp máy, quay lại. Đạt: tuner nghe lại (tự khôi phục hoặc vào lại 1 lần).
Không đạt mục nào → báo số mục + hiện tượng; tắt MicOwner không cần cài lại: đặt `tva.micOwner=0` không có sẵn UI nên cách khôi phục là cài lại 1.8.1 build 39/40.
