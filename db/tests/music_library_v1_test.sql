-- Test nghiệp vụ music_library_v1. Chạy bởi scripts/test-music-library-db.sh (cluster tạm). Dữ liệu giả.
-- Mỗi câu lệnh một transaction (psql autocommit) ⇒ mỗi thao tác là một batch như khi gọi qua API.
\set ON_ERROR_STOP on
create schema t;
grant usage on schema t to authenticated, anon;
create table t.res (n serial primary key, ok boolean, msg text);
create table t.v (k text primary key, v text);
grant insert, select, update on t.res, t.v to authenticated, anon;
grant usage on sequence t.res_n_seq to authenticated, anon;

create function t.chk(p_ok boolean, p_msg text) returns void language sql as $$
  insert into t.res (ok, msg) values (coalesce(p_ok, false), p_msg) $$;
create function t.err(p_sql text, p_like text, p_msg text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    insert into t.res (ok, msg) values (sqlerrm ilike '%' || p_like || '%',
      p_msg || case when sqlerrm ilike '%' || p_like || '%' then '' else ' — lỗi khác: ' || sqlerrm end);
    return;
  end;
  insert into t.res (ok, msg) values (false, p_msg || ' — KHÔNG bị chặn');
end $$;
create function t.set(p_k text, p_v text) returns void language sql as $$
  insert into t.v values (p_k, p_v) on conflict (k) do update set v = excluded.v $$;
create function t.g(p_k text) returns uuid language sql stable as $$ select v::uuid from t.v where k = p_k $$;
create function t.n(p_k text) returns bigint language sql stable as $$ select v::bigint from t.v where k = p_k $$;
create function t.xml(p text) returns text language sql immutable as $$
  select '<?xml version="1.0"?><score-partwise><work><work-title>' || p || '</work-title></work></score-partwise>' $$;
create function t.sha(p text) returns text language sql immutable as $$ select encode(sha256(convert_to(p, 'UTF8')), 'hex') $$;
create function t.as_user(p text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', case p
    when 'X' then 'ffffffff-0000-4000-8000-00000000000f' when 'T' then 'dddddddd-0000-4000-8000-00000000000d'
    when 'A' then 'aaaaaaaa-0000-4000-8000-00000000000a' when 'B' then 'bbbbbbbb-0000-4000-8000-00000000000b'
    when 'E' then 'e1e1e1e1-0000-4000-8000-0000000000e1' when 'M' then 'a1a1a1a1-0000-4000-8000-0000000000a1'
    when 'O' then '0b0b0b0b-0000-4000-8000-0000000000b2' else '' end, false) $$;
grant execute on all functions in schema t to authenticated, anon;

-- Sản phẩm sẵn có (nạp sẵn trước migration bởi script): L1 'Thành Phố Buồn', L2 '… mới từ MC', L3 'Master E2E Test',
-- L4 'Cây Đàn Đại Đội 3'. Hợp âm tạo qua RPC thật ở dưới.
set role authenticated;
select t.as_user('T');
select t.set('s1', (public.chord_sheet_contribute('[Am]thành phố buồn', 'Thành Phố Buồn', 'Lam Phương') ->> 'version_id'));
select public.chord_sheet_approve(t.g('s1'));
select t.set('s1sheet', (public.chord_sheet_get(t.g('s1')) ->> 'sheet_id'));
select t.set('s2', (public.chord_sheet_contribute('[C]đại đội', 'Cây Đàn Đại Đội Ba', 'Xuân Hồng') ->> 'version_id'));
select public.chord_sheet_approve(t.g('s2'));
select t.set('s2sheet', (public.chord_sheet_get(t.g('s2')) ->> 'sheet_id'));
-- Bản riêng tư của học viên A.
select t.as_user('A');
select t.set('p1', (public.chord_sheet_contribute('[Em]bí mật của A', 'Bài Riêng Của A', 'A') ->> 'version_id'));
select t.set('p1sheet', (public.chord_sheet_get(t.g('p1')) ->> 'sheet_id'));

-- ── 1) Tác phẩm + metadata ──
select t.as_user('T');
select t.set('w1', public.music_work_create('Thành Phố Buồn', 'Lam Phương') ->> 'work_id');
select t.set('w2', public.music_work_create('Thành Phố Buồn', 'Người Khác') ->> 'work_id');
select t.chk(t.g('w1') <> t.g('w2'), '1. hai tác phẩm trùng tên có định danh riêng');
select t.set('b_up', public.music_work_update(t.g('w1'), 1, 'Thành phố buồn', 'Lam Phương', array['Sad City']) ->> 'batch');
select t.chk(public.music_work_get(t.g('w1')) ->> 'title' = 'Thành phố buồn' and public.music_work_get(t.g('w1')) ->> 'revision' = '2', '1. sửa metadata, id giữ nguyên, revision tăng');
select t.err($$select public.music_work_update(t.g('w1'), 1, 'x')$$, 'MUSIC_VERSION_CONFLICT', '1. sửa với revision cũ bị từ chối');
select t.err($$select public.music_work_create('   ')$$, 'check constraint', '1. tên rỗng bị từ chối');
select public.music_undo(t.n('b_up'));
select t.chk(public.music_work_get(t.g('w1')) ->> 'title' = 'Thành Phố Buồn', '1. hoàn tác sửa metadata');

