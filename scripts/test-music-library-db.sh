#!/usr/bin/env bash
# Test Thư viện theo tác phẩm (music_library_v1) trên cluster PostgreSQL 17 TẠM, tự xoá khi xong.
# KHÔNG kết nối production, chỉ dữ liệu giả.   bash scripts/test-music-library-db.sh
# Cần: postgresql@17 (Homebrew) và repo TeamLab (nguồn migration thật của kho MusicXML):
#   TEAMLAB=<đường dẫn> (mặc định: thư mục anh em Teamlab-master-library).
set -euo pipefail
export LC_ALL=C LANG=C
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TEAMLAB="${TEAMLAB:-$HOME/Projects/Teamlab-master-library}"
PGBIN="${PGBIN:-/opt/homebrew/opt/postgresql@17/bin}"
TMP="$(mktemp -d "${TMPDIR:-/tmp}/tvamusic.XXXXXX")"; PORT="${PORT:-$((55700 + RANDOM % 90))}"
SOCK="$(mktemp -d /tmp/tvam.XXXXXX)"
cleanup() { "$PGBIN/pg_ctl" -D "$TMP/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$TMP" "$SOCK"; }
trap cleanup EXIT
"$PGBIN/initdb" -D "$TMP/data" -U postgres --auth=trust --encoding=UTF8 --locale=C >/dev/null
"$PGBIN/pg_ctl" -D "$TMP/data" -o "-p $PORT -k $SOCK -c listen_addresses=''" -l "$TMP/pg.log" -w start >/dev/null || { cat "$TMP/pg.log"; exit 1; }
PG=(-h "$SOCK" -p "$PORT" -U postgres)
psqld() { local db=$1; shift; PGOPTIONS="-c client_min_messages=warning" "$PGBIN/psql" -X -q "${PG[@]}" -d "$db" -v ON_ERROR_STOP=1 "$@"; }
q() { psqld "$1" -tA -c "$2"; }
mig() { psqld "$1" -1 -f "$2" >/dev/null; }
FAIL=0; ok() { echo "PASS $*"; }; bad() { echo "FAIL $*"; FAIL=1; }
SETUP="$ROOT/db/music_library_v1_setup.sql"; ROLLBACK="$ROOT/db/music_library_v1_rollback.sql"

# Migration THẬT của kho MusicXML (TeamLab), đúng thứ tự.
TL_MIG=(20260924150000_add_master_musicxml_library 20261012300000_teamlab_library_editor_insert_phase1
  20261012300100_teamlab_library_editor_insert_phase2_policy 20261012400000_teamlab_library_editor_manage_phase1
  20261012400100_teamlab_library_editor_manage_phase2_policy 20261013300000_teamlab_library_band_owner
  20261016100000_teamlab_team_leader_library_contribute)
for m in "${TL_MIG[@]}"; do git -C "$TEAMLAB" show "origin/main:supabase/migrations/$m.sql" > "$TMP/$m.sql"; done

"$PGBIN/createdb" "${PG[@]}" base
for f in db/tests/local/social_fixture.sql db/package_student_identity_guard.sql db/community_setup.sql \
         db/tests/local/chord_library_fixture.sql db/nhipphach_capabilities_setup.sql db/tests/local/music_library_fixture.sql; do
  psqld base -f "$ROOT/$f" >/dev/null
done
psqld base -f "$ROOT/db/nhipphach_library_setup.sql" >/dev/null
for m in "${TL_MIG[@]}"; do psqld base -f "$TMP/$m.sql" >/dev/null; done
# v1_setup đã gồm 1.1–1.4; thứ tự như scripts/test-chord-band-owner.sh.
for f in v1_setup v1_3_extractions_setup v1_5_editor_publish_setup v1_6_editor_anchors_setup v1_7_band_owner_setup; do
  mig base "$ROOT/db/chord_library_$f.sql"
done
# Chỉ trích NGUYÊN VĂN 3 hàm hợp âm của chord_share_v1 (cả tệp đòi nền tin nhắn LIVE).
for fn in chord_share_ok chord_share_card social_share_chord_sheet; do
  awk -v f="create or replace function public.$fn(" 'index($0,f)==1{p=1} p{print} p&&/^(end )?\$\$;/{exit}' "$ROOT/db/chord_share_v1_setup.sql"
done > "$TMP/share.sql"
mig base "$TMP/share.sql"
psqld base -c "create function public.is_class_member() returns boolean language sql stable as 'select auth.uid() is not null'" >/dev/null 2>&1 || true
mig base "$ROOT/db/chord_video_export_v1_setup.sql"

