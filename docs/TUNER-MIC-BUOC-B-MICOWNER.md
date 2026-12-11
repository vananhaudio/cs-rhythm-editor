# Bước B — MicOwner: điều phối micro thống nhất (05/12/2026)

Nhánh `feat/mic-owner-b` (từ `origin/main` = `bf9d2b96`). **Chưa merge, chưa phát hành.** Mặc định **TẮT**: khi cờ tắt, mọi màn hình chạy đúng mã 1.8.0.

Context: học sinh chỉnh đàn xong rồi sang bài học / Studio mà micro vẫn hoạt động, không tranh chấp, không thao tác thừa. K4+N và kim 320 ms không thuộc bước này và không bị đụng.

## 1. Thiết kế

`src/mic/` — không phụ thuộc React; backend, hiển thị và đồng hồ đều tiêm được để kiểm thử.

| Thành phần | Vai trò |
|---|---|
| `MicOwner` | Một chủ micro tại một thời điểm; mọi mở/đóng đi qua **một hàng đợi tuần tự**. |
| `MicProfile` | Cấu hình âm thanh **riêng cho từng chức năng** (backend, ràng buộc mic, tần số, hành vi khi ra nền). Không ép dùng chung. |
| `MicBackend` | `web` (getUserMedia + AudioContext) làm sẵn; `native` là chỗ cắm cho Bước E (plugin `TvaTuner`). `backend: 'auto'` = Native trước, Web dự phòng, ghi lý do. |
| `MicLease` | Quyền giữ micro của một chủ; `release()` idempotent. |
| `profiles.ts` | `TUNER_WEB`, `DETECTOR_RAW`, `VOICE_CHAT`: khớp **đúng** giá trị mã 1.8.0 đang xin. |
| `flag.ts` | `localStorage['tva.micOwner']='1'` bật. |

Hành vi:
- **Chuyển chức năng:** chủ mới `acquire()` → chủ cũ bị thu hồi (`onRevoked('preempted')`), đóng xong rồi mới mở micro mới. Không bao giờ có hai micro cùng sống.
- **Yêu cầu mới nhất thắng:** yêu cầu cũ còn đang mở dở bị thay thế; tài nguyên mở dở được dọn **đồng bộ** ngay (cơ chế `track()`), và **hàng đợi được nhả ngay**, nên hộp thoại quyền chưa trả lời không chặn chức năng khác.
- **Huỷ bởi chủ:** `AcquireOptions.signal` (AbortSignal) — đóng màn hình khi đang xin mic / đang resume thì dọn tức thì.
- **Hàng đợi rảnh thì chạy ngay (đồng bộ):** không thêm độ trễ so với mã cũ.
- **Ra nền:** profile `onHidden: 'keep'` giữ micro (đúng như tuner 1.8.0) và gọi `resume()` khi quay lại; `'release'` nhả, báo `onRevoked('hidden')`, và nếu `restoreOnVisible` thì tự mở lại khi hiện lại. Nếu giữa chừng người khác đã lấy micro thì **không** khôi phục đè lên.
- **Gián đoạn (cuộc gọi, rút tai nghe):** track kết thúc hoặc `AudioContext` báo `interrupted` → thu hồi, báo `interrupted`; có `restoreOnVisible` thì mở lại đúng **một lần**.
- **Chủ ngoài (TeamLab Studio, dùng ở Bước C):** `claimExternal(name)` nhả chủ đang quản lý; trong lúc đó `acquire()` báo `busy`; trả thì mở lại được.
- **Lỗi:** `permission | unavailable | aborted | superseded | busy | failed`.
- **Nhật ký đo lường:** `diagnostics()` ghi request / acquired / revoked / lost / fallback / visibility.

Tuner (`src/GuitarTuner.tsx`) dùng MicOwner **chỉ khi cờ bật**; đường cũ giữ nguyên từng dòng. Diff: +38/−14, một tệp.

## 2. Bằng chứng

Kiểm thử tự động (`node --test`, backend giả, không cần micro thật):

