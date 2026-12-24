# Thư viện theo tác phẩm V1 (tầng dữ liệu)

Phủ lên `musicxml_library` và `chord_sheets`; không gộp kho. Chưa có giao diện. **Chưa chạy trên production.**

## Tệp
`db/music_library_v1_{preflight,setup,postflight,rollback}.sql` · test: `bash scripts/test-music-library-db.sh` (cluster tạm).

## Dữ liệu
`music_works` ← `music_work_items` (mỗi sản phẩm đúng một tác phẩm: musicxml | chord_sheet | nhipphach) ·
`music_xml_versions` (bất biến) + `music_xml_current` · `music_product_access` (chỉ khi giới hạn) ·
`music_events` (nhật ký chỉ thêm, trigger) · `music_match_decisions`. Mọi bảng: RLS bật, 0 policy — chỉ qua RPC.

## Tương thích MusicXML
`musicxml_library.id` là định danh sản phẩm; dòng kho LUÔN chứa nội dung phiên bản hiện hành (link `?bai=`, app đã
phát hành không đổi). Trigger: thêm dòng mới → phiên bản 1. Thay XML tại chỗ kiểu cũ (TeamLab `replaceMasterXml`):
người có quyền phát hành → thành phiên bản mới (`provenance.source = legacy_replace`, không dò xung đột bản nền);
người khác, service_role, băm/cỡ sai → `MUSIC_XML_LOCKED`. Phiên bản đã phát hành không bao giờ bị sửa.
Tài liệu cần đúng một phiên bản thì giữ `version_id`. Không DELETE được dòng kho (đã có phiên bản).

## Quyền
Xem: theo luật kho gốc. Giới hạn `band`/`private` chỉ hỗ trợ MusicXML (policy RESTRICTIVE + RPC); `private` = người
tạo + admin; `band` = thêm thành viên Band. Hợp âm chưa hỗ trợ (`MUSIC_VISIBILITY_UNSUPPORTED`).
Quản trị/phát hành: admin; giáo viên theo `tool_capabilities('music_library', manage|publish)`.

## RPC
Tác phẩm: `music_work_create/update/search/get`, `music_history`.
Liên kết: `music_link/move/unlink/set_hidden/merge/undo`.
Đối chiếu: `music_suggestions`, `music_decide`, `music_unlinked` (không bao giờ tự gắn).
Phiên bản: `music_xml_version_list/get`, `music_xml_publish(id, base_version_id, xml, note, provenance, idempotency_key)`,
`music_xml_set_current(id, version_id, expected_current)`, `music_xml_adopt`, `music_xml_create`, `music_set_visibility`,
`my_music_caps`. Mọi thao tác ghi trả `batch` để hoàn tác (liên kết/metadata/quyết định; phiên bản dùng set_current).

## Chạy production (chỉ khi Owner duyệt)
Sao lưu 4 bảng kho → `preflight` → `prod-db.py migrate db/music_library_v1_setup.sql` → `postflight` → so số liệu.
Migration khóa `musicxml_library` trong chốc lát và tạo policy (khóa thêm auth/storage tới hết transaction): chạy lúc
vắng. Rollback chặn khi đã có dữ liệu người tạo hoặc còn sản phẩm giới hạn.