# Dữ liệu "cũ" có trước migration.
psqld base >/dev/null <<'SQL'
insert into public.musicxml_library (title, composer, original_filename, musicxml_text, content_hash, size_bytes, created_by)
select d.title, d.composer, d.f, x.xml, encode(sha256(convert_to(x.xml,'UTF8')),'hex'), octet_length(x.xml), 'dddddddd-0000-4000-8000-00000000000d'
from (values ('L1','Thành Phố Buồn','Lam Phương','1.xml'), ('L2','Thành Phố Buồn mới từ MC','Lam Phương','2.xml'),
             ('L3','Master E2E Test',null,'3.xml'), ('L4','Cây Đàn Đại Đội 3','Trần Vinh Quang','4.xml')) d(k,title,composer,f)
cross join lateral (select '<?xml version="1.0"?><score-partwise><work><work-title>' || d.k || '</work-title></work></score-partwise>' as xml) x;
SQL

# Dấu vân tay mọi thứ CÓ SẴN (không tính object music_*).
FP_DATA="select md5(coalesce((select string_agg(to_jsonb(l)::text,'|' order by id) from public.musicxml_library l),'')
  || coalesce((select string_agg(to_jsonb(s)::text,'|' order by id) from public.chord_sheets s),'')
  || coalesce((select string_agg(to_jsonb(v)::text,'|' order by id) from public.chord_sheet_versions v),''))"
PATCHED="'chord_sheet_search','chord_sheet_get','chord_sheet_contribute','chord_sheet_approve','chord_sheet_reject','chord_sheet_archive','chord_sheet_update_info','chordlib_can_anchors','chord_extraction_begin','chord_extraction_list','chord_extraction_get','chord_share_ok','social_share_chord_sheet','chord_video_export_eval'"
FP_FN="select md5(string_agg(p.oid::regprocedure::text || md5(p.prosrc) || coalesce(p.proacl::text,'') || p.prosecdef::text || coalesce(p.proconfig::text,''), ',' order by p.oid::regprocedure::text)) from pg_proc p where p.pronamespace='public'::regnamespace and p.proname in ($PATCHED)"
FP_OBJ="select md5(
  coalesce((select string_agg(p.oid::regprocedure::text || md5(p.prosrc) || coalesce(p.proacl::text,''), ',' order by p.oid::regprocedure::text)
     from pg_proc p where p.pronamespace in ('public'::regnamespace,'storage'::regnamespace)
      and p.proname not like 'music\_%' and p.proname <> 'my_music_caps'
      and p.proname not in ($PATCHED)),'')
  || coalesce((select string_agg(tablename||policyname||cmd||permissive||roles::text||coalesce(qual,'')||coalesce(with_check,''), ',' order by tablename,policyname)
     from pg_policies where policyname not like 'music\_access%'),'')
  || coalesce((select string_agg(c.relname||tg.tgname||md5(pg_get_triggerdef(tg.oid)), ',' order by c.relname,tg.tgname)
     from pg_trigger tg join pg_class c on c.oid=tg.tgrelid where not tg.tgisinternal and tg.tgname not like 'music\_%' and c.relname not like 'music\_%'),'')
  || coalesce((select string_agg(c.relname||coalesce(c.relacl::text,'')||c.relrowsecurity::text, ',' order by c.relname)
     from pg_class c where c.relnamespace='public'::regnamespace and c.relkind='r' and c.relname not like 'music\_%'),'')
  || coalesce((select string_agg(table_name||column_name||data_type, ',' order by table_name,column_name)
     from information_schema.columns where table_schema='public' and table_name not like 'music\_%'),''))"
# API cũ: kết quả RPC/SELECT mà app đã phát hành dùng.
OLD_API="set role authenticated; select set_config('request.jwt.claim.sub','aaaaaaaa-0000-4000-8000-00000000000a',false);
  select md5(public.chord_sheet_search('')::text || (select string_agg(concat_ws('|',id,title,composer,original_filename,content_hash,size_bytes,band_id,archived_at,musicxml_text), ',' order by id) from public.musicxml_library))"
D0=$(q base "$FP_DATA"); O0=$(q base "$FP_OBJ"); F0=$(q base "$FP_FN"); A0=$(q base "$OLD_API" | tail -1)

