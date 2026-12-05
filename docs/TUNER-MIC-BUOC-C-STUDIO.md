# Bước C — Phối hợp quyền micro MicOwner ↔ TeamLab Studio (05/12/2026)

Nhánh TVA `feat/mic-owner-b` (commit Bước C, remote `wip`); nhánh TeamLab `feat/class-embed-mic` (5c93ded, từ `0f70eb5` = commit đang đóng gói trong `ios-embed/teamlab.ref`). **Chưa merge, chưa phát hành, `teamlab.ref` chưa đổi.** Mặc định TẮT (cùng cờ `tva.micOwner`).

## Nguyên tắc
Studio **tự** quản lý cấu hình và quy trình thu; MicOwner chỉ điều phối **quyền**. TeamLab chỉ **quan sát** (bọc `getUserMedia` và `MediaStreamTrack.stop`, trả đúng Promise/luồng gốc, không đổi ràng buộc, không chờ phản hồi); không sửa `useAudioEngine`, `AudioIOPanel`, thu âm, playback, monitoring, đồng bộ track.

## Giao thức (cùng origin, kiểm origin và source ở cả hai phía)
- Studio → app: `mic-request {id}`, `mic-release {id, reason: done|denied|error}`.
- App → Studio: `mic-grant {id}`, `mic-denied {id}`, `mic-revoked {id, reason: reload|closed}`.
- Có xác nhận hai chiều: không thấy `grant` → Studio thử lại 2 lần rồi thôi (Studio vẫn thu bình thường).
- Một "lượt" = từ `getUserMedia(audio)` đầu tiên đến khi hết yêu cầu chờ và hết track sống; nhả hoãn 400 ms để dò quyền → thu thật không nhấp nháy.

## Chống kẹt vĩnh viễn
Không dùng bộ đếm giờ (Studio có thể thu rất lâu; mất nhịp tim sẽ làm mất quyền giữa bản thu). Quyền chỉ mất khi: Studio báo nhả (kể cả bị từ chối quyền / lỗi); iframe `load` lại (tải lại); `exit`/`auth-required`; StudioPage unmount hoặc "Thử lại"; mỗi đường đều qua `reset()/dispose()`. Tin nhắn trùng id → xác nhận lại; release id cũ/muộn → bỏ, không nhả nhầm lượt mới; release đến trước khi kịp nhận → không giữ sót.

## Studio đang thu mà chức năng khác xin micro
`acquire()` trả `busy`; **không** thu hồi Studio. Tuner → Studio: request nhả tuner (grant). Studio → Tuner: sau release, tuner mở lại được.

## Bằng chứng
| Kiểm tra | Kết quả |
|---|---|
| TVA `tests/mic/studioMic.test.ts` (cầu, nguồn gửi, id, nhận/nhả, trùng, muộn, reset, 300 thao tác ngẫu nhiên) | 11/11; 6/6 đột biến bị bắt |
| TVA micOwner 23, tuner cờ tắt 10, tuner cờ bật 10, classMobile 38 | đạt hết; `tsc -b`, eslint sạch |
| TeamLab `tests/classEmbedMic.test.mjs` | 15/15; 9/9 đột biến hiệu lực bị bắt; typecheck sạch |
| Chrome thật: trang cha chạy StudioPage + MicOwner thật, iframe cùng origin chạy bộ quan sát thật, micro tổng hợp | Tuner→Studio: tuner được nhả, Studio nhận grant; Studio thu mà tuner xin → busy, luồng Studio còn nguyên; stop → tuner mở lại; tải lại iframe giữa lúc thu → nhả; từ chối quyền → nhả; đóng Studio giữa lúc thu → nhả |

## Rollback
Tức thì: cờ tắt (cha không trả lời; Studio thử lại 2 lần rồi im, thu như cũ). Mã: revert hai commit; `teamlab.ref` chưa đổi nên bản đã phát hành không chứa phần này. Không migration, không đổi native.

## Chưa kiểm (ghi rõ)
iOS thật (WKWebView + `AVAudioSession`, iframe thật với Studio thật, thu Studio nhiều track), Android thật (**chưa nghiệm thu**), Bluetooth/cuộc gọi. Chưa chạy Studio thật; harness dùng micro tổng hợp và Studio giả gọi `getUserMedia`. Trường hợp biên: nếu `ready`/yêu cầu của tài liệu mới đến trước sự kiện `load` của chính nó thì bị reset nhầm một lần, Studio tự xin lại khi bị thu hồi.

## Kịch bản nghiệm thu iPhone gộp B+C (TestFlight nội bộ, cờ bật; ~5 phút)
1. Mở tuner, gảy dây → kim lên ≤ 1 s, âm lượng không đổi. **Đạt** nếu vậy.
2. Từ tuner mở Studio, thu 10 s, nghe lại. **Đạt:** thu được, mức/chất lượng như bản 1.8.0, không bấm thêm gì.
3. Thoát Studio về tuner. **Đạt:** tuner nghe lại ngay, không cấp lại quyền.
4. Đang thu Studio, ra nền 10 s, quay lại, thu tiếp. **Đạt:** bản thu không đứt/mất.
5. Gọi đến lúc đang ở tuner, rồi cúp. **Đạt:** tuner nghe lại.
Android: cùng 5 mục, ghi "chưa nghiệm thu" đến khi có máy thật.