| Bộ | Kết quả |
|---|---|
| `tests/mic/micOwner.test.ts` (MicOwner + backend Web) | **23/23** |
| `tests/tuner/tuner.test.tsx` — cờ **TẮT** (hành vi 1.8.0) | **10/10** |
| `tests/mic/tuner-flag-on.test.ts` — nguyên bộ test tuner cũ chạy với cờ **BẬT** | **10/10** |
| `tsc -b`, `vite build` | sạch / thành công |
| `eslint src/mic tests/mic` | sạch; `GuitarTuner.tsx` giữ nguyên 9 lỗi cũ (trước 9, sau 9) |

- **Đột biến (mutation):** 7 lỗi cố ý (không đóng chủ cũ; không thay yêu cầu cũ; chủ ngoài không nhả; bỏ qua profile `release`; bỏ qua AbortSignal; không nhả hàng đợi; không dọn tài nguyên mở dở) → **cả 7 đều bị test bắt**.
- **Ngẫu nhiên:** 200 thao tác acquire/release xen kẽ → không bao giờ quá **1** micro sống, kết thúc về rảnh.
- **Đo trên Chrome (bản web, luồng tổng hợp, MacBook):** cờ TẮT và cờ BẬT cho **chuỗi sự kiện giống hệt**: 2 × `getUserMedia` cùng mili-giây (StrictMode của dev server), 1 × `track.stop`, còn **1 track + 1 AudioContext 44,1 kHz**; thời gian từ xin mic đến tạo ctx 4 ms (tắt) và 2 ms (bật).
- **Phát hiện khi làm** (đã sửa, có test): (1) hộp thoại quyền treo chặn cả hàng đợi; (2) `AudioContext` do backend đọc `window.AudioContext` trong khi mã cũ dùng `AudioContext` toàn cục; (3) hàng đợi làm trễ `getUserMedia` một microtask → cho chạy ngay khi rảnh.

**Chưa kiểm được, ghi rõ:**
- iOS thật: `AVAudioSession`, route, âm lượng, ra nền thật, cuộc gọi, Bluetooth.
- **Android thật: chưa nghiệm thu.** Không dùng giả lập thay thế.
- Chuyển tuner ↔ Studio trong iframe (thuộc Bước C).
- Backend Native (thuộc Bước E).

## 3. Rollback

| Mức | Cách | Ảnh hưởng |
|---|---|---|
| Tức thì | Cờ tắt (mặc định) | Mọi màn hình chạy mã 1.8.0 |
| Mã | Revert commit Bước B (module mới + một tệp tuner) | Không có migration, không đổi dữ liệu, không đổi native |
| Phát hành | Bước B chưa phát hành; không có gì để thu hồi | — |

## 4. Kịch bản nghiệm thu iPhone (ngắn, chỉ khi có bản thử bật cờ)

Bước B **không đổi hành vi production** (cờ tắt) nên **không cần nghiệm thu máy thật để merge**. Nghiệm thu này dành cho bản TestFlight nội bộ có cờ bật, chỉ làm khi Owner duyệt tạo bản đó (có thể gộp với Bước C):

1. Mở tuner, gảy một dây: kim phản hồi như thường. **Đạt:** kim lên ≤ 1 s sau tiếng gảy, âm lượng loa không thay đổi.
2. Bấm "Nghe mẫu dây": âm mẫu to như cũ. **Đạt:** không nhỏ hơn bản 1.8.0.
3. Ra nền 10 s rồi quay lại. **Đạt:** tuner tiếp tục, không bấm gì thêm.
4. Gọi điện đến khi đang mở tuner, kết thúc cuộc gọi, quay lại. **Đạt:** tuner nghe lại được (hoặc tự khôi phục), không cần thoát vào lại.
5. Từ tuner sang một bài nhận diện dây rồi quay lại tuner. **Đạt:** cả hai nghe được, không phải cấp lại quyền.

Android: cùng 5 mục, ghi **"chưa nghiệm thu"** cho đến khi có máy thật.

## 5. Còn lại để tiếp tục

- Bước C (cầu `mic-request`/`mic-release` với Studio) chỉ bắt đầu sau khi báo cáo này được duyệt.
- Chuyển dần các chủ khác (`useStringDetector`, `useChordDetector`, …) sang MicOwner thuộc Bước D, từng tệp một commit.
- Tệp tuner sẽ xung đột với nhánh `feat/tuner-k4plus` (cũng sửa `GuitarTuner.tsx`) khi vào Bước E; xử lý ở bước đó.