"$PGBIN/createdb" "${PG[@]}" -T base main
# preflight trên nền cũ, postflight sau migration (chính hai tệp sẽ dùng cho production).
psqld base -tA -f "$ROOT/db/music_library_v1_preflight.sql" | grep '^check' | grep -q '|f|' && bad "preflight có mục đỏ" || ok "preflight đạt trên nền chưa cài"
cat "$SETUP" > /dev/null; mig main "$SETUP" && mig main "$ROOT/db/music_library_v1_policies.sql" && ok "13. migration lần 1" || bad "migration lần 1"
C1=$(q main "select (select count(*) from public.music_xml_versions)||'/'||(select count(*) from public.music_xml_current)||'/'||(select count(*) from public.music_events)||'/'||(select count(*) from public.tool_capabilities where tool_id='music_library')")
mig main "$SETUP" && mig main "$ROOT/db/music_library_v1_policies.sql" && mig main "$SETUP" && mig main "$ROOT/db/music_library_v1_policies.sql" && ok "13. migration lần 2, 3 chạy lại an toàn" || bad "migration chạy lại"
C2=$(q main "select (select count(*) from public.music_xml_versions)||'/'||(select count(*) from public.music_xml_current)||'/'||(select count(*) from public.music_events)||'/'||(select count(*) from public.tool_capabilities where tool_id='music_library')")
[ "$C1" = "$C2" ] && [ "${C1%%/*}" = 4 ] && ok "13. không tạo dữ liệu trùng ($C2)" || bad "trùng dữ liệu: $C1 → $C2"
PF=$(psqld main -tA -f "$ROOT/db/music_library_v1_postflight.sql"); [ "$(echo "$PF" | grep -c '|t$')" = 9 ] && ok "postflight đạt 9/9" || bad "postflight: $PF"
[ "$(q main "select count(*) from public.music_works")" = 0 ] && ok "migration không tự tạo/gộp tác phẩm" || bad "tự tạo tác phẩm"
[ "$(q main "select count(*) from public.music_function_patches")" = 14 ] && ok "chèn lớp chặn đúng 14 hàm hợp âm (md5 khớp production)" || bad "số hàm vá: $(q main "select string_agg(signature, ' ') from public.music_function_patches")"
[ "$(q main "$FP_DATA")" = "$D0" ] && ok "12. dữ liệu kho MusicXML + hợp âm không đổi một byte" || bad "dữ liệu gốc đổi"
[ "$(q main "$FP_OBJ")" = "$O0" ] && ok "11. hàm, policy, trigger, quyền, cột sẵn có không đổi (chỉ THÊM)" || bad "object sẵn có bị đổi"
[ "$(q main "$OLD_API" | tail -1)" = "$A0" ] && ok "11. API cũ trả đúng như trước (chord_sheet_search + select kho)" || bad "API cũ đổi"
[ "$(q main "select count(*) from public.music_xml_current c join public.music_xml_versions v on v.id=c.version_id join public.musicxml_library l on l.id=c.musicxml_id where v.musicxml_text=l.musicxml_text and v.content_hash=l.content_hash and encode(sha256(convert_to(v.musicxml_text,'UTF8')),'hex')=v.content_hash")" = 4 ] \
  && ok "12. phiên bản 1 = nội dung kho, băm khớp" || bad "backfill lệch"
[ "$(q main "select count(*) from pg_proc p where (p.proname like 'music\_%' or p.proname='my_music_caps') and has_function_privilege('anon',p.oid,'execute')")" = 0 ] \
  && ok "9. anon: 0 hàm music_*" || bad "anon gọi được hàm"
[ "$(q main "select count(*) from information_schema.role_table_grants where table_name like 'music\_%' and grantee in ('anon','authenticated','PUBLIC')")" = 0 ] \
  && ok "9. anon/authenticated: 0 quyền trên bảng music_*" || bad "còn quyền bảng"

"$PGBIN/createdb" "${PG[@]}" -T main suite
psqld suite >/dev/null <<'SQL'
create table public.t_ids as select original_filename, id from public.musicxml_library;
SQL
{ echo '\set ON_ERROR_STOP on'; sed -n '1,/^-- Sản phẩm sẵn có/p' "$ROOT/db/tests/music_library_v1_test.sql"
  echo "insert into t.v select 'L' || left(original_filename,1), id::text from public.t_ids;"
  sed -n '/^-- Sản phẩm sẵn có/,$p' "$ROOT/db/tests/music_library_v1_test.sql"; } > "$TMP/suite.sql"