-- ── 2) Liên kết ──
select t.set('b_l1', public.music_link(t.g('w1'), 'musicxml', t.g('L1')) ->> 'batch');
select public.music_link(t.g('w1'), 'chord_sheet', t.g('s1sheet'));
select t.chk(jsonb_array_length(public.music_work_get(t.g('w1')) -> 'products') = 2, '2. tác phẩm có MusicXML + hợp âm');

-- ── 3) Liên kết trùng / không hợp lệ ──
select t.err($$select public.music_link(t.g('w2'), 'musicxml', t.g('L1'))$$, 'MUSIC_ALREADY_LINKED', '3. một sản phẩm không thuộc hai tác phẩm');
select t.err($$select public.music_link(t.g('w1'), 'musicxml', t.g('L1'))$$, 'MUSIC_ALREADY_LINKED', '3. gắn lặp bị từ chối');
select t.err($$select public.music_link(t.g('w1'), 'musicxml', gen_random_uuid())$$, 'MUSIC_NOT_FOUND', '3. id sản phẩm không tồn tại');
select t.err($$select public.music_link(t.g('w1'), 'chord_sheet', t.g('L1'))$$, 'MUSIC_NOT_FOUND', '3. sai loại sản phẩm');
select t.err($$select public.music_link(t.g('w1'), 'audio', t.g('L2'))$$, 'MUSIC_INVALID', '3. loại lạ');
select t.err($$select public.music_link(gen_random_uuid(), 'musicxml', t.g('L2'))$$, 'MUSIC_WORK_NOT_ACTIVE', '3. tác phẩm không tồn tại');
select t.err($$select public.music_work_update(t.g('w1'), (public.music_work_get(t.g('w1')) ->> 'revision')::int, 'x', null, '{}', false, true)$$, 'MUSIC_WORK_HAS_ITEMS', '3. không lưu kho tác phẩm còn sản phẩm');

-- ── 4) Chưa xác định tác phẩm ──
select t.chk(public.music_unlinked() @> jsonb_build_array(jsonb_build_object('id', t.g('L2'))), '4. sản phẩm chưa gắn nằm trong hộp chờ');
select t.chk(not public.music_unlinked() @> jsonb_build_array(jsonb_build_object('id', t.g('L1'))), '4. đã gắn thì ra khỏi hộp chờ');
-- Gợi ý: không tự gắn.
select t.set('n_items', (select count(*)::text from public.music_unlinked() u, jsonb_array_elements(u) e));
select t.chk(exists (select 1 from jsonb_array_elements(public.music_suggestions() -> 'pairs') p
  where p ->> 'category' = 'new_version' and (p ->> 'a_id')::uuid in (t.g('L1'), t.g('L2')) and (p ->> 'b_id')::uuid in (t.g('L1'), t.g('L2'))), '4. gợi ý: cùng sản phẩm, khác phiên bản ("mới từ MC")');
select t.chk(exists (select 1 from jsonb_array_elements(public.music_suggestions() -> 'pairs') p
  where p ->> 'category' = 'same_work' and t.g('L2') in ((p ->> 'a_id')::uuid, (p ->> 'b_id')::uuid) and t.g('s1sheet') in ((p ->> 'a_id')::uuid, (p ->> 'b_id')::uuid)), '4. gợi ý: cùng tác phẩm khác sản phẩm');
select t.chk(exists (select 1 from jsonb_array_elements(public.music_suggestions() -> 'pairs') p
  where p ->> 'category' = 'same_title_different_work' and t.g('L4') in ((p ->> 'a_id')::uuid, (p ->> 'b_id')::uuid)), '4. gợi ý: "3"/"Ba" khác tác giả → trùng tên, khác tác phẩm');
