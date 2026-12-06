# Build 42 — bản TÍCH HỢP (build 40 + MicOwner B+C) và cổng kế thừa (06/12/2026)

## 1. Sự cố build 41
Build 41 (`474502b4`) cắt từ main `6b925ab9` (build 39), trước khi PR #101 (build 40, `b32d9b18`) vào main. Hai build là hai nhánh song song; số 41 > 40 chỉ để tránh trùng số, không có nghĩa 41 chứa 40.
Hậu quả: 41 mất bản sửa bàn phím/ô "Tìm bạn bè" (`useVisualViewportBox`, sheet chia sẻ/báo cáo/hỏi bài), link phòng Studio (`studioRoom`, đích chờ), 4 commit perf class (inflight, polling, cache giáo trình, RPC outline) — 50 tệp.
Nguyên nhân quy trình: không có cổng nào buộc bản tích hợp chứa main mới nhất và các bản đã nghiệm thu. Build 41 được ghi lại là **bản nghiên cứu** (chỉ thử B+C), thay bằng 42.

## 2. Build 42
Nhánh `integrate/mic-owner-bc` = merge `origin/main` (`b32d9b18`) vào 41 (merge, không rebase, không force-push). Xung đột duy nhất: `project.pbxproj` (số build → 42). `StudioPage.tsx` tự gộp: `teamId` (build 40) + giữ quyền micro (B+C) không đè nhau.
Đối chiếu: so với `origin/main`, ngoài `src/mic/`, `tests/mic/`, `docs/TUNER-*` chỉ khác đúng 3 tệp: `project.pbxproj`, `src/GuitarTuner.tsx` (B), `src/class-mobile/StudioPage.tsx` (C). Mọi tệp khác của build 40 trùng byte với main.

## 3. Cổng kế thừa (`~/.tva-release/inherit-guard.sh`)
Kiểm ở trước archive và ngay trước upload (với `origin/main` mới lúc upload).
| Loại | Điều kiện |
|---|---|
| Tích hợp (mặc định) | `origin/main` là tổ tiên; mọi bản tích hợp đã upload cùng phiên bản là tổ tiên; số build > mọi số đã ghi; không trùng số đang giữ chỗ bởi commit khác |
| Nghiên cứu riêng (`TVA_BUILD_KIND=research`) | Bắt buộc `TVA_RESEARCH_NOTE` ghi `base:`, `scope:`, `not_inherited:`; sản phẩm bị đánh dấu NGHIÊN CỨU, không đưa Owner như bản nâng cấp |
Hồ sơ mỗi bản: `~/.tva-release/builds.jsonl` + `PROVENANCE.json` (commit, cha, nền main, số tệp khác main, số commit main còn thiếu, loại, ghi chú). `upload-ios.sh` từ chối sản phẩm không có `COMMIT`/`KIND`.
Giới hạn: hồ sơ do công cụ ghi; Android chưa có bước ghi sau upload (chỉ kiểm lúc archive); số build trên App Store Connect/Play Console vẫn nên đối chiếu khi đăng nhập được.