psqld suite -f "$TMP/suite.sql" >/dev/null || bad "bộ test SQL dừng giữa chừng"
psqld suite -tA -c "select case when ok then 'PASS' else 'FAIL' end || ' ' || msg from t.res order by n" | tee "$TMP/res.txt"
grep -q '^FAIL' "$TMP/res.txt" && FAIL=1
echo "→ $(grep -c '^PASS' "$TMP/res.txt") PASS / $(grep -c '^FAIL' "$TMP/res.txt" || true) FAIL trong bộ SQL"

echo "── 8. Đồng thời: hai phiên cùng phát hành từ một bản nền"
"$PGBIN/createdb" "${PG[@]}" -T main race
BASE=$(q race "select c.musicxml_id||' '||c.version_id from public.music_xml_current c limit 1"); read -r MID VID <<<"$BASE"
pub() { psqld race -tA <<SQL >"$TMP/race$1.log" 2>&1 || true
set role authenticated; select set_config('request.jwt.claim.sub','dddddddd-0000-4000-8000-00000000000d',false);
begin; select public.music_xml_publish('$MID','$VID','<score-partwise>r$1</score-partwise>'); select pg_sleep(0.7); commit;
SQL
}
pub 1 & pub 2 & wait
[ "$(q race "select count(*) from public.music_xml_versions where musicxml_id='$MID'")" = 2 ] \
  && [ "$(grep -l MUSIC_VERSION_CONFLICT "$TMP"/race*.log | wc -l | tr -d ' ')" = 1 ] \
  && ok "8. đúng một phiên thắng, phiên kia báo xung đột" || { bad "đua phát hành"; cat "$TMP"/race*.log; }

echo "── 8b. Phát hành phiên bản mới không đụng dữ liệu nào ngoài bản nhạc đó (nơi đã chép bản cũ giữ nguyên bản chép)"
"$PGBIN/createdb" "${PG[@]}" -T main iso
psqld iso >/dev/null <<'SQL'
create function public.zz_fp(skip uuid) returns text language plpgsql as $$
declare t record; h text; acc text := '';
begin
  for t in select schemaname s, tablename n from pg_tables where schemaname not in ('pg_catalog','information_schema')
      and tablename not in ('music_xml_versions','music_xml_current','music_events','musicxml_library') order by 1,2 loop
    execute format('select coalesce(md5(string_agg(x::text, %L order by x::text)), %L) from %I.%I x', '|', '', t.s, t.n) into h;
    acc := acc || t.s || '.' || t.n || '=' || h || ';';
  end loop;
  select md5(coalesce(string_agg(l::text, '|' order by l.id), '')) into h from public.musicxml_library l where l.id <> skip;
  return md5(acc || h);
end $$;
SQL
read -r MID VID <<<"$(q iso "select c.musicxml_id||' '||c.version_id from public.music_xml_current c limit 1")"
META="select title||coalesce(composer,'')||coalesce(band_id::text,'') from public.musicxml_library where id='$MID'"
I0=$(q iso "select public.zz_fp('$MID')"); M0=$(q iso "$META")
psqld iso >/dev/null <<SQL
set role authenticated; select set_config('request.jwt.claim.sub','dddddddd-0000-4000-8000-00000000000d',false);
select public.music_xml_publish('$MID','$VID','<score-partwise>moi</score-partwise>');
SQL
[ "$(q iso "select musicxml_text from public.musicxml_library where id='$MID'")" = '<score-partwise>moi</score-partwise>' ] \
  && [ "$(q iso "select public.zz_fp('$MID')")" = "$I0" ] && [ "$(q iso "$META")" = "$M0" ] \
  && [ "$(q iso "select count(*) from public.music_xml_versions where id='$VID'")" = 1 ] \
  && ok "8b. chỉ nội dung đúng bản nhạc đổi; mọi bảng/dòng khác nguyên vẹn, bản cũ còn" || bad "phát hành đụng dữ liệu khác"

echo "── rls_setup.sql chạy lại (chỉ trên cluster thử)"
"$PGBIN/createdb" "${PG[@]}" -T main rlsdb
P0=$(q rlsdb "select md5(string_agg(tablename||policyname||permissive||coalesce(qual,''), ',' order by tablename,policyname)) from pg_policies where tablename='musicxml_library' or tablename like 'music\_%'")
psqld rlsdb -f "$ROOT/db/rls_setup.sql" >/dev/null
[ "$(q rlsdb "select md5(string_agg(tablename||policyname||permissive||coalesce(qual,''), ',' order by tablename,policyname)) from pg_policies where tablename='musicxml_library' or tablename like 'music\_%'")" = "$P0" ] \
  && ok "rls_setup không đụng policy kho MusicXML / bảng music_*" || bad "rls_setup đổi policy"