select t.chk(public.music_suggestions() -> 'test_data' @> jsonb_build_array(jsonb_build_object('id', t.g('L3'))), '4. gợi ý: dữ liệu thử');
select t.chk((select count(*) from public.music_unlinked() u, jsonb_array_elements(u) e) = t.n('n_items'), '4. xem gợi ý không tự gắn gì');
select t.set('b_dec', public.music_decide('musicxml', t.g('L4'), 'chord_sheet', t.g('s2sheet'), 'different') ->> 'batch');
select t.chk(not exists (select 1 from jsonb_array_elements(public.music_suggestions() -> 'pairs') p
  where t.g('L4') in ((p ->> 'a_id')::uuid, (p ->> 'b_id')::uuid) and t.g('s2sheet') in ((p ->> 'a_id')::uuid, (p ->> 'b_id')::uuid)), '4. đã quyết thì không gợi ý lại');
select public.music_undo(t.n('b_dec'));
select t.chk(exists (select 1 from jsonb_array_elements(public.music_suggestions() -> 'pairs') p
  where t.g('L4') in ((p ->> 'a_id')::uuid, (p ->> 'b_id')::uuid)), '4. hoàn tác quyết định → gợi ý lại');

-- Chuyển / gỡ / gộp / hoàn tác.
select t.set('b_mv', public.music_move('musicxml', t.g('L1'), t.g('w2')) ->> 'batch');
select t.chk(public.music_work_get(t.g('w2')) -> 'products' @> jsonb_build_array(jsonb_build_object('id', t.g('L1'))), 'LK. chuyển sản phẩm');
select public.music_undo(t.n('b_mv'));
select t.chk(public.music_work_get(t.g('w1')) -> 'products' @> jsonb_build_array(jsonb_build_object('id', t.g('L1'))), 'LK. hoàn tác chuyển');
select t.set('b_ul', public.music_unlink('musicxml', t.g('L1')) ->> 'batch');
select public.music_undo(t.n('b_ul'));
select t.chk(public.music_work_get(t.g('w1')) -> 'products' @> jsonb_build_array(jsonb_build_object('id', t.g('L1'))), 'LK. hoàn tác gỡ liên kết');
select t.set('w3', public.music_work_create('Bản trùng cần gộp') ->> 'work_id');
select public.music_link(t.g('w3'), 'musicxml', t.g('L2'));
select t.set('b_mg', public.music_merge(t.g('w3'), t.g('w1')) ->> 'batch');
select t.chk(public.music_work_get(t.g('w3')) ->> 'work_id' = t.g('w1')::text and jsonb_array_length(public.music_work_get(t.g('w3')) -> 'products') = 3, 'LK. gộp: id cũ trỏ tới tác phẩm đích');
select t.err($$select public.music_link(t.g('w3'), 'musicxml', t.g('L3'))$$, 'MUSIC_WORK_NOT_ACTIVE', 'LK. không gắn vào tác phẩm đã gộp');
select public.music_undo(t.n('b_mg'));
select t.chk(public.music_work_get(t.g('w3')) ->> 'work_id' = t.g('w3')::text and jsonb_array_length(public.music_work_get(t.g('w1')) -> 'products') = 2, 'LK. hoàn tác gộp');
select t.set('b_a', public.music_move('musicxml', t.g('L2'), t.g('w1')) ->> 'batch');
select public.music_move('musicxml', t.g('L2'), t.g('w2'));
select t.err($$select public.music_undo(t.n('b_a'))$$, 'MUSIC_UNDO_CONFLICT', 'LK. hoàn tác khi dữ liệu đã đổi tiếp bị từ chối');
select public.music_move('musicxml', t.g('L2'), t.g('w1'));

