#!/usr/bin/env bash
# Dựng cluster PostgreSQL 17 CỤC BỘ có thư viện theo tác phẩm + bản phối, dùng cho test và bản xem trước.
# KHÔNG kết nối production.    music-arrangement-stack.sh build <thư mục dữ liệu> <thư mục socket> <cổng>
# Để lại cluster đang chạy. Nền giống scripts/test-music-library-db.sh.
set -euo pipefail
export LC_ALL=C LANG=C
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TEAMLAB="${TEAMLAB:-$HOME/Projects/Teamlab-master-library}"
PGBIN="${PGBIN:-/opt/homebrew/opt/postgresql@17/bin}"
[ "${1:-}" = build ] || { echo "dùng: $0 build <data> <socket> <port>"; exit 2; }
DATA="$2"; SOCK="$3"; PORT="$4"
[ ! -e "$DATA" ] || { echo "thư mục dữ liệu đã tồn tại: $DATA"; exit 1; }
mkdir -p "$SOCK"; SQLTMP="$(mktemp -d "${TMPDIR:-/tmp}/mbo02sql.XXXXXX")"; trap 'rm -rf "$SQLTMP"' EXIT
"$PGBIN/initdb" -D "$DATA" -U postgres --auth=trust --encoding=UTF8 --locale=C >/dev/null
"$PGBIN/pg_ctl" -D "$DATA" -o "-p $PORT -k $SOCK -c listen_addresses='' -c shared_buffers=32MB -c max_wal_size=80MB -c min_wal_size=32MB" -l "$DATA/pg.log" -w start >/dev/null
psqld() { PGOPTIONS="-c client_min_messages=warning" "$PGBIN/psql" -X -q -h "$SOCK" -p "$PORT" -U postgres -d postgres -v ON_ERROR_STOP=1 "$@" >/dev/null; }
for f in db/tests/local/social_fixture.sql db/package_student_identity_guard.sql db/community_setup.sql \
         db/tests/local/chord_library_fixture.sql db/nhipphach_capabilities_setup.sql db/tests/local/music_library_fixture.sql \
         db/nhipphach_library_setup.sql; do psqld -f "$ROOT/$f"; done
for m in 20260924150000_add_master_musicxml_library 20261012300000_teamlab_library_editor_insert_phase1 \
         20261012300100_teamlab_library_editor_insert_phase2_policy 20261012400000_teamlab_library_editor_manage_phase1 \
         20261012400100_teamlab_library_editor_manage_phase2_policy 20261013300000_teamlab_library_band_owner \
         20261016100000_teamlab_team_leader_library_contribute; do
  git -C "$TEAMLAB" show "origin/main:supabase/migrations/$m.sql" > "$SQLTMP/$m.sql"; psqld -f "$SQLTMP/$m.sql"
done
for f in v1_setup v1_3_extractions_setup v1_5_editor_publish_setup v1_6_editor_anchors_setup v1_7_band_owner_setup; do
  psqld -1 -f "$ROOT/db/chord_library_$f.sql"
done
for fn in chord_share_ok chord_share_card social_share_chord_sheet; do
  awk -v f="create or replace function public.$fn(" 'index($0,f)==1{p=1} p{print} p&&/^(end )?\$\$;/{exit}' "$ROOT/db/chord_share_v1_setup.sql"
done > "$SQLTMP/share.sql"
psqld -1 -f "$SQLTMP/share.sql"
psqld -c "create function public.is_class_member() returns boolean language sql stable as 'select auth.uid() is not null'" 2>/dev/null || true
psqld -1 -f "$ROOT/db/chord_video_export_v1_setup.sql"
psqld -1 -f "$ROOT/db/music_library_v1_setup.sql"
psqld -1 -f "$ROOT/db/music_library_v1_policies.sql"
psqld -1 -f "$ROOT/db/music_arrangement_v1_setup.sql"
psqld -1 -f "$ROOT/db/music_xml_variant_v1_setup.sql"
echo "cluster sẵn sàng: socket=$SOCK port=$PORT"
