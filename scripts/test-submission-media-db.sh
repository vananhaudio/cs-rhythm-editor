#!/usr/bin/env bash
# Test SUBMISSION_MEDIA_V1 (nộp bài bằng ảnh / ghi âm) ở tầng DB trên cluster PostgreSQL 17 TẠM (tự xoá khi xong). KHÔNG kết nối production.
#   bash scripts/test-submission-media-db.sh
set -euo pipefail
export LC_ALL=C LANG=C
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PGBIN="${PGBIN:-/opt/homebrew/opt/postgresql@17/bin}"
TMP="$(mktemp -d "${TMPDIR:-/tmp}/tvasub.XXXXXX")"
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
GATE() { q "$1" "select item from ($(sed 's/;[[:space:]]*$//' "$ROOT/db/submission_media_v1_$2.sql")) z where section = 'GATE'"; }

FN="select string_agg(proname || '=' || md5(prosrc), ' ' order by proname) from pg_proc where pronamespace = 'public'::regnamespace and proname in ('lt_answer_checkpoint','lt_submit_checkpoint','lsp_try_complete','class_learning_state','lt_respond','cl_session_checkpoints','lt_detail','lt_set_visibility','lt_moderate')"
echo "── Tĩnh"
grep -qiE '^\s*(begin|commit|rollback)\s*;' "$ROOT"/db/submission_media_v1_{setup,rollback}.sql && fail "file migration có begin/commit" || ok "setup/rollback không tự begin/commit"
if grep -v '^[[:space:]]*--' "$ROOT/db/submission_media_v1_setup.sql" | grep -qiE 'create or replace function public\.(lt_answer_checkpoint|lt_submit_checkpoint|lsp_try_complete|class_learning_state|lt_respond|lt_detail|lt_moderate|lt_set_visibility)\b'; then fail "setup thay hàm đang chạy"; else ok "setup KHÔNG thay hàm đang chạy"; fi
echo "── Nền production giả lập (+ storage)"
base t_sm; stub t_sm
psqld t_sm -f "$ROOT/db/tests/local/storage_stub.sql" >/dev/null
BEFORE="$(q t_sm "$FN")"
[ "$(GATE t_sm preflight)" = "PASS" ] && ok "preflight: GATE = PASS" || fail "preflight: $(GATE t_sm preflight)"
mig t_sm "$ROOT/db/submission_media_v1_setup.sql" || fail "migration lần 1"
mig t_sm "$ROOT/db/submission_media_v1_setup.sql" || fail "migration lần 2"
ok "migration ×2 (idempotent)"
[ "$(q t_sm "$FN")" = "$BEFORE" ] && ok "hàm đang chạy GIỮ NGUYÊN md5 sau migration (app cũ / bài chữ không bị ảnh hưởng)" || fail "migration làm đổi hàm đang chạy"
[ "$(GATE t_sm preflight)" = "PASS" ] && ok "preflight sau migration: PASS"
[ "$(GATE t_sm postflight)" = "PASS" ] && ok "postflight: GATE = PASS" || fail "postflight: $(q t_sm "select section, item, detail, status from ($(sed 's/;[[:space:]]*$//' "$ROOT/db/submission_media_v1_postflight.sql")) z where status = 'STOP'")"
psqld t_sm -f "$ROOT/db/rls_setup.sql" >/dev/null
[ "$(q t_sm "select (select count(*) from information_schema.role_table_grants where table_name in ('learning_attachments','learning_media_submissions','learning_media_release') and grantee in ('anon','authenticated','PUBLIC'))::text || '/' || (select count(*) from pg_policies where schemaname = 'public' and tablename in ('learning_attachments','learning_media_submissions','learning_media_release'))::text")" = "0/0" ] \
  && ok "rls_setup.sql KHÔNG áp policy/grant lên 3 bảng mới" || fail "rls_setup mở bảng mới"
echo "── Test nghiệp vụ"
PGOPTIONS="-c client_min_messages=notice" "$PGBIN/psql" -X -q -h "$TMP" -p "$PORT" -U postgres -d t_sm -v ON_ERROR_STOP=1 -f "$ROOT/db/tests/submission_media_v1_test.sql" 2>&1 \
  | sed -E 's/^psql:[^:]*:[0-9]*: (NOTICE|ERROR):  //' | tee "$TMP/test.out"
[ "${PIPESTATUS[0]}" = "0" ] || fail "test SQL SUBMISSION_MEDIA_V1"
grep -q '^FAIL' "$TMP/test.out" && fail "có FAIL trong test"
echo "── Rollback"
mig t_sm "$ROOT/db/submission_media_v1_rollback.sql" || fail "rollback lần 1"
mig t_sm "$ROOT/db/submission_media_v1_rollback.sql" || fail "rollback lần 2"
[ "$(q t_sm "select count(*) from pg_proc where proname in ('lt_submit_media','lt_attachments')")" = "0" ] && [ "$(q t_sm "select count(*) from pg_policies where policyname like 'submissions %'")" = "0" ] \
  && [ "$(q t_sm "$FN")" = "$BEFORE" ] && ok "rollback ×2: gỡ RPC + policy + trigger; hàm cũ nguyên vẹn" || fail "rollback"
base t_sm2; stub t_sm2; psqld t_sm2 -f "$ROOT/db/tests/local/storage_stub.sql" >/dev/null
mig t_sm2 "$ROOT/db/submission_media_v1_setup.sql"
psqld t_sm2 >/dev/null <<'SQL'
insert into auth.users (id, email) values ('bbbbbbbb-0000-4000-8000-00000000000b','b@test.local') on conflict do nothing;
insert into storage.objects (bucket_id, name, owner, metadata) values ('submissions','bbbbbbbb-0000-4000-8000-00000000000b/11111111-1111-4111-8111-111111111111/0.jpg','bbbbbbbb-0000-4000-8000-00000000000b','{}');
SQL
mig t_sm2 "$ROOT/db/submission_media_v1_rollback.sql"
[ "$(q t_sm2 "select (select count(*) from storage.objects where bucket_id='submissions') || '/' || (to_regclass('public.learning_attachments') is not null)::text")" = "1/true" ] && ok "rollback khi ĐÃ có tệp: GIỮ bảng + kho + tệp" || fail "rollback mất dữ liệu"
mig t_sm2 "$ROOT/db/submission_media_v1_setup.sql" && ok "cài lại sau rollback: dữ liệu còn nguyên"
base t_sm3
[ "$(GATE t_sm3 preflight)" = "STOP - DO NOT MIGRATE" ] && ok "thiếu schema storage → preflight STOP" || fail "preflight không bắt thiếu storage"
echo "TẤT CẢ ĐẠT — SUBMISSION_MEDIA_V1"