-- ── 5–8) Phiên bản MusicXML ──
select t.set('v1', (select p ->> 'current_version_id' from jsonb_array_elements(public.music_work_get(t.g('w1')) -> 'products') p where p ->> 'id' = t.g('L1')::text));
select t.set('v2', public.music_xml_publish(t.g('L1'), t.g('v1'), t.xml('ban 2'), 'sửa lời', '{"source":"test"}', 'idem-0001') ->> 'version_id');
select t.chk((select musicxml_text = t.xml('ban 2') and content_hash = t.sha(t.xml('ban 2')) and size_bytes = octet_length(t.xml('ban 2')) from public.musicxml_library where id = t.g('L1')), '5. phát hành: kho cũ (link cũ) thấy bản mới, băm + cỡ đúng');
select t.chk(public.music_xml_version_get(t.g('v1')) ->> 'musicxml_text' = t.xml('L1'), '5. phiên bản cũ còn nguyên, lấy được bằng id');
select t.chk(public.music_xml_publish(t.g('L1'), t.g('v1'), t.xml('ban 2'), null, '{}', 'idem-0001') ->> 'created' = 'false', '5. gửi lặp cùng khoá không tạo phiên bản trùng');
select t.err($$select public.music_xml_publish(t.g('L1'), t.g('v2'), t.xml('khac'), null, '{}', 'idem-0001')$$, 'MUSIC_IDEMPOTENCY_MISMATCH', '5. cùng khoá khác nội dung bị từ chối');
select t.chk(public.music_xml_publish(t.g('L1'), t.g('v2'), t.xml('ban 2')) ->> 'created' = 'false', '5. nội dung không đổi → không tạo phiên bản');
select t.err($$select public.music_xml_publish(t.g('L1'), t.g('v2'), 'không phải xml')$$, 'MUSIC_INVALID', '5. nội dung không phải MusicXML');
select t.err($$select public.music_xml_publish(t.g('L1'), t.g('v2'), '<score-partwise>' || repeat('a', 5*1024*1024) || '</score-partwise>')$$, 'MUSIC_INVALID', '5. quá 5 MB');
select t.err($$select public.music_xml_publish(t.g('L1'), t.g('v1'), t.xml('ban 3'))$$, 'MUSIC_VERSION_CONFLICT', '8. phát hành từ bản nền cũ bị từ chối');
select t.err($$select public.music_xml_publish(t.g('L1'), null, t.xml('ban 3'))$$, 'MUSIC_VERSION_CONFLICT', '8. thiếu bản nền bị từ chối');
select t.err($$update public.musicxml_library set content_hash = repeat('b', 64) where id = t.g('L1')$$, 'MUSIC_XML_LOCKED', '6. không đổi riêng mã băm');
select t.err($$update public.musicxml_library set musicxml_text = t.xml('de'), content_hash = repeat('c', 64), size_bytes = octet_length(t.xml('de')) where id = t.g('L1')$$, 'MUSIC_XML_LOCKED', '6. băm không khớp nội dung bị chặn');
select t.err($$update public.musicxml_library set musicxml_text = t.xml('de'), content_hash = t.sha(t.xml('de')), size_bytes = octet_length(t.xml('de')) where id = t.g('L1')$$, 'MUSIC_XML_LOCKED', '6. thầy không ghi đè được qua đường cũ');
select t.err($$update public.music_xml_versions set musicxml_text = 'x'$$, 'permission denied', '6. client không đụng được bảng phiên bản');
reset role;
select t.err($$update public.music_xml_versions set note = 'x' where version_number = 1$$, 'MUSIC_APPEND_ONLY', '6. kể cả postgres cũng không sửa phiên bản');
select t.err($$delete from public.music_xml_versions$$, 'MUSIC_APPEND_ONLY', '6. không xoá phiên bản');
select t.as_user('');  -- script / service_role: không có người dùng
select t.err($$update public.musicxml_library set musicxml_text = t.xml('de'), content_hash = t.sha(t.xml('de')), size_bytes = octet_length(t.xml('de')) where id = t.g('L1')$$, 'MUSIC_XML_LOCKED', '6. kể cả postgres cũng không ghi đè kho');
select t.as_user('T');
select t.err($$delete from public.musicxml_library where id = t.g('L1')$$, 'foreign key', '6. không xoá được bản đã có phiên bản');
select t.err($$delete from public.music_events$$, 'MUSIC_APPEND_ONLY', 'NK. nhật ký chỉ thêm');
set role authenticated;
select t.as_user('T');
select public.music_xml_set_current(t.g('L1'), t.g('v1'), t.g('v2'));
select t.chk((select content_hash = t.sha(t.xml('L1')) from public.musicxml_library where id = t.g('L1'))
  and jsonb_array_length(public.music_xml_version_list(t.g('L1'))) = 2, '7. đưa bản cũ làm hiện hành, lịch sử còn đủ');
select t.err($$select public.music_xml_set_current(t.g('L1'), t.g('v2'), t.g('v2'))$$, 'MUSIC_VERSION_CONFLICT', '7. chọn hiện hành với kỳ vọng sai bị từ chối');
select t.err($$select public.music_xml_set_current(t.g('L2'), t.g('v2'), (public.music_xml_version_list(t.g('L2')) -> 0 ->> 'version_id')::uuid)$$, 'MUSIC_NOT_FOUND', '7. không gán phiên bản của bản nhạc khác');
-- Đưa thành phiên bản của…
select public.music_xml_adopt(t.g('L2'), t.g('L1'), t.g('v1'));
select t.chk(jsonb_array_length(public.music_xml_version_list(t.g('L1'))) = 3
  and (select content_hash = t.sha(t.xml('L2')) from public.musicxml_library where id = t.g('L1'))
  and (select musicxml_text = t.xml('L2') from public.musicxml_library where id = t.g('L2')), '7. adopt: thành phiên bản ở đích, nguồn giữ nguyên');
select t.chk((select (p ->> 'hidden')::boolean from jsonb_array_elements(public.music_work_get(t.g('w1')) -> 'products') p where p ->> 'id' = t.g('L2')::text), '7. adopt: nguồn ẩn khỏi danh mục');