echo "── 14. Sao lưu → khôi phục"
"$PGBIN/pg_dump" "${PG[@]}" -Fc -f "$TMP/bk.dump" suite
"$PGBIN/createdb" "${PG[@]}" restored
"$PGBIN/pg_restore" "${PG[@]}" -d restored --exit-on-error "$TMP/bk.dump" && ok "14. khôi phục chạy sạch" || bad "khôi phục lỗi"
FP_ALL="select md5(concat(
  (select string_agg(to_jsonb(x)::text,'|' order by id) from public.musicxml_library x),
  (select string_agg(to_jsonb(x)::text,'|' order by id) from public.music_works x),
  (select string_agg(to_jsonb(x)::text,'|' order by id) from public.music_work_items x),
  (select string_agg(to_jsonb(x)::text,'|' order by id) from public.music_xml_versions x),
  (select string_agg(to_jsonb(x)::text,'|' order by musicxml_id) from public.music_xml_current x),
  (select string_agg(to_jsonb(x)::text,'|' order by id) from public.music_events x),
  (select string_agg(to_jsonb(x)::text,'|' order by musicxml_id) from public.music_product_access x),
  (select string_agg(tablename||policyname||coalesce(qual,''),',' order by tablename,policyname) from pg_policies),
  (select string_agg(tgname,',' order by tgname) from pg_trigger where not tgisinternal)))"
[ "$(q suite "$FP_ALL")" = "$(q restored "$FP_ALL")" ] && ok "14. bản khôi phục khớp: dữ liệu, policy, trigger" || bad "khôi phục lệch"
ERR=$(psqld restored -c "update public.musicxml_library set musicxml_text='<a/>', size_bytes=4" 2>&1 || true)
echo "$ERR" | grep -q MUSIC_XML_LOCKED && ok "14. khoá nội dung còn hiệu lực sau khôi phục" || bad "mất khoá sau khôi phục"

echo "── Rollback"
"$PGBIN/createdb" "${PG[@]}" -T suite rbfull
OUT=$(psqld rbfull -1 -f "$ROOT/db/music_library_v1_rollback_policies.sql" 2>&1 || true); echo "$OUT" | grep -q 'CHẶN' && ok "rollback CHẶN khi còn sản phẩm giới hạn" || bad "rollback không chặn (giới hạn)"
psqld rbfull -c "delete from public.music_product_access" >/dev/null
OUT=$(psqld rbfull -1 -f "$ROOT/db/music_library_v1_rollback_policies.sql" 2>&1 || true); echo "$OUT" | grep -q 'CHẶN' && ok "rollback CHẶN khi có dữ liệu người tạo" || bad "rollback không chặn (dữ liệu)"
mig main "$ROOT/db/music_library_v1_rollback_policies.sql" && mig main "$ROLLBACK" && ok "rollback khi chưa có dữ liệu người tạo" || bad "rollback"
echo "   (sau rollback: hàm $([ "$(q main "$FP_FN")" = "$F0" ] && echo khớp || echo LỆCH) · object $([ "$(q main "$FP_OBJ")" = "$O0" ] && echo khớp || echo LỆCH))"
[ "$(q main "$FP_FN")" = "$F0" ] && [ "$(q main "$FP_OBJ")" = "$O0" ] && ok "rollback trả nguyên văn hàm hợp âm, quyền, policy như trước cài" || bad "rollback không trả nguyên trạng"
[ "$(q main "$FP_DATA")" = "$D0" ] && [ "$(q main "select count(*) from pg_proc where proname like 'music\_%'")" = 0 ] \
  && [ "$(q main "select count(*) from pg_trigger where tgrelid='public.musicxml_library'::regclass and tgname like 'music\_%'")" = 0 ] \
  && ok "sau rollback: dữ liệu nguyên, không còn object music_*" || bad "rollback sót"
mig main "$ROOT/db/music_library_v1_rollback_policies.sql" && mig main "$ROLLBACK" && ok "rollback chạy lại an toàn" || bad "rollback lần 2"
mig main "$SETUP" && mig main "$ROOT/db/music_library_v1_policies.sql" && ok "cài lại sau rollback" || bad "cài lại"

echo "== $([ $FAIL = 0 ] && echo ALL PASS || echo HAS FAILURES)"
exit $FAIL
