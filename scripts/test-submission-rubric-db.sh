#!/usr/bin/env bash
# Test SUBMISSION_RUBRIC_V1 (chấm theo tiêu chí) ở tầng DB trên cluster PostgreSQL 17 TẠM (tự xoá khi xong). KHÔNG kết nối production.
#   bash scripts/test-submission-rubric-db.sh
set -euo pipefail
export LC_ALL=C LANG=C
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PGBIN="${PGBIN:-/opt/homebrew/opt/postgresql@17/bin}"
TMP="$(mktemp -d "${TMPDIR:-/tmp}/tvarub.XXXXXX")"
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
GATE() { q "$1" "select item from ($(sed 's/;[[:space:]]*$//' "$ROOT/db/submission_rubric_v1_$2.sql")) z where section = 'GATE'"; }

FN="select string_agg(proname || '=' || md5(prosrc), ' ' order by proname) from pg_proc where pronamespace = 'public'::regnamespace and proname in ('lt_answer_checkpoint','lt_submit_checkpoint','lsp_try_complete','class_learning_state','lt_respond','cl_session_checkpoints','lt_detail','lt_set_visibility','lt_moderate')"
echo "── Tĩnh"
grep -qiE '^\s*(begin|commit|rollback)\s*;' "$ROOT"/db/submission_rubric_v1_{setup,rollback}.sql && fail "file migration có begin/commit" || ok "setup/rollback không tự begin/commit"
if grep -v '^[[:space:]]*--' "$ROOT/db/submission_rubric_v1_setup.sql" | grep -qiE 'create or replace function public\.(lt_answer_checkpoint|lt_submit_checkpoint|lsp_try_complete|class_learning_state|lt_respond|lt_detail|lt_moderate|lt_set_visibility)\b'; then fail "setup thay hàm đang chạy"; else ok "setup KHÔNG thay hàm đang chạy"; fi
echo "── Nền production giả lập"
base t_rb; stub t_rb
BEFORE="$(q t_rb "$FN")"
[ "$(GATE t_rb preflight)" = "PASS" ] && ok "preflight: GATE = PASS" || fail "preflight: $(GATE t_rb preflight)"
mig t_rb "$ROOT/db/submission_rubric_v1_setup.sql" || fail "migration lần 1"
mig t_rb "$ROOT/db/submission_rubric_v1_setup.sql" || fail "migration lần 2"
ok "migration ×2 (idempotent)"
[ "$(q t_rb "$FN")" = "$BEFORE" ] && ok "hàm đang chạy GIỮ NGUYÊN md5 sau migration" || fail "migration làm đổi hàm đang chạy"
psqld t_rb -f "$ROOT/db/rls_setup.sql" >/dev/null
[ "$(q t_rb "select (select count(*) from information_schema.role_table_grants where table_name = 'learning_grades' and grantee in ('anon','authenticated','PUBLIC'))::text || '/' || (select count(*) from pg_policies where schemaname = 'public' and tablename = 'learning_grades')::text")" = "0/0" ] \
  && ok "rls_setup.sql KHÔNG áp policy/grant lên bảng điểm" || fail "rls_setup mở bảng điểm"
echo "── Test nghiệp vụ"
PGOPTIONS="-c client_min_messages=notice" "$PGBIN/psql" -X -q -h "$TMP" -p "$PORT" -U postgres -d t_rb -v ON_ERROR_STOP=1 -f "$ROOT/db/tests/submission_rubric_v1_test.sql" 2>&1 \
  | sed -E 's/^psql:[^:]*:[0-9]*: (NOTICE|ERROR):  //' | tee "$TMP/test.out"
[ "${PIPESTATUS[0]}" = "0" ] || fail "test SQL SUBMISSION_RUBRIC_V1"
grep -q '^FAIL' "$TMP/test.out" && fail "có FAIL trong test"
echo "── Postflight"
[ "$(GATE t_rb postflight)" = "PASS" ] && fail "postflight đáng lẽ phải STOP vì rubric R.2 hỏng" || ok "postflight bắt rubric xuất bản sai luật (R.2) → STOP"
q t_rb "update public.class_lesson_content set blocks = (select jsonb_agg(b) from jsonb_array_elements(blocks) b where b ->> 'id' <> 'R.2') where session_id = '51000000-0000-4000-8000-000000000001'" >/dev/null
[ "$(GATE t_rb postflight)" = "PASS" ] && ok "bỏ rubric hỏng → postflight PASS" || fail "postflight: $(q t_rb "select section, item, detail, status from ($(sed 's/;[[:space:]]*$//' "$ROOT/db/submission_rubric_v1_postflight.sql")) z where status = 'STOP'")"
echo "── Rollback"
mig t_rb "$ROOT/db/submission_rubric_v1_rollback.sql" || fail "rollback lần 1"
mig t_rb "$ROOT/db/submission_rubric_v1_rollback.sql" || fail "rollback lần 2"
[ "$(q t_rb "select count(*) from pg_proc where proname in ('lt_grade','lt_grades','cl_checkpoint_rubric')")" = "0" ] && [ "$(q t_rb "$FN")" = "$BEFORE" ] && ok "rollback ×2: gỡ 3 hàm; hàm cũ nguyên vẹn" || fail "rollback"
base t_rb2; stub t_rb2; mig t_rb2 "$ROOT/db/submission_rubric_v1_setup.sql"
psqld t_rb2 >/dev/null <<'SQL'
update public.class_lesson_content set blocks = blocks || '[{"kind":"checkpoint","id":"R.1","title":"x","accepts":["text"],"rubric":[{"id":"a","ten":"A","diem":5}]}]'::jsonb where session_id = '51000000-0000-4000-8000-000000000001';
insert into auth.users (id, email) values ('bbbbbbbb-0000-4000-8000-00000000000b','b@test.local'), ('dddddddd-0000-4000-8000-00000000000d','t@test.local') on conflict do nothing;
SQL
psqld t_rb2 >/dev/null <<'SQL'
select set_config('request.jwt.claims','{"sub":"bbbbbbbb-0000-4000-8000-00000000000b","role":"authenticated"}', false);
set role authenticated;
select public.lt_submit_checkpoint('b1000000-0000-4000-8000-000000000001', 1, 'R.1', 'x') as tid \gset
reset role;
select set_config('request.jwt.claims','{"sub":"dddddddd-0000-4000-8000-00000000000d","role":"authenticated"}', false);
set role authenticated;
select public.lt_grade(:'tid'::uuid, '{"a":4}', 'ok');
reset role;
SQL
mig t_rb2 "$ROOT/db/submission_rubric_v1_rollback.sql"
[ "$(q t_rb2 "select (to_regclass('public.learning_grades') is not null)::text || '/' || (select count(*) from public.learning_grades)")" = "true/1" ] && ok "rollback khi ĐÃ có điểm: GIỮ bảng + điểm" || fail "rollback mất điểm"
base t_rb3; q t_rb3 "drop function public.lt_respond(uuid,text,text,text,bigint[],jsonb,text,text,text)" >/dev/null
[ "$(GATE t_rb3 preflight)" = "STOP - DO NOT MIGRATE" ] && ok "thiếu lt_respond → preflight STOP" || fail "preflight không bắt thiếu lt_respond"
echo "TẤT CẢ ĐẠT — SUBMISSION_RUBRIC_V1"