-- ── 9) Quyền ──
select t.as_user('A');
select t.chk(public.my_music_caps() = '{"admin": false, "manage": false, "publish": false}'::jsonb, '9. học viên không có quyền quản trị');
select t.err($$select public.music_work_create('x')$$, 'MUSIC_FORBIDDEN', '9. học viên không tạo tác phẩm');
select t.err($$select public.music_link(t.g('w1'), 'musicxml', t.g('L3'))$$, 'MUSIC_FORBIDDEN', '9. học viên không gắn');
select t.err($$select public.music_suggestions()$$, 'MUSIC_FORBIDDEN', '9. học viên không xem gợi ý');
select t.err($$select public.music_history(t.g('w1'))$$, 'MUSIC_FORBIDDEN', '9. học viên không xem nhật ký');
select t.err($$select public.music_xml_publish(t.g('L1'), gen_random_uuid(), t.xml('a'))$$, 'MUSIC_FORBIDDEN', '9. học viên không phát hành');
select t.err($$select public.music_xml_create('x', null, 'x.xml', t.xml('x'))$$, 'MUSIC_FORBIDDEN', '9. học viên không thêm bản nhạc');
select t.err($$select * from public.music_works$$, 'permission denied', '9. không đọc bảng trực tiếp');
select t.err($$select public.music_visible_products()$$, 'permission denied', '9. hàm nội bộ không gọi được');
select t.chk((public.music_work_search('thanh pho') ->> 'total')::int = 1, '9. học viên tìm thấy tác phẩm có sản phẩm mình được xem (w2 rỗng không hiện)');
select t.as_user('E');
select t.err($$select public.music_work_create('x')$$, 'MUSIC_FORBIDDEN', '9. biên tập viên không quản trị tác phẩm');
select t.err($$select public.music_xml_publish(t.g('L1'), gen_random_uuid(), t.xml('a'))$$, 'MUSIC_FORBIDDEN', '9. biên tập viên không phát hành phiên bản chính thức');
select t.set('LE', public.music_xml_create('Bản biên tập chung', 'E', 'e.xml', t.xml('E')) ->> 'musicxml_id');
select t.chk(jsonb_array_length(public.music_xml_version_list(t.g('LE'))) = 1, '9. biên tập viên vẫn đóng góp như quyền hiện có (có phiên bản 1)');
update public.musicxml_library set title = 'Bản biên tập chung (sửa tên)' where id = t.g('LE');
select t.chk((select title like '%(sửa tên)' from public.musicxml_library where id = t.g('LE')), '9. biên tập viên vẫn sửa tên bài mình');
select t.as_user('T');
reset role;
update public.tool_capabilities set allowed = false where tool_id = 'music_library' and role = 'teacher' and capability = 'publish';
set role authenticated;
select t.err($$select public.music_xml_publish(t.g('L1'), gen_random_uuid(), t.xml('a'))$$, 'MUSIC_FORBIDDEN', '9. giáo viên bị tắt quyền phát hành thì không phát hành');
select t.err($$update public.musicxml_library set musicxml_text = t.xml('z'), content_hash = t.sha(t.xml('z')), size_bytes = octet_length(t.xml('z')) where id = t.g('L1')$$, 'MUSIC_XML_LOCKED', '9. … và không ghi đè qua đường cũ');
select t.as_user('X');
select t.chk(public.my_music_caps() ->> 'publish' = 'true', '9. admin luôn có quyền');
reset role;
update public.tool_capabilities set allowed = true where tool_id = 'music_library' and role = 'teacher' and capability = 'publish';
update public.app_users set status = 'locked' where id = 'dddddddd-0000-4000-8000-00000000000d';
set role authenticated;
select t.as_user('T');
select t.err($$select public.music_work_create('x')$$, 'MUSIC_FORBIDDEN', '9. tài khoản giáo viên bị khoá mất quyền ngay');
reset role;
update public.app_users set status = 'active' where id = 'dddddddd-0000-4000-8000-00000000000d';
set role anon;
select t.err($$select public.music_work_search('')$$, 'permission denied', '9. anon không gọi được RPC');
select t.err($$select public.music_xml_can_see(gen_random_uuid())$$, 'permission denied', '9. anon không gọi được hàm quyền');
reset role;

-- ── Bản riêng tư của hợp âm không lộ ──
set role authenticated;
select t.as_user('T');
select t.set('w4', public.music_work_create('Bài Riêng Của A') ->> 'work_id');
select public.music_link(t.g('w4'), 'chord_sheet', t.g('p1sheet'));
select t.as_user('B');
select t.chk((public.music_work_search('Rieng') ->> 'total')::int = 0, '9. học viên khác không thấy tác phẩm chỉ có bản riêng tư (kể cả số lượng)');
select t.err($$select public.music_work_get(t.g('w4'))$$, 'MUSIC_NOT_FOUND', '9. … và không mở được bằng id');
select t.as_user('A');
select t.chk((public.music_work_search('Rieng') ->> 'total')::int = 1, '9. chủ bản riêng tư thấy tác phẩm của mình');

