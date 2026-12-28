#!/usr/bin/env bash
# Test music_arrangement_v1 trên cluster PostgreSQL TẠM, tự xoá khi xong. KHÔNG kết nối production.
#   bash scripts/test-music-arrangement-db.sh
set -euo pipefail
export LC_ALL=C LANG=C
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PGBIN="${PGBIN:-/opt/homebrew/opt/postgresql@17/bin}"
TMP="$(mktemp -d "${TMPDIR:-/tmp}/mbo02t.XXXXXX")"; SOCK="$(mktemp -d /tmp/mbo02.XXXXXX)"; PORT=$((55800 + RANDOM % 90))
cleanup() { "$PGBIN/pg_ctl" -D "$TMP/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$TMP" "$SOCK"; }
trap cleanup EXIT
bash "$ROOT/scripts/music-arrangement-stack.sh" build "$TMP/data" "$SOCK" "$PORT" >/dev/null
Q() { PGOPTIONS="-c client_min_messages=warning" "$PGBIN/psql" -X -q -h "$SOCK" -p "$PORT" -U postgres -d postgres -v ON_ERROR_STOP=1 -tA "$@"; }
T=dddddddd-0000-4000-8000-00000000000d   # giáo viên
A=aaaaaaaa-0000-4000-8000-00000000000a   # học sinh
# as <uid> <sql>: chạy dưới vai authenticated của người đó.
as() { Q -c "set role authenticated" -c "set request.jwt.claims = '{\"sub\":\"$1\"}'" -c "$2" 2>&1; }
FAIL=0; N=0
ok() { N=$((N+1)); echo "PASS $*"; }; bad() { FAIL=1; echo "FAIL $*"; }
has() { case "$2" in *"$3"*) ok "$1";; *) bad "$1 — nhận: ${2:0:300}";; esac; }

XML='<?xml version="1.0"?><score-partwise><work><work-title>A</work-title></work></score-partwise>'
PJ='{"v":1,"id":"x","source":"AA==","current":"AA==","name":"Bài thử tiếng Việt","past":[],"future":[]}'
PJ2='{"v":1,"id":"x","source":"AA==","current":"BB==","name":"Bài thử tiếng Việt","past":[],"future":[]}'
h() { printf '%s' "$1" | shasum -a 256 | cut -d' ' -f1; }
H1=$(h "$PJ"); H2=$(h "$PJ2")

X=$(Q -c "insert into public.musicxml_library (title, original_filename, musicxml_text, content_hash, size_bytes, created_by) values ('A','a.xml','$XML', encode(sha256(convert_to('$XML','UTF8')),'hex'), octet_length('$XML'), 'dddddddd-0000-4000-8000-00000000000d') returning id")
X2=$(Q -c "insert into public.musicxml_library (title, original_filename, musicxml_text, content_hash, size_bytes, created_by) values ('B','b.xml','$XML', encode(sha256(convert_to('$XML','UTF8')),'hex'), octet_length('$XML'), 'dddddddd-0000-4000-8000-00000000000d') returning id")
wid() { sed -n 's/.*"work_id": *"\([0-9a-f-]*\)".*/\1/p'; }
W=$(as $T "select public.music_work_create('Tác phẩm A')" | wid); W2=$(as $T "select public.music_work_create('Tác phẩm B')" | wid)
as $T "select public.music_link('$W','musicxml','$X')" >/dev/null; as $T "select public.music_link('$W2','musicxml','$X2')" >/dev/null
V=$(Q -c "select version_id from public.music_xml_current where musicxml_id='$X'"); VB=$(Q -c "select version_id from public.music_xml_current where musicxml_id='$X2'")

