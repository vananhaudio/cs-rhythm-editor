#!/usr/bin/env bash
# Test music_xml_variant_v1 trên cluster PostgreSQL TẠM, tự xoá khi xong. KHÔNG kết nối production.
set -euo pipefail
export LC_ALL=C LANG=C
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PGBIN="${PGBIN:-/opt/homebrew/opt/postgresql@17/bin}"
TMP="$(mktemp -d "${TMPDIR:-/tmp}/mcbt.XXXXXX")"; SOCK="$(mktemp -d /tmp/mcbt.XXXXXX)"; PORT=$((55700 + RANDOM % 90))
cleanup() { "$PGBIN/pg_ctl" -D "$TMP/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$TMP" "$SOCK"; }
trap cleanup EXIT
bash "$ROOT/scripts/music-arrangement-stack.sh" build "$TMP/data" "$SOCK" "$PORT" >/dev/null
Q() { PGOPTIONS="-c client_min_messages=warning" "$PGBIN/psql" -X -q -h "$SOCK" -p "$PORT" -U postgres -d postgres -v ON_ERROR_STOP=1 -tA "$@"; }
T=dddddddd-0000-4000-8000-00000000000d   # giáo viên
A=aaaaaaaa-0000-4000-8000-00000000000a   # học sinh
as() { Q -c "set role authenticated" -c "set request.jwt.claims = '{\"sub\":\"$1\"}'" -c "$2" 2>&1; }
FAIL=0; N=0
ok() { N=$((N+1)); echo "PASS $*"; }; bad() { FAIL=1; echo "FAIL $*"; }
has() { case "$2" in *"$3"*) ok "$1";; *) bad "$1 — nhận: ${2:0:300}";; esac; }
eq() { [ "$2" = "$3" ] && ok "$1" || bad "$1 — nhận: $2, chờ: $3"; }
get() { echo "$1" | sed -n "s/.*\"$2\": *\"\([0-9a-f-]*\)\".*/\1/p"; }
XML='<?xml version="1.0"?><score-partwise><work><work-title>A</work-title></work></score-partwise>'
XML2='<?xml version="1.0"?><score-partwise><work><work-title>A 130</work-title></work></score-partwise>'
XML3='<?xml version="1.0"?><score-partwise><work><work-title>A 65</work-title></work></score-partwise>'
P='{"huong":"giu","tempo":130}'
X=$(Q -c "insert into public.musicxml_library (title, composer, original_filename, musicxml_text, content_hash, size_bytes, created_by) values ('A','Tg','a.xml','$XML', encode(sha256(convert_to('$XML','UTF8')),'hex'), ${#XML}, '$T') returning id")
W=$(get "$(as $T "select public.music_work_create('Tác phẩm A')")" work_id)
as $T "select public.music_link('$W','musicxml','$X')" >/dev/null
V=$(Q -c "select version_id from public.music_xml_current where musicxml_id='$X'")
BEFORE=$(Q -c "select row_to_json(l) from public.musicxml_library l where id='$X'")
WORKS=$(Q -c "select count(*) from public.music_works")
mk() { as "$1" "select public.music_xml_variant_create('$2','$3','$4','$5')"; }