-- ── 10) Giữa các band ──
select t.as_user('E');
select t.set('LB', public.music_xml_create('Bí Mật Band Một', 'E', 'b.xml', t.xml('BIMAT'), 'band', 'b1000000-0000-4000-8000-000000000001') ->> 'musicxml_id');
select t.set('LP', public.music_xml_create('Nháp Riêng E', 'E', 'p.xml', t.xml('RIENG'), 'private') ->> 'musicxml_id');
select t.err($$select public.music_xml_create('x', null, 'x.xml', t.xml('x'), 'band', 'b2000000-0000-4000-8000-000000000002')$$, 'MUSIC_FORBIDDEN', '10. không thêm vào Band mình không biên tập');
select t.as_user('T');
reset role;
select t.set('vLB', (select version_id::text from public.music_xml_current where musicxml_id = t.g('LB')));
set role authenticated;
select t.as_user('X');
select t.set('w5', public.music_work_create('Bí Mật Band Một') ->> 'work_id');
select public.music_link(t.g('w5'), 'musicxml', t.g('LB'));
select t.chk(exists (select 1 from public.musicxml_library where id = t.g('LB')), '10. admin thấy bản band');
select t.as_user('M');
select t.chk(exists (select 1 from public.musicxml_library where id = t.g('LB')) and (public.music_work_search('Bi Mat') ->> 'total')::int = 1
  and public.music_xml_version_get(t.g('vLB')) is not null, '10. thành viên band đọc được: bảng, tìm kiếm, phiên bản');
select t.chk(not exists (select 1 from public.musicxml_library where id = t.g('LP')), '10. thành viên band không thấy bản private');
select t.as_user('O');
select t.chk(not exists (select 1 from public.musicxml_library where id in (t.g('LB'), t.g('LP'))), '10. band khác: không đọc được dòng kho (tầng dữ liệu)');
select t.chk(not exists (select 1 from public.musicxml_library where title ilike '%Bí Mật%' or content_hash = t.sha(t.xml('BIMAT'))), '10. band khác: không lộ qua tìm tên hay mã băm');
select t.chk((select count(*) from public.musicxml_library where title ilike '%Bí Mật%') = 0 and (public.music_work_search('Bi Mat') ->> 'total')::int = 0, '10. band khác: số lượng = 0');
select t.err($$select public.music_work_get(t.g('w5'))$$, 'MUSIC_NOT_FOUND', '10. band khác: không mở được tác phẩm');
select t.err($$select public.music_xml_version_get(t.g('vLB'))$$, 'MUSIC_NOT_FOUND', '10. band khác: không lấy được phiên bản bằng id');
select t.err($$select public.music_xml_version_list(t.g('LB'))$$, 'MUSIC_NOT_FOUND', '10. band khác: không liệt kê phiên bản');
select t.as_user('T');
select t.chk(not exists (select 1 from public.musicxml_library where id = t.g('LP')), '10. giáo viên không thấy bản private của người khác');
update public.musicxml_library set title = 'chiếm' where id = t.g('LP');
select t.err($$select public.music_set_visibility('musicxml', t.g('LP'), 'system')$$, 'MUSIC_FORBIDDEN', '10. giáo viên không đổi phạm vi');
select t.chk(not public.music_suggestions()::text like '%' || t.g('LP')::text || '%' and not public.music_unlinked()::text like '%Nháp Riêng%', '10. công cụ quản trị cũng không lộ bản không được xem');
select t.as_user('B');
reset role;
update public.app_users set role = 'teacher' where id = 'bbbbbbbb-0000-4000-8000-00000000000b';
set role authenticated;
select t.err($$select public.music_history(t.g('w5'))$$, 'MUSIC_NOT_FOUND', '10. giáo viên không thuộc Band không đọc được lịch sử tác phẩm chỉ có bản Band');
reset role;
update public.app_users set role = 'student' where id = 'bbbbbbbb-0000-4000-8000-00000000000b';
set role authenticated;
select t.as_user('E');
select t.chk((select title = 'Nháp Riêng E' from public.musicxml_library where id = t.g('LP')), '10. … và không sửa được (tên còn nguyên)');
select t.as_user('X');
select t.err($$select public.music_xml_adopt(t.g('LB'), t.g('L1'), gen_random_uuid())$$, 'MUSIC_RESTRICTED_SOURCE', '10. không chép bản giới hạn sang sản phẩm chung');
reset role;
delete from public.teamlab_band_members where user_id = 'a1a1a1a1-0000-4000-8000-0000000000a1';
set role authenticated;
select t.as_user('M');
select t.chk(not exists (select 1 from public.musicxml_library where id = t.g('LB')), '10. rời band mất quyền ngay');
reset role;
begin;
delete from public.teamlab_bands where id = 'b1000000-0000-4000-8000-000000000001';
set local role authenticated;
select t.as_user('O');
select not exists (select 1 from public.musicxml_library where id = t.g('LB')) as band_closed \gset
reset role;
rollback;
select t.chk(:'band_closed'::boolean, '10. xoá band: bản band KHÔNG tự thành công khai');