R=$(as $T "select public.music_arr_create('$W','Bản 1','$PJ','$H1','key-create-1','$V','TVRoZA==')")
has "1 tạo bản phối" "$R" '"created": true'
ARR=$(echo "$R" | sed -n 's/.*"arrangement_id": *"\([0-9a-f-]*\)".*/\1/p'); V1=$(echo "$R" | sed -n 's/.*"version_id": *"\([0-9a-f-]*\)".*/\1/p')
has "2 gửi lại cùng khoá không nhân đôi" "$(as $T "select public.music_arr_create('$W','Bản 1','$PJ','$H1','key-create-1','$V')")" '"created": false'
has "3 cùng khoá khác nội dung bị từ chối" "$(as $T "select public.music_arr_create('$W','Bản 1','$PJ2','$H2','key-create-1','$V')")" MUSIC_IDEMPOTENCY_MISMATCH
R=$(as $T "select public.music_arr_save('$ARR','$V1','$PJ2','$H2','key-save-2','$V1','$V')"); has "4 lưu phiên bản 2" "$R" '"version_number": 2'
V2=$(echo "$R" | sed -n 's/.*"version_id": *"\([0-9a-f-]*\)".*/\1/p')
has "5 nền cũ (cửa sổ khác đã lưu) → xung đột, không đè" "$(as $T "select public.music_arr_save('$ARR','$V1','$PJ','$H1','key-save-3','$V1')")" MUSIC_VERSION_CONFLICT
has "6 sửa từ bản cũ, biết bản mới nhất → V3 cha V1" "$(as $T "select public.music_arr_save('$ARR','$V2','$PJ','$H1','key-save-4','$V1')")" '"version_number": 3'
[ "$(Q -c "select parent_version_id from public.music_arrangement_versions where arrangement_id='$ARR' and version_number=3")" = "$V1" ] && ok "6b cha đúng" || bad "6b cha sai"
OUT=$(as $T "select (public.music_arr_get('$V1'))->>'project'"); [ "$OUT" = "$PJ" ] && ok "7 tải lại đúng từng byte" || bad "7 nội dung khác: $OUT"
has "8 danh sách có 3 phiên bản, nguồn XML" "$(as $T "select public.music_arr_list('$W')")" '"source_version_number": 1'
has "9 mã băm sai bị từ chối" "$(as $T "select public.music_arr_create('$W','x','$PJ','$H2','key-bad-hash')")" MUSIC_HASH_MISMATCH
has "10 không phải dự án (chỉ MIDI) bị từ chối" "$(as $T "select public.music_arr_create('$W','x','MThd','$(h MThd)','key-bad-midi')")" MUSIC_INVALID
has "11 nguồn thuộc tác phẩm khác bị từ chối" "$(as $T "select public.music_arr_create('$W','x','$PJ','$H1','key-bad-src','$VB')")" MUSIC_SOURCE_NOT_IN_WORK
for f in "music_arr_list('$W')" "music_arr_get('$V1')" "music_arr_create('$W','x','$PJ','$H1','key-student-1')" "music_arr_update('$ARR','đổi')"; do
  has "12 học sinh bị từ chối ${f%%(*}" "$(as $A "select public.$f")" MUSIC_FORBIDDEN
