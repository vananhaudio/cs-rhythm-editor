#!/bin/bash
# Bộ kiểm quanh migration production. CHỈ ĐỌC — không chạy migration.
#   m32.sh truoc <thư mục ngoài repo>   preflight + sao lưu dữ liệu + cấu trúc + mốc. Mã thoát ≠0 = DỪNG.
#   m32.sh sau   <cùng thư mục>         postflight + so mốc. Mã thoát ≠0 = xem rollback.
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/../.." && pwd); D=${2:?thiếu thư mục}; H="$ROOT/scripts/mbo01"
PRODDB="$HOME/Projects/cs-prod-db-infra/scripts/prod-db.py"
q() { python3 "$PRODDB" query "$1"; }
case "${1:-}" in
  truoc)
    case "$D" in "$ROOT"*) echo "thư mục sao lưu phải ở NGOÀI repo"; exit 1;; esac
    free=$(df -g /System/Volumes/Data | awk 'NR==2{print $4}'); [ "$free" -ge 15 ] || { echo "DỪNG: đĩa còn ${free} GiB"; exit 1; }
    mkdir -p "$D"; chmod 700 "$D"
    printf 'Het han: %s\nLy do giu: sao luu truoc migration MBO 01\nTu xoa: co\n' "$(date -v+7d +%F)" > "$D/HET-HAN.txt"
    q "$ROOT/db/music_library_v1_preflight.sql" | tee "$D/preflight.txt"
    if grep -E '^ *check *\|' "$D/preflight.txt" | grep -qvE '\| *t *\|'; then echo "DỪNG: preflight không đạt"; exit 1; fi
    [ "$(grep -cE '^ *check *\|' "$D/preflight.txt")" -ge 5 ] || { echo "DỪNG: preflight thiếu dòng kiểm"; exit 1; }
    q "$ROOT/db/music_library_v1_backup.sql" > "$D/du-lieu.txt"
    python3 "$ROOT/scripts/music-library-restore-sql.py" "$D/du-lieu.txt" > "$D/khoi-phuc-du-lieu.sql"
    q "$H/schema_export.sql" > "$D/cau-truc.txt"
    [ "$(grep -cE '^ *@[0-9]+:' "$D/cau-truc.txt")" -gt 5000 ] || { echo "DỪNG: bản xuất cấu trúc thiếu"; exit 1; }
    python3 "$H/snapshot.py" take "$D/moc-truoc.tsv" --prod
    echo "== ĐẠT: được phép chạy migration (khi Owner đã duyệt)";;
  sau)
    q "$ROOT/db/music_library_v1_postflight.sql" | tee "$D/postflight.txt"
    bad=$(grep -E '\| *[tf] *$' "$D/postflight.txt" | grep -cE '\| *f *$' || true)
    n=$(grep -cE '\| *t *$' "$D/postflight.txt" || true)
    { [ "$bad" = 0 ] && [ "$n" -ge 9 ]; } || { echo "KHÔNG ĐẠT: postflight"; exit 1; }
    python3 "$H/snapshot.py" take "$D/moc-sau.tsv" --prod
    python3 "$H/snapshot.py" compare "$D/moc-truoc.tsv" "$D/moc-sau.tsv" --expect migration;;
  *) echo "dùng: m32.sh truoc|sau <thư mục>"; exit 2;;
esac