-- ── Giới hạn quyền HỢP ÂM (cùng luật với MusicXML) ──
select t.as_user('E');
select t.set('cb', public.music_chord_create('[Am]hợp âm mật của band', 'Hợp Âm Mật Band', 'E', null, null, 'band', 'b1000000-0000-4000-8000-000000000001') ->> 'version_id');
select t.set('cbs', public.chord_sheet_get(t.g('cb')) ->> 'sheet_id');
select t.set('cp', public.music_chord_create('[Dm]hợp âm riêng', 'Hợp Âm Riêng E', 'E', null, null, 'private') ->> 'version_id');
select t.err($$select public.music_chord_create('[C]x', 'x', null, null, null, 'band', 'b2000000-0000-4000-8000-000000000002')$$, 'MUSIC_FORBIDDEN', 'HQ. không tạo vào Band mình không biên tập');
select t.chk(public.chord_sheet_get(t.g('cb')) ->> 'title' = 'Hợp Âm Mật Band', 'HQ. người tạo xem được');
select t.as_user('X');
select public.chord_sheet_approve(t.g('cb'));
select t.chk(jsonb_array_length(public.chord_sheet_search('Hợp Âm Mật')) = 1, 'HQ. admin thấy và duyệt được');
reset role;
insert into public.teamlab_band_members (band_id, user_id) values ('b1000000-0000-4000-8000-000000000001', 'a1a1a1a1-0000-4000-8000-0000000000a1');
set role authenticated;
select t.as_user('M');
select t.chk(jsonb_array_length(public.chord_sheet_search('Hợp Âm Mật')) = 1 and public.chord_sheet_get(t.g('cb')) is not null
  and (select count(*) from public.chord_share_card(array[t.g('cb')])) = 1, 'HQ. thành viên Band: tìm, mở, thấy thẻ chia sẻ');
select t.chk(jsonb_array_length(public.chord_sheet_search('Hợp Âm Riêng')) = 0, 'HQ. thành viên Band không thấy bài riêng tư');
select t.as_user('O');
select t.chk(jsonb_array_length(public.chord_sheet_search('Hợp Âm Mật')) = 0 and not public.chord_sheet_search('')::text like '%Hợp Âm%'
  and (public.music_work_search('Hop Am') ->> 'total')::int = 0, 'HQ. ngoài Band: không thấy trong tìm kiếm, số lượng 0');