done
has "13 học sinh không đọc bảng" "$(as $A "select count(*) from public.music_arrangement_versions")" "permission denied"
[ "$(Q -c "select count(*) from pg_proc p where p.proname like 'music\_arr\_%' and has_function_privilege('anon',p.oid,'execute')")" = 0 ] && ok "14 anon: 0 hàm" || bad "14 anon gọi được"
[ "$(Q -c "select count(*) from pg_proc p where p.proname in ('music_arr_insert','music_arr_lock','music_arr_root','music_arr_source') and has_function_privilege('authenticated',p.oid,'execute')")" = 0 ] && ok "15 hàm nội bộ đóng" || bad "15 hàm nội bộ mở"
has "16 phiên bản không sửa được (kể cả postgres)" "$(Q -c "update public.music_arrangement_versions set note='x'" 2>&1 || true)" ERROR
has "17 phiên bản không xoá được" "$(Q -c "delete from public.music_arrangement_versions" 2>&1 || true)" ERROR
B=$(as $T "select public.music_merge('$W','$W2')")
has "18 hợp nhất tác phẩm: bản phối đi theo đích" "$(as $T "select public.music_arr_list('$W2')")" 'Bản 1'
has "19 id tác phẩm cũ vẫn tra được" "$(as $T "select public.music_arr_list('$W')")" 'Bản 1'
BATCH=$(echo "$B" | sed -n 's/.*"batch": *\([0-9]*\).*/\1/p')
as $T "select public.music_undo($BATCH)" >/dev/null
[ "$(as $T "select jsonb_array_length(public.music_arr_list('$W2'))")" = 0 ] && ok "20 hoàn tác hợp nhất: bản phối về chỗ cũ" || bad "20 $(as $T "select public.music_arr_list('$W2')")"
has "21 đổi tên + cất" "$(as $T "select public.music_arr_update('$ARR','Bản chính',true)")" '"archived": true'
has "22 đã cất thì không lưu thêm" "$(as $T "select public.music_arr_save('$ARR','$V2','$PJ','$H1','key-save-9')")" MUSIC_ARCHIVED
R=$(as $T "select public.music_arr_create('$W','Bản nguồn','$PJ','$H1','key-src-create','$V')")
ARR3=$(echo "$R" | sed -n 's/.*"arrangement_id": *"\([0-9a-f-]*\)".*/\1/p'); V31=$(echo "$R" | sed -n 's/.*"version_id": *"\([0-9a-f-]*\)".*/\1/p')
# Một bản phối chỉ một bản nhạc nguồn (quyền xem cả bản phối đi theo nguồn đó).
as $T "select public.music_move('musicxml','$X2','$W')" >/dev/null
has "28 lưu phiên bản từ bản nhạc nguồn KHÁC bị từ chối" "$(as $T "select public.music_arr_save('$ARR3','$V31','$PJ2','$H2','key-src-2','$V31','$VB')")" MUSIC_SOURCE_NOT_IN_WORK
has "29 đếm theo tác phẩm, bỏ bản đã cất" "$(as $T "select public.music_arr_counts()")" "\"$W\": 1"
has "30 học sinh không đếm được" "$(as $A "select public.music_arr_counts()")" MUSIC_FORBIDDEN
has "23 rollback tự chặn khi có dữ liệu" "$(Q -1 -f "$ROOT/db/music_arrangement_v1_rollback.sql" 2>&1 || true)" "đã có bản phối"
Q -1 -f "$ROOT/db/music_arrangement_v1_setup.sql" >/dev/null && [ "$(Q -c "select count(*) from public.music_arrangement_versions")" = 4 ] && ok "24 setup chạy lại, dữ liệu nguyên" || bad "24 chạy lại"
grep -q "'music_arrangements', 'music_arrangement_versions'" "$ROOT/db/rls_setup.sql" && ok "25 rls_setup bỏ qua bảng mới" || bad "25 rls_setup"
# Rollback trên nền rỗng: gỡ sạch, thư viện MBO 01 còn nguyên.
"$PGBIN/pg_ctl" -D "$TMP/data" -m immediate stop >/dev/null; rm -rf "$TMP/data"
bash "$ROOT/scripts/music-arrangement-stack.sh" build "$TMP/data" "$SOCK" "$PORT" >/dev/null
Q -1 -f "$ROOT/db/music_arrangement_v1_rollback.sql" >/dev/null
[ "$(Q -c "select (select count(*) from pg_proc where proname like 'music\_arr\_%') + (select count(*) from pg_class where relname like 'music\_arrangement%')")" = 0 ] && ok "26 rollback gỡ sạch" || bad "26 còn sót"
[ "$(Q -c "select count(*) from pg_proc where proname='music_work_search'")" = 1 ] && ok "27 thư viện MBO 01 còn nguyên" || bad "27"
echo "== $N đạt, FAIL=$FAIL"; exit $FAIL
