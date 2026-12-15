#!/usr/bin/env bash
# Test TÍCH HỢP ba đợt Nộp bài (đợt 1 thi nhiều lượt + đợt 2 ảnh/ghi âm + đợt 3 chấm tiêu chí) trên MỘT cluster PostgreSQL 17 TẠM. KHÔNG production.
#   bash scripts/test-submission-media-db.sh
set -euo pipefail
export LC_ALL=C LANG=C
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PGBIN="${PGBIN:-/opt/homebrew/opt/postgresql@17/bin}"
TMP="$(mktemp -d "${TMPDIR:-/tmp}/tvaint.XXXXXX")"
PORT="${PORT:-$((56000 + RANDOM % 400))}"
cleanup() { "$PGBIN/pg_ctl" -D "$TMP/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$TMP"; }
trap cleanup EXIT
"$PGBIN/initdb" -D "$TMP/data" -U postgres --auth=trust --encoding=UTF8 --locale=C >/dev/null
"$PGBIN/pg_ctl" -D "$TMP/data" -o "-p $PORT -k $TMP -c listen_addresses=''" -l "$TMP/pg.log" -w start >/dev/null || { cat "$TMP/pg.log"; exit 1; }
psqld() { local db=$1; shift; PGOPTIONS="-c client_min_messages=warning" "$PGBIN/psql" -X -q -h "$TMP" -p "$PORT" -U postgres -d "$db" -v ON_ERROR_STOP=1 "$@"; }
q() { psqld "$1" -tA -c "$2"; }
fail() { echo "FAIL: $*"; exit 1; }
ok() { echo "PASS: $*"; }
mig() { psqld "$1" -c "begin;" -f "$2" -c "commit;" >/dev/null; }

baseline() {
  local db=$1 fixture=$2
  "$PGBIN/createdb" -h "$TMP" -p "$PORT" -U postgres "$db"
  psqld "$db" -f "$fixture" >/dev/null
  for f in package_student_identity_guard community_setup group_code_setup class_social_posts_setup \
           class_social_learning_loop_setup profile_media_setup class_social_friends_wall_setup; do psqld "$db" -f "$ROOT/db/$f.sql" >/dev/null; done
  psqld "$db" -f "$ROOT/db/tests/local/learning_threads_fixture.sql" >/dev/null
}
base() {   # nền = production giả lập: Learning Thread + Lớp học + checkpoint V1 + Quiz V1 + Unlock policy + (stub) khoá buổi
  local fx="$TMP/fixture_noroles.sql"
  grep -v '^create role\|^grant anon, authenticated to authenticator' "$ROOT/db/tests/local/social_fixture.sql" > "$TMP/fixture_noroles.sql"
  [ -f "$TMP/.roles" ] || { fx="$ROOT/db/tests/local/social_fixture.sql"; touch "$TMP/.roles"; }
  baseline "$1" "$fx"
  for f in learning_threads_p1_setup learning_threads_p2_setup social_classes_v1_setup social_feed_v1_setup; do psqld "$1" -f "$ROOT/db/$f.sql" >/dev/null; done
  psqld "$1" -f "$ROOT/db/tests/local/class_checkpoints_fixture.sql" >/dev/null
  psqld "$1" -f "$ROOT/db/tests/local/class_checkpoints_fixture_data.sql" >/dev/null
  for f in class_checkpoints_v1_setup class_session_zero_intro quiz_checkpoint_v1_setup class_unlock_policy_v1_setup; do mig "$1" "$ROOT/db/$f.sql"; done
}
stub() {
  psqld "$1" >/dev/null <<'SQL'
create table if not exists tva_private.class_lesson_hold (session_id uuid primary key, reason text);
create or replace function tva_private.lesson_session_released(p_session uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select not exists (select 1 from tva_private.class_lesson_hold h where h.session_id = p_session) $$;
SQL
}
FN="select string_agg(proname || '=' || md5(prosrc), ' ' order by proname) from pg_proc where pronamespace = 'public'::regnamespace and proname in ('lt_answer_checkpoint','lt_submit_checkpoint','lsp_try_complete','class_learning_state','lt_respond','lt_detail')"
echo "── Nền production giả lập + storage"
base t_int; stub t_int
psqld t_int -f "$ROOT/db/tests/local/storage_stub.sql" >/dev/null
BEFORE="$(q t_int "$FN")"
echo "── Cài ĐỢT 1 → 2 → 3 lần lượt (đúng thứ tự phát hành)"
for f in exam_attempts_v1 submission_media_v1 submission_rubric_v1; do
  mig t_int "$ROOT/db/${f}_setup.sql" || fail "migration $f"
  mig t_int "$ROOT/db/${f}_setup.sql" || fail "migration $f lần 2"
  ok "$f: cài + chạy lại (idempotent)"
done
for f in exam_attempts_v1 submission_media_v1 submission_rubric_v1; do
  R="$(q t_int "select item from ($(sed 's/;[[:space:]]*$//' "$ROOT/db/${f}_postflight.sql")) z where section = 'GATE'" 2>/dev/null || true)"
  [ "$R" = "PASS" ] && ok "$f postflight: GATE = PASS" || fail "$f postflight: '$R'"
done
[ "$(q t_int "$FN")" = "$BEFORE" ] && ok "6 hàm đang chạy GIỮ NGUYÊN md5 sau cả 3 đợt" || fail "một đợt làm đổi hàm đang chạy"
psqld t_int -f "$ROOT/db/rls_setup.sql" >/dev/null
[ "$(q t_int "select count(*) from information_schema.role_table_grants where table_name in ('learning_attachments','learning_media_submissions','learning_media_release','learning_grades','exam_attempts') and grantee in ('anon','authenticated','PUBLIC')")" = "0" ] && ok "rls_setup.sql không mở bảng của cả 3 đợt" || fail "rls_setup mở bảng"
echo "── Test nghiệp vụ liên đợt"
PGOPTIONS="-c client_min_messages=notice" "$PGBIN/psql" -X -q -h "$TMP" -p "$PORT" -U postgres -d t_int -v ON_ERROR_STOP=1 -f "$ROOT/db/tests/nop_bai_tich_hop_test.sql" 2>&1 \
  | sed -E 's/^psql:[^:]*:[0-9]*: (NOTICE|ERROR):  //' | tee "$TMP/test.out"
[ "${PIPESTATUS[0]}" = "0" ] || fail "test SQL tích hợp"
grep -q '^FAIL' "$TMP/test.out" && fail "có FAIL trong test"
echo "── Gỡ ngược 3 → 2 → 1 (đúng thứ tự rollback)"
for f in submission_rubric_v1 submission_media_v1; do mig t_int "$ROOT/db/${f}_rollback.sql" || fail "rollback $f"; ok "rollback $f"; done
[ "$(q t_int "$FN")" = "$BEFORE" ] && ok "sau rollback đợt 2+3: hàm cũ vẫn nguyên" || fail "hàm cũ đổi"
echo "TẤT CẢ ĐẠT — NOP_BAI_TICH_HOP"
