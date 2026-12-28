# Thư viện theo tác phẩm V1 — kiến trúc

Phủ lên `musicxml_library`, `chord_sheets`, `nhipphach_scores`; không gộp kho. Database đã chạy production 24/12/2026.
Hướng dẫn dùng: `MUSIC-LIBRARY-HUONG-DAN-QUAN-TRI.md`.

## Giao diện (`src/thuvien/`)
`/thuvien?muc=tacpham[&tp=<work>]` → `WorksPage` (danh sách + trang tác phẩm), `WorkAdmin` (quản trị), `WorkUpload`
(nạp/phiên bản). Lớp gọi RPC: `works.ts` (đọc), `worksAdmin.ts` (ghi), `worksSource.ts` (nối Supabase).
Danh sách và trang hợp âm/MusicXML cũ giữ nguyên địa chỉ. **Công tắc:** `edu_tools` `id='music_library'`,
`config.works_ui = true`. KHÔNG bật `enabled` (cổng học viên sẽ hiện một công cụ không đường dẫn). Công tắc chỉ
đổi giao diện; quyền do RPC/RLS. Bản xem trước PR bật bằng `VITE_MUSIC_WORKS=1`.

## Điểm kết nối cho Music Composer và TeamLab (MBO sau — chưa triển khai)
| Việc | RPC sẵn có | Ghi chú |
|---|---|---|
| Chọn bài | `music_work_search` → `music_work_get` | định danh bền là `work_id` + `id` sản phẩm, không dùng tên |
| Tải bản nhạc | `music_xml_version_list` → `music_xml_version_get` | lưu kèm `version_id` để biết đang làm trên bản nào |
| Xuất bản phiên bản | `music_xml_publish(id, base_version_id, xml, note, provenance, idempotency_key)` | `provenance` ghi nguồn (vd dự án MC); khóa chống gửi trùng |
| Xuất bản sản phẩm mới | `music_xml_create(..., p_work_id)` | gắn tác phẩm cần quyền `manage` |

TeamLab: dự án giữ **bản chép** XML; phiên bản mới ở thư viện không đổi dự án cũ. Muốn dự án "cập nhật bản mới" phải là
thao tác chủ động của người dùng. MC: bản nháp ở local; chỉ gọi `publish` khi người dùng yêu cầu. Bản phối chưa có
loại sản phẩm trong database (cần migration ở MBO sau).

## Tệp
`db/music_library_v1_{preflight,backup,setup,postflight,rollback}.sql` · `scripts/music-library-restore-sql.py`
Test: `bash scripts/test-music-library-db.sh` (PostgreSQL tạm) · `scripts/test-music-library-supabase.sh` (Supabase local).

## Dữ liệu
`music_works` ← `music_work_items` (mỗi sản phẩm đúng một tác phẩm: musicxml | chord_sheet | nhipphach) ·
`music_xml_versions` (bất biến) + `music_xml_current` · `music_product_access` (chỉ khi giới hạn) ·
`music_events` (nhật ký chỉ thêm, trigger) · `music_match_decisions`. Mọi bảng: RLS bật, 0 policy — chỉ qua RPC.

## Tương thích MusicXML
`musicxml_library.id` là định danh sản phẩm; dòng kho LUÔN chứa nội dung phiên bản hiện hành (link `?bai=`, app đã
phát hành không đổi). Trigger: thêm dòng mới → phiên bản 1; đổi nội dung chỉ được nhận đúng nội dung phiên bản hiện
hành (mọi vai) → `MUSIC_XML_LOCKED`. **Đường phát hành duy nhất là `music_xml_publish`** (bắt buộc bản nền → dò xung
đột). Tài liệu cần đúng một phiên bản thì giữ `version_id`. Không DELETE được dòng kho.

**Sửa dự án ≠ phát hành thư viện.** TeamLab sửa trên bản sao của dự án (`team_musicxml_scores`), không đụng thư viện.
`replaceMasterXml` (thay XML bản gốc) còn trong mã TeamLab nhưng panel gọi nó đã gỡ khỏi giao diện từ 24/09 (commit
`4241109`); nếu dùng lại thì phải gọi `music_xml_publish`.

