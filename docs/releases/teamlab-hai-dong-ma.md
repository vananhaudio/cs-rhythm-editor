# TeamLab: hai dòng mã đang phân kỳ (ghi nhận 01/12/2026, CHƯA xử lý)

Repo `teamlab-bolt-production`. Bản web (`main`, deploy) và bản nhúng trong app (`ios-embed/teamlab.ref`) KHÔNG cùng dòng.
Gốc chung `0f884ea9`.

| Dòng | Commit riêng |
|---|---|
| Web `main` | `4bb3bdf` thanh Take trong Phòng thu mobile · (chờ gộp) `bedc3f9` L1, nhánh `feat/deeplink-l1-web` |
| Nhúng | `4caaff7` chế độ nhúng Class Mobile · `9280d77` bỏ đệm safe-area · `5c804fd` L1, nhánh `feat/deeplink-l1-embed` |

Chưa gộp, liên quan: `feat/audio-improvement` (âm thanh, chờ nghiệm thu), `fix/stereo-waveform`, `fix/mic-permission-raw`,
`fix/playback-resume-timeout-embed` (dòng nhúng, tạm dừng).

- **Không xoá `feat/deeplink-l1-embed`:** `teamlab.ref` trỏ vào commit của nhánh này; mất nhánh thì không đóng gói được app.
- Hệ quả: mọi sửa TeamLab muốn có ở cả web lẫn app phải làm hai lần; cải tiến âm thanh gộp vào `main` KHÔNG tự vào app.

## Hướng thống nhất (đề xuất, chờ duyệt, làm thành việc riêng)
Đưa chế độ nhúng vào `main` (ngoài chế độ nhúng hành vi giữ nguyên theo thiết kế của `4caaff7`), để `teamlab.ref` trỏ commit trên `main`.
Làm SAU khi chốt nhánh âm thanh. Cần hồi quy cả web và Studio trong app trên máy thật (thu âm, phát lại).
