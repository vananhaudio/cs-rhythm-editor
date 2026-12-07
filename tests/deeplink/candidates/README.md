# Ứng viên AASA cho phòng Studio (L5) — CHƯA BẬT
`aasa-studio-room.json` = AASA hiện hành + MỘT luật cho `/teamlab/band/<slug>/room/studio/<uuid>`. Nằm ngoài `public/` nên KHÔNG được phục vụ.
Bật (chỉ sau khi 1.8.1 công khai + Owner duyệt): chép đè `public/.well-known/apple-app-site-association`, đổi chốt trong `association.test.ts`,
chạy `tests/deeplink/os/ios-universal-links.sh` trên preview (ghi `os-verified.json`), rồi mới xin duyệt gộp. Bản cũ từ 1.8.0 gặp link phòng sẽ hiện màn "chưa hỗ trợ → Mở trên web".
Android App Links cần `pathAdvancedPattern` (manifest hiện chỉ pathPrefix) — chưa làm.
