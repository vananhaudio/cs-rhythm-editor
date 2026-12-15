#!/usr/bin/env bash
# Test EXAM_ATTEMPTS_V1 (điểm bài kiểm tra ở máy chủ) ở tầng DB trên cluster PostgreSQL 17 TẠM (tự xoá khi xong). KHÔNG kết nối production.
#   bash scripts/test-exam-attempts-db.sh
set -euo pipefail
export LC_ALL=C LANG=C
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PGBIN="${PGBIN:-/opt/homebrew/opt/postgresql@17/bin}"
TMP="$(mktemp -d "${TMPDIR:-/tmp}/tvaexam.XXXXXX")"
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
stub() {   # tva_private.lesson_session_released của production (LESSON_HOLD_V2): buổi còn dòng khoá = không ai đọc được
  psqld "$1" >/dev/null <<'SQL'
create table if not exists tva_private.class_lesson_hold (session_id uuid primary key, reason text);
create or replace function tva_private.lesson_session_released(p_session uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select not exists (select 1 from tva_private.class_lesson_hold h where h.session_id = p_session) $$;
SQL
}
GATE() { q "$1" "select item from ($(sed 's/;[[:space:]]*$//' "$ROOT/db/exam_attempts_v1_$2.sql")) z where section = 'GATE'"; }

echo "── Tĩnh"
grep -qiE '^\s*(begin|commit|rollback)\s*;' "$ROOT/db/exam_attempts_v1_setup.sql" "$ROOT/db/exam_attempts_v1_rollback.sql" && fail "file migration có begin/commit" || ok "setup/rollback không tự begin/commit (đúng luật prod-db.py)"
if grep -v '^[[:space:]]*--' "$ROOT/db/exam_attempts_v1_setup.sql" | grep -qiE 'create or replace function public\.(lt_answer_checkpoint|lt_submit_checkpoint|lsp_try_complete|class_learning_state|lt_respond)\b'; then fail "setup thay hàm đang chạy"; else ok "setup KHÔNG thay lt_answer_checkpoint / lt_submit_checkpoint / lsp_try_complete / class_learning_state / lt_respond"; fi

echo "── Nền production giả lập"
base t_ex
stub t_ex
FUNCS_BEFORE="$(q t_ex "select string_agg(proname || '=' || md5(prosrc), ' ' order by proname) from pg_proc where pronamespace = 'public'::regnamespace and proname in ('lt_answer_checkpoint','lt_submit_checkpoint','lsp_try_complete','class_learning_state','lt_respond','cl_session_checkpoints')")"
[ "$(GATE t_ex preflight)" = "PASS" ] && ok "preflight: GATE = PASS" || fail "preflight: $(GATE t_ex preflight)"
mig t_ex "$ROOT/db/exam_attempts_v1_setup.sql" || fail "migration lần 1"
mig t_ex "$ROOT/db/exam_attempts_v1_setup.sql" || fail "migration lần 2"
ok "migration ×2 (idempotent)"
[ "$(q t_ex "select string_agg(proname || '=' || md5(prosrc), ' ' order by proname) from pg_proc where pronamespace = 'public'::regnamespace and proname in ('lt_answer_checkpoint','lt_submit_checkpoint','lsp_try_complete','class_learning_state','lt_respond','cl_session_checkpoints')")" = "$FUNCS_BEFORE" ] \
  && ok "6 hàm đang chạy GIỮ NGUYÊN md5 sau migration (không ảnh hưởng học sinh / app cũ)" || fail "migration làm đổi hàm đang chạy"
[ "$(GATE t_ex preflight)" = "PASS" ] && ok "preflight sau migration: PASS"
psqld t_ex -f "$ROOT/db/rls_setup.sql" >/dev/null
[ "$(q t_ex "select count(*) from information_schema.role_table_grants where table_name = 'learning_exam_attempts' and grantee in ('anon','authenticated','PUBLIC')")/$(q t_ex "select count(*) from pg_policies where tablename = 'learning_exam_attempts'")" = "0/0" ] \
  && ok "rls_setup.sql KHÔNG áp policy/grant lên bảng lượt làm (đã vào self_managed)" || fail "rls_setup mở bảng lượt làm"

echo "── Test nghiệp vụ"
PGOPTIONS="-c client_min_messages=notice" "$PGBIN/psql" -X -q -h "$TMP" -p "$PORT" -U postgres -d t_ex -v ON_ERROR_STOP=1 -f "$ROOT/db/tests/exam_attempts_v1_test.sql" 2>&1 \
  | sed -E 's/^psql:[^:]*:[0-9]*: (NOTICE|ERROR):  //' | tee "$TMP/test.out"
[ "${PIPESTATUS[0]}" = "0" ] || fail "test SQL EXAM_ATTEMPTS_V1"
grep -q '^FAIL' "$TMP/test.out" && fail "có FAIL trong test"

echo "── Postflight"
[ "$(GATE t_ex postflight)" = "STOP - DO NOT USE" ] && q t_ex "select detail from ($(sed 's/;[[:space:]]*$//' "$ROOT/db/exam_attempts_v1_postflight.sql")) z where section = 'exam_key' and status = 'STOP'" | grep -q "THIẾU đáp án" \
  && ok "postflight bắt câu kiểm tra xuất bản THIẾU đáp án (E.3) hoặc thiếu điểm (E.4) → STOP" || fail "postflight không bắt thiếu đáp án: $(GATE t_ex postflight)"
q t_ex "update public.class_lesson_content set blocks = (select jsonb_agg(b) from jsonb_array_elements(blocks) b where b ->> 'id' not in ('E.3','E.4')) where session_id = '51000000-0000-4000-8000-000000000002'" >/dev/null
[ "$(GATE t_ex postflight)" = "PASS" ] && ok "bỏ câu thiếu đáp án → postflight PASS" || fail "postflight: $(q t_ex "select section, item, detail, status from ($(sed 's/;[[:space:]]*$//' "$ROOT/db/exam_attempts_v1_postflight.sql")) z where status = 'STOP'")"

echo "── Rollback"
mig t_ex "$ROOT/db/exam_attempts_v1_rollback.sql" || fail "rollback lần 1"
mig t_ex "$ROOT/db/exam_attempts_v1_rollback.sql" || fail "rollback lần 2"
[ "$(q t_ex "select count(*) from pg_proc where proname in ('lt_answer_exam','lt_exam_state','lt_exam_results','lt_exam_reopen')")" = "0" ] \
  && [ "$(q t_ex "select count(*) from public.learning_exam_attempts")" -ge 1 ] && ok "rollback ×2 khi ĐÃ có điểm: gỡ 4 RPC, GIỮ bảng + điểm học sinh" || fail "rollback có dữ liệu"
mig t_ex "$ROOT/db/exam_attempts_v1_setup.sql" && [ "$(GATE t_ex preflight)" = "PASS" ] && ok "cài lại sau rollback: dữ liệu còn nguyên"
base t_ex2; stub t_ex2
mig t_ex2 "$ROOT/db/exam_attempts_v1_setup.sql"; mig t_ex2 "$ROOT/db/exam_attempts_v1_rollback.sql"
[ "$(q t_ex2 "select (to_regclass('public.learning_exam_attempts') is null)::text || '/' || (select count(*) from information_schema.columns where table_name = 'class_checkpoint_keys' and column_name = 'reference')")" = "true/0" ] \
  && [ "$(q t_ex2 "select string_agg(proname || '=' || md5(prosrc), ' ' order by proname) from pg_proc where pronamespace = 'public'::regnamespace and proname in ('lt_answer_checkpoint','lt_submit_checkpoint','lsp_try_complete','class_learning_state','lt_respond','cl_session_checkpoints')")" = "$FUNCS_BEFORE" ] \
  && ok "rollback khi CHƯA có điểm: gỡ bảng + cột + RPC, hàm cũ nguyên vẹn" || fail "rollback sạch"
echo "Drift: thiếu hàm phụ thuộc → dừng"
base t_ex3
[ "$(GATE t_ex3 preflight)" = "STOP - DO NOT MIGRATE" ] && psqld t_ex3 -c "begin;" -f "$ROOT/db/exam_attempts_v1_setup.sql" -c "commit;" >/dev/null 2>"$TMP/e3.err" && fail "migration chạy dù thiếu lesson_session_released"
grep -q "DỪNG" "$TMP/e3.err" && [ "$(q t_ex3 "select (to_regclass('public.learning_exam_attempts') is null)::text")" = "true" ] && ok "thiếu hàm phụ thuộc → preflight STOP, migration tự dừng, không tạo gì" || fail "drift gate: $(cat "$TMP/e3.err")"
echo "TẤT CẢ ĐẠT — EXAM_ATTEMPTS_V1"