select t.err($$select public.chord_sheet_get(t.g('cb'))$$, 'CHORDLIB_NOT_FOUND', 'HQ. ngoài Band: không mở được bằng id (lỗi như không tồn tại)');
select t.chk((select count(*) from public.chord_share_card(array[t.g('cb')])) = 0 and not public.chord_share_ok(t.g('cb')), 'HQ. ngoài Band: không có thẻ chia sẻ');
select t.err($$select public.chord_sheet_contribute('[E]chen vào', null, null, null, null, '[]', null, t.g('cbs'))$$, 'CHORDLIB_NOT_FOUND', 'HQ. ngoài Band: không đóng góp được vào bài');
select t.as_user('T');
select t.chk(jsonb_array_length(public.chord_sheet_search('Hợp Âm')) = 0, 'HQ. giáo viên ngoài Band (có quyền duyệt) không thấy');
select t.err($$select public.chord_sheet_get(t.g('cp'))$$, 'CHORDLIB_NOT_FOUND', 'HQ. giáo viên không mở bài riêng tư');
select t.err($$select public.chord_sheet_approve(t.g('cp'))$$, 'CHORDLIB_NOT_FOUND', 'HQ. giáo viên không duyệt');
select t.err($$select public.chord_sheet_reject(t.g('cp'), 'x')$$, 'CHORDLIB_NOT_FOUND', 'HQ. giáo viên không từ chối');
select t.err($$select public.chord_sheet_update_info(t.g('cbs'), 'chiếm', null)$$, 'CHORDLIB_NOT_FOUND', 'HQ. giáo viên không đổi tên');
select t.err($$select public.chord_sheet_archive(t.g('cbs'))$$, 'CHORDLIB_NOT_FOUND', 'HQ. giáo viên không gỡ bài');
select t.err($$select public.chord_sheet_accept_anchors(t.g('cb'), '{"measures":[]}')$$, 'CHORDLIB_FORBIDDEN', 'HQ. giáo viên không gắn vạch nhịp');
select t.err($$select public.chord_extraction_list(t.g('cb'))$$, 'CHORDLIB_NOT_FOUND', 'HQ. giáo viên không xem phân tích');
select t.err($$select public.chord_sheet_approve(t.g('s2'), t.g('cbs'))$$, 'CHORDLIB_NOT_FOUND', 'HQ. giáo viên không gộp vào bài giới hạn');
select t.as_user('X');
select t.set('dx', public.chord_sheet_contribute('[F]bài chung để thử gộp', 'Bài Chung Thử Gộp') ->> 'version_id');
select t.err($$select public.chord_sheet_approve(t.g('dx'), t.g('cbs'))$$, 'MUSIC_RESTRICTED_SOURCE', 'HQ. admin cũng không gộp bài chung vào bài giới hạn');
select t.err($$select public.social_share_chord_sheet(t.g('cb'))$$, 'TS_', 'HQ. bài giới hạn không đăng ra cả lớp');
reset role;
select t.as_user('');
select t.chk(not public.music_chord_file_ok('x/' || t.g('cp')::text || '/1.pdf') , 'HQ. sheet nguồn: không phiên → chặn');
select t.chk((select count(*) from public.music_unguarded_chord_functions()) = 0, 'HQ. không còn hàm hợp âm nào đọc bảng mà thiếu lớp chặn');
set role authenticated;
select t.as_user('O');
select t.chk(not public.music_chord_file_ok('x/' || t.g('cb')::text || '/1.pdf') and public.music_chord_file_ok('x/' || t.g('s1')::text || '/1.pdf'), 'HQ. sheet nguồn: ngoài Band bị chặn, bài chung như cũ');
select t.as_user('M');
select t.chk(public.music_chord_file_ok('x/' || t.g('cb')::text || '/1.pdf'), 'HQ. sheet nguồn: thành viên Band đọc được');
select t.as_user('X');
select public.music_set_visibility('chord_sheet', t.g('cbs'), 'system');
select t.as_user('O');
select t.chk(public.chord_sheet_get(t.g('cb')) is not null, 'HQ. admin mở lại phạm vi chung → mọi người xem');
reset role;

-- ── Gộp hợp âm lúc duyệt (xoá sheet) không bị liên kết cản ──
set role authenticated;
select t.as_user('A');
select t.set('d1', public.chord_sheet_contribute('[G]đóng góp trùng', 'Thành Phố Buồn (A)', 'Lam Phương') ->> 'version_id');
select t.set('d1sheet', public.chord_sheet_get(t.g('d1')) ->> 'sheet_id');
select t.as_user('T');
select public.music_link(t.g('w1'), 'chord_sheet', t.g('d1sheet'));
select public.chord_sheet_approve(t.g('d1'), t.g('s1sheet'));
select t.chk(public.chord_sheet_get(t.g('d1')) ->> 'sheet_id' = t.g('s1sheet')::text, 'HA. duyệt-gộp vẫn chạy khi sheet đã gắn tác phẩm');
reset role;
select t.chk(not exists (select 1 from public.music_work_items where chord_sheet_id = t.g('d1sheet'))
  and exists (select 1 from public.music_events where entity = 'item' and op = 'DELETE' and before ->> 'chord_sheet_id' = t.g('d1sheet')::text), 'HA. liên kết tự gỡ và có ghi nhật ký');

-- ── Màn cũ thêm bài → có phiên bản 1 ──
set role authenticated;
select t.as_user('T');
insert into public.musicxml_library (title, composer, original_filename, musicxml_text, content_hash, size_bytes, created_by)
values ('Thêm từ màn cũ', null, 'o.xml', t.xml('OLD'), t.sha(t.xml('OLD')), octet_length(t.xml('OLD')), auth.uid());
select t.chk(jsonb_array_length(public.music_xml_version_list((select id from public.musicxml_library where title = 'Thêm từ màn cũ'))) = 1, '11. màn cũ / app cũ thêm bài: tự có phiên bản 1, vào hộp chờ');
update public.musicxml_library set archived_at = now() where title = 'Thêm từ màn cũ';
select t.chk((select archived_by = auth.uid() from public.musicxml_library where title = 'Thêm từ màn cũ'), '11. gỡ mềm như cũ vẫn chạy');
select t.chk(jsonb_array_length(public.music_history(t.g('w1'))) > 0, 'NK. tác phẩm có lịch sử thay đổi');
reset role;