## Quyền
Xem: theo luật kho gốc. Giới hạn `band`/`private` (một luật cho MusicXML và hợp âm, chỉ khi ĐẶT riêng cho sản phẩm):
`private` = người tạo + admin; `band` = thêm thành viên và Biên tập Band. Dữ liệu cũ không bị đổi quyền.
MusicXML: policy RESTRICTIVE + RPC. Hợp âm: migration chèn một điều kiện vào 14 hàm đang chạy (chỉ khi md5 đúng bản
đã đối chiếu; rollback trả nguyên văn) + policy RESTRICTIVE cho sheet nguồn. Bài giới hạn không đăng ra cả lớp được.
⚠️ Chạy lại một tệp cài hợp âm cũ sẽ ghi đè lớp chặn → `postflight` báo đỏ; chạy lại `music_library_v1_setup.sql`.
Hàm hợp âm MỚI đọc bảng phải gọi `music_chord_can_see`/`music_chord_require` (`music_unguarded_chord_functions()`).
Quản trị/phát hành: admin; giáo viên theo `tool_capabilities('music_library', manage|publish)`.

## RPC
Tác phẩm: `music_work_create/update/search/get`, `music_history`.
Liên kết: `music_link/move/unlink/set_hidden/merge/undo`.
Đối chiếu: `music_suggestions`, `music_decide`, `music_unlinked` (không bao giờ tự gắn).
Phiên bản: `music_xml_version_list/get`, `music_xml_publish(id, base_version_id, xml, note, provenance, idempotency_key)`,
`music_xml_set_current(id, version_id, expected_current)`, `music_xml_adopt`, `music_xml_create`, `music_chord_create`,
`music_set_visibility`,
`my_music_caps`. Mọi thao tác ghi trả `batch` để hoàn tác (liên kết/metadata/quyết định; phiên bản dùng set_current).

## Chạy production (chỉ khi Owner duyệt), lúc vắng
1. `prod-db.py query db/music_library_v1_preflight.sql` — mọi `check` phải `t`.
2. `prod-db.py query db/music_library_v1_backup.sql > <tệp ngoài repo>`; kiểm:
   `python3 scripts/music-library-restore-sql.py <tệp> > restore.sql` (tự đối chiếu số dòng + mã băm).
3. `prod-db.py migrate db/music_library_v1_setup.sql` → `postflight` → so số liệu.
4. Sự cố: rollback (chặn khi đã có dữ liệu người tạo hoặc còn sản phẩm giới hạn) rồi nếu cần `migrate restore.sql`.
Migration khóa `musicxml_library` trong chốc lát và tạo 3 policy (có policy trên `storage.objects`).

## M3.1 — quy trình M3.2 (thay quy trình ở trên)
Migration tách hai transaction: `music_library_v1_setup.sql` rồi `music_library_v1_policies.sql`. Rollback ngược lại:
`music_library_v1_rollback_policies.sql` rồi `music_library_v1_rollback.sql`.

1. `scripts/mbo01/m32.sh truoc <thư mục ngoài repo>` — preflight, sao lưu dữ liệu + cấu trúc, mốc. Lỗi = dừng.
2. `prod-db.py migrate db/music_library_v1_setup.sql` (một transaction; lỗi giữa chừng tự huỷ toàn bộ).
3. `prod-db.py migrate db/music_library_v1_policies.sql` (hết giờ chờ khoá thì chạy lại, tối đa 3 lần).
4. `scripts/mbo01/m32.sh sau <cùng thư mục>` — postflight + so mốc.

Không chạy `dryrun` cả bộ trong giờ có người dùng: nó giữ khoá thật.

Công cụ khác trong `scripts/mbo01/`: `snapshot.py` (chụp/so mốc), `schema_export.sql` (xuất cấu trúc), `replica_load.py` +
`replica_data.py` (dựng bản sao trên Supabase local), `compat.py` (so quyền/tương thích theo từng người dùng, chỉ trên local).

## MBO 02 — bản phối của tác phẩm (`music_arrangement_v1`) — ĐÃ phát hành, Owner nghiệm thu 25/12/2026 (tag `mbo02-nghiem-thu`)
`db/music_arrangement_v1_setup.sql` (chỉ thêm) · `…_rollback.sql` (tự chặn khi đã có bản phối).
Hai bảng `music_arrangements`, `music_arrangement_versions` (bất biến); RPC `music_arr_create/save/list/get/update/counts`,
quyền `music_library/manage`; học sinh và anon không truy cập được; không đọc bảng trực tiếp. Dùng bởi Music Composer.

- Kiểm: `scripts/test-music-arrangement-db.sh` (34 ca, PostgreSQL tạm).
- Phát hành: `scripts/mbo02/{preflight,postflight,sao-luu}.sql`. Web: mục “Bản phối” ở trang tác phẩm (`src/thuvien/Arrangements.tsx`).
- Xem trước trên máy (chỉ 127.0.0.1): `scripts/music-preview.sh start|stop|status <thư mục có thu-vien-nguon.json>`.
- Đã có bản phối thật: KHÔNG chạy `_rollback.sql`. Mọi thay đổi database tiếp theo cần Owner duyệt.
