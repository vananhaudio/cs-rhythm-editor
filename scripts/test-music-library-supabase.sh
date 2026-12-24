#!/usr/bin/env bash
# Kiểm music_library_v1 trên SUPABASE LOCAL (auth/storage/vai/PostgREST thật). Cần một stack MỚI đang chạy:
#   supabase init && supabase start      (cổng DB đặt bằng DB_PORT, mặc định 57322)
#   SB_DIR=<thư mục stack> bash scripts/test-music-library-supabase.sh
# Chạy lại: supabase db reset --no-seed rồi chạy lại. CHỈ kết nối 127.0.0.1. Dữ liệu giả.
set -euo pipefail
export LC_ALL=en_US.UTF-8
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TEAMLAB="${TEAMLAB:-$HOME/Projects/Teamlab-master-library}"
SB_DIR="${SB_DIR:?thư mục chứa supabase/config.toml của stack thử}"
DB="postgresql://postgres:postgres@127.0.0.1:${DB_PORT:-57322}/postgres"
PGBIN="${PGBIN:-/opt/homebrew/opt/postgresql@17/bin}"
TMP="$(mktemp -d "${TMPDIR:-/tmp}/tvasb.XXXXXX")"; trap 'rm -rf "$TMP"' EXIT
psqld() { PGOPTIONS="-c client_min_messages=warning" "$PGBIN/psql" -X -q "$DB" -v ON_ERROR_STOP=1 "$@"; }
q() { psqld -tA -c "$1"; }
mig() { psqld -1 -f "$1" >/dev/null; }
FAIL=0; ok() { echo "PASS $*"; }; bad() { echo "FAIL $*"; FAIL=1; }
SETUP="$ROOT/db/music_library_v1_setup.sql"
[ "$(q "select to_regclass('public.app_users') is null")" = t ] || { echo "Stack không trống — chạy: supabase db reset --no-seed"; exit 2; }
echo "Supabase Postgres $(q "show server_version") · vai $(q "select current_user") · superuser=$(q "select rolsuper from pg_roles where rolname=current_user")"

# Fixture: bỏ phần giả lập mà Supabase đã có thật (auth, vai, storage).
python3 - "$ROOT" "$TMP" <<'PY'
import sys, re
root, tmp = sys.argv[1], sys.argv[2]
def cut(s, a, b):
    i = s.index(a); j = s.index(b, i) + len(b); return s[:i] + s[j:]
s = open(f'{root}/db/tests/local/social_fixture.sql').read()
s = cut(s, 'create schema auth;', 'grant execute on function auth.jwt(), auth.role() to anon, authenticated;')
open(f'{tmp}/social.sql', 'w').write(s)
c = open(f'{root}/db/tests/local/chord_library_fixture.sql').read()
c = cut(c, 'create role service_role nologin bypassrls;', 'grant usage on schema public to service_role;')
c = cut(c, '-- Storage như Supabase:', 'grant execute on function storage.foldername(text) to anon, authenticated;')
c = cut(c, '-- Kho MusicXML thế thân', "repeat('a', 64), 17);")
open(f'{tmp}/chord.sql', 'w').write(c)
m = open(f'{root}/db/tests/local/music_library_fixture.sql').read().replace('drop table public.musicxml_library;', '')
open(f'{tmp}/music.sql', 'w').write(m)
PY
for f in "$TMP/social.sql" "$ROOT/db/package_student_identity_guard.sql" "$ROOT/db/community_setup.sql" "$TMP/chord.sql" \
         "$ROOT/db/nhipphach_capabilities_setup.sql" "$TMP/music.sql" "$ROOT/db/nhipphach_library_setup.sql"; do mig "$f"; done
for m in 20260924150000_add_master_musicxml_library 20261012300000_teamlab_library_editor_insert_phase1 \
  20261012300100_teamlab_library_editor_insert_phase2_policy 20261012400000_teamlab_library_editor_manage_phase1 \
  20261012400100_teamlab_library_editor_manage_phase2_policy 20261013300000_teamlab_library_band_owner \
  20261016100000_teamlab_team_leader_library_contribute; do
  git -C "$TEAMLAB" show "origin/main:supabase/migrations/$m.sql" > "$TMP/$m.sql"; psqld -f "$TMP/$m.sql" >/dev/null