has "1 học sinh bị từ chối" "$(mk $A $V 'A 130' "$XML2" "$P")" MUSIC_FORBIDDEN
has "2 thông số sai bị từ chối" "$(mk $T $V 'A 130' "$XML2" '{"huong":"x","tempo":130}')" MUSIC_INVALID
has "3 tempo ngoài khoảng bị từ chối" "$(mk $T $V 'A 130' "$XML2" '{"huong":"giu","tempo":900}')" MUSIC_INVALID
has "4 giống hệt nguồn bị từ chối" "$(mk $T $V 'A 130' "$XML" "$P")" MUSIC_INVALID
R=$(mk $T $V 'A 130' "$XML2" "$P"); has "5 tạo bản chuẩn hóa" "$R" '"created": true'
N2=$(get "$R" musicxml_id); eq "6 cùng tác phẩm" "$(get "$R" work_id)" "$W"
eq "7 không tạo tác phẩm trùng" "$(Q -c "select count(*) from public.music_works")" "$WORKS"
eq "8 bản gốc không đổi" "$(Q -c "select row_to_json(l) from public.musicxml_library l where id='$X'")" "$BEFORE"
eq "9 bản gốc vẫn 1 phiên bản" "$(Q -c "select count(*) from public.music_xml_versions where musicxml_id='$X'")" 1
has "10 tác phẩm có 2 bản nhạc" "$(Q -c "select count(*) from public.music_work_items where work_id='$W' and musicxml_id is not null")" 2
L=$(as $T "select public.music_xml_variant_list('$W')"); has "11 nguồn gốc: phiên bản nguồn" "$L" "\"source_version_id\": \"$V\""; has "12 nguồn gốc: thông số" "$L" '"tempo": 130'
has "13 gửi lại không nhân đôi" "$(mk $T $V 'A 130 lần hai' "$XML2" "$P")" '"created": false'
eq "14 vẫn 2 bản nhạc" "$(Q -c "select count(*) from public.musicxml_library")" 2
has "15 bản phối tạo từ bản chuẩn hóa (MBO 02)" "$(as $T "select public.music_arr_create('$W','P1','{\"v\":1,\"id\":\"x\",\"source\":\"AA==\",\"current\":\"AA==\",\"name\":\"a\",\"past\":[],\"future\":[]}','$(printf '%s' '{"v":1,"id":"x","source":"AA==","current":"AA==","name":"a","past":[],"future":[]}' | shasum -a 256 | cut -d' ' -f1)','key-bt-0001',(select version_id from public.music_xml_current where musicxml_id='$N2'))" 2>&1 || true)" '"created": true'
# Phạm vi xem: nguồn riêng tư của người khác thì bản chuẩn hóa cũng riêng tư.
ADM=$(Q -c "select id from public.app_users where role='admin' and status='active' limit 1")
Q -c "insert into public.music_product_access (musicxml_id, visibility, owner_id, set_by) values ('$X','private','$A','$A')" >/dev/null
R=$(mk ${ADM:-$T} $V 'A 65' "$XML3" '{"huong":"chia-doi","tempo":65}')
if [ -n "$ADM" ]; then
  N3=$(get "$R" musicxml_id); eq "16 chép đúng phạm vi xem" "$(Q -c "select visibility||' '||owner_id from public.music_product_access where musicxml_id='$N3'")" "private $A"
  eq "17 giáo viên không thấy bản chuẩn hóa của nguồn riêng tư" "$(as $T "select public.music_xml_variant_list('$W')" | grep -c "$N3" || true)" 0
else has "16 nguồn riêng tư: người không được xem bị từ chối" "$R" MUSIC_NOT_FOUND; fi
has "18 học sinh không đọc bảng" "$(as $A "select count(*) from public.music_xml_variants")" "permission denied"
eq "19 anon: 0 hàm" "$(Q -c "select count(*) from pg_proc p where p.proname like 'music\_xml\_variant%' and has_function_privilege('anon',p.oid,'execute')")" 0
Q -1 -f "$ROOT/db/music_xml_variant_v1_setup.sql" >/dev/null && ok "20 chạy lại được" || bad "20"
C=$(Q -c "select count(*) from public.musicxml_library")
Q -1 -f "$ROOT/db/music_xml_variant_v1_rollback.sql" >/dev/null
eq "21 rollback giữ bản nhạc và nguồn gốc" "$(Q -c "select count(*)||' '||(select count(*) from public.musicxml_library) from public.music_xml_variants")" "$( [ -n "$ADM" ] && echo 2 || echo 1 ) $C"
eq "22 rollback gỡ hàm" "$(Q -c "select count(*) from pg_proc where proname like 'music\_xml\_variant%'")" 0
echo "== $N đạt, FAIL=$FAIL"; exit $FAIL