done
for f in v1_setup v1_3_extractions_setup v1_5_editor_publish_setup v1_6_editor_anchors_setup v1_7_band_owner_setup; do mig "$ROOT/db/chord_library_$f.sql"; done
for fn in chord_share_ok chord_share_card social_share_chord_sheet; do
  awk -v f="create or replace function public.$fn(" 'index($0,f)==1{p=1} p{print} p&&/^(end )?\$\$;/{exit}' "$ROOT/db/chord_share_v1_setup.sql"
done > "$TMP/share.sql"; mig "$TMP/share.sql"
q "create function public.is_class_member() returns boolean language sql stable as 'select auth.uid() is not null'" >/dev/null 2>&1 || true
mig "$ROOT/db/chord_video_export_v1_setup.sql"
q "create table if not exists public.class_posts (id uuid primary key default gen_random_uuid(), author_user_id uuid, type text, audience text, body text, tool_share jsonb, created_at timestamptz default now())" >/dev/null

psqld >/dev/null <<'SQL'
insert into public.musicxml_library (title, composer, original_filename, musicxml_text, content_hash, size_bytes, created_by)
select d.title, d.composer, d.f, x.xml, encode(sha256(convert_to(x.xml,'UTF8')),'hex'), octet_length(x.xml), 'dddddddd-0000-4000-8000-00000000000d'
from (values ('L1','Thành Phố Buồn','Lam Phương','1.xml'), ('L2','Thành Phố Buồn mới từ MC','Lam Phương','2.xml'),
             ('L3','Master E2E Test',null,'3.xml'), ('L4','Cây Đàn Đại Đội 3','Trần Vinh Quang','4.xml')) d(k,title,composer,f)
cross join lateral (select '<?xml version="1.0"?><score-partwise><work><work-title>' || d.k || '</work-title></work></score-partwise>' as xml) x;
create table public.t_ids as select original_filename, id from public.musicxml_library;
SQL

FP_DATA="select md5(coalesce((select string_agg(to_jsonb(l)::text,'|' order by id) from public.musicxml_library l),'')
  || coalesce((select string_agg(to_jsonb(s)::text,'|' order by id) from public.chord_sheets s),'')
  || coalesce((select string_agg(to_jsonb(v)::text,'|' order by id) from public.chord_sheet_versions v),''))"
FP_POL="select md5(string_agg(schemaname||tablename||policyname||permissive||coalesce(qual,'')||coalesce(with_check,''), ',' order by schemaname,tablename,policyname))
  from pg_policies where policyname not like 'music\_access%' and tablename not like 'music\_%'"
FP_FN="select md5(string_agg(p.oid::regprocedure::text || md5(p.prosrc) || coalesce(p.proacl::text,''), ',' order by p.oid::regprocedure::text))
  from pg_proc p where p.pronamespace='public'::regnamespace and p.proname not like 'music\_%' and p.proname <> 'my_music_caps'"
D0=$(q "$FP_DATA"); P0=$(q "$FP_POL"); F0=$(q "$FP_FN")

psqld -tA -f "$ROOT/db/music_library_v1_preflight.sql" | grep '^check' | grep -q '|f|' && bad "preflight có mục đỏ" || ok "preflight đạt"
psqld -tA -f "$ROOT/db/music_library_v1_backup.sql" > "$TMP/backup.jsonl"
mig "$SETUP" && mig "$ROOT/db/music_library_v1_policies.sql" && ok "migration chạy được bằng vai postgres của Supabase (không superuser)"
mig "$SETUP" && mig "$ROOT/db/music_library_v1_policies.sql" && ok "chạy lại an toàn"
PF=$(psqld -tA -f "$ROOT/db/music_library_v1_postflight.sql"); [ "$(echo "$PF" | grep -c '|t$')" = 9 ] && ok "postflight 9/9" || bad "postflight: $PF"
[ "$(q "$FP_DATA")" = "$D0" ] && ok "dữ liệu kho không đổi" || bad "dữ liệu đổi"

echo "── HTTP: đăng nhập thật (Auth) + PostgREST + Storage"
( cd "$SB_DIR" && supabase status -o env 2>/dev/null ) > "$TMP/env"
python3 "$ROOT/db/tests/music_library_supabase_http.py" "$TMP/env" "$DB" "$PGBIN/psql" | tee "$TMP/http.txt" || FAIL=1
grep -q '^FAIL' "$TMP/http.txt" && FAIL=1

echo "── Sao lưu → sự cố → rollback → khôi phục"
psqld -1 -c "delete from public.music_product_access" -f "$ROOT/db/music_library_v1_rollback_policies.sql" -f "$ROOT/db/music_library_v1_rollback.sql" >/dev/null 2>&1 && bad "rollback lẽ ra chặn (đã có dữ liệu người tạo)" || ok "rollback CHẶN khi có dữ liệu người tạo"
psqld -1 -c "delete from public.music_product_access" -c "set music.rollback_force = 'yes'" -f "$ROOT/db/music_library_v1_rollback_policies.sql" -f "$ROOT/db/music_library_v1_rollback.sql" >/dev/null && ok "rollback có chủ đích" || bad "rollback"
[ "$(q "$FP_FN")" = "$F0" ] && [ "$(q "$FP_POL")" = "$P0" ] && ok "hàm + policy trở lại đúng như trước cài" || bad "rollback không trả nguyên trạng (hàm $([ "$(q "$FP_FN")" = "$F0" ] && echo khớp || echo lệch), policy $([ "$(q "$FP_POL")" = "$P0" ] && echo khớp || echo lệch))"
# Sự cố giả: đổi tên, mất một bài hợp âm và nội dung bản nhạc bị ghi hỏng; dọn dữ liệu phát sinh từ bộ test.
psqld >/dev/null <<'SQL'
set session_replication_role = replica;
update public.musicxml_library set title = 'HỎNG', musicxml_text = '<a/>', size_bytes = 4 where id in (select id from public.t_ids);
delete from public.chord_sheets;
delete from public.chord_sheet_versions;
delete from public.musicxml_library where id not in (select id from public.t_ids);
delete from public.musicxml_library where original_filename = '4.xml';
SQL
[ "$(q "$FP_DATA")" != "$D0" ] || bad "sự cố giả không có tác dụng"
python3 "$ROOT/scripts/music-library-restore-sql.py" "$TMP/backup.jsonl" > "$TMP/restore.sql" && mig "$TMP/restore.sql" && ok "chạy được SQL khôi phục" || bad "khôi phục lỗi"
[ "$(q "$FP_DATA")" = "$D0" ] && ok "dữ liệu khớp từng byte với trước migration" || bad "khôi phục lệch"
mig "$SETUP" && mig "$ROOT/db/music_library_v1_policies.sql" && ok "cài lại sau khôi phục" || bad "cài lại"

echo "── Bộ nghiệp vụ SQL trên Supabase"
psqld -c "drop table public.t_ids" >/dev/null
psqld >/dev/null <<'SQL'
create table public.t_ids as select original_filename, id from public.musicxml_library where original_filename in ('1.xml','2.xml','3.xml','4.xml');
SQL
T="$ROOT/db/tests/music_library_v1_test.sql"
{ echo '\set ON_ERROR_STOP on'; sed -n '1,/^-- Sản phẩm sẵn có/p' "$T"; echo "insert into t.v select 'L' || left(original_filename,1), id::text from public.t_ids;"; sed -n '/^-- Sản phẩm sẵn có/,$p' "$T"; } > "$TMP/suite.sql"
psqld -f "$TMP/suite.sql" >/dev/null || bad "bộ SQL dừng giữa chừng"
psqld -tA -c "select case when ok then 'PASS' else 'FAIL' end || ' ' || msg from t.res order by n" > "$TMP/res.txt"
grep '^FAIL' "$TMP/res.txt" && FAIL=1 || true
echo "→ $(grep -c '^PASS' "$TMP/res.txt") PASS / $(grep -c '^FAIL' "$TMP/res.txt" || true) FAIL trong bộ SQL"
echo "== $([ $FAIL = 0 ] && echo ALL PASS || echo HAS FAILURES)"; exit $FAIL
