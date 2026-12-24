#!/usr/bin/env bash
# Thư viện XEM TRƯỚC cho Music Composer: PostgreSQL + PostgREST + cổng đăng nhập thử, chỉ 127.0.0.1.
#   music-preview.sh start|stop|status <thư mục>
# <thư mục> chứa thu-vien-nguon.json {works:[{id,title,composer}], xml:[{id,title,composer,filename,text,work_id}]}.
# Lần đầu dựng cluster và nạp dữ liệu; lần sau giữ nguyên dữ liệu đã lưu. Không đụng production.
set -euo pipefail
export LC_ALL=C LANG=C
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PGBIN="${PGBIN:-/opt/homebrew/opt/postgresql@17/bin}"
CMD="${1:?start|stop|status}"; D="$(cd "${2:?thư mục}" && pwd)"
SOCK="${MP_SOCK:-/tmp/mbo02-xt}"; PGPORT="${MP_PGPORT:-55990}"; RPORT="${MP_RPORT:-4661}"; GPORT="${MP_GPORT:-4660}"
ADMIN=11111111-0000-4000-8000-000000000001
EMAIL="thay@xem-truoc.local"; PASS="xem-truoc"   # chỉ có giá trị với cổng thử trên máy này
psqld() { PGOPTIONS="-c client_min_messages=warning" "$PGBIN/psql" -X -q -h "$SOCK" -p "$PGPORT" -U postgres -d postgres -v ON_ERROR_STOP=1 "$@"; }
alive() { [ -f "$D/$1.pid" ] && ps -p "$(cat "$D/$1.pid")" -o command= 2>/dev/null | grep -q "$2"; }
stop_one() { alive "$1" "$2" && kill "$(cat "$D/$1.pid")"; rm -f "$D/$1.pid"; }
case "$CMD" in
  stop)
    stop_one gateway music-preview-gateway || true
    stop_one postgrest postgrest || true
    "$PGBIN/pg_ctl" -D "$D/pg" -m fast stop >/dev/null 2>&1 || true
    echo "đã tắt thư viện xem trước (dữ liệu giữ ở $D/pg)";;
  status)
    "$PGBIN/pg_ctl" -D "$D/pg" status >/dev/null 2>&1 && echo "postgres: chạy" || echo "postgres: tắt"
    alive postgrest postgrest && echo "postgrest: chạy" || echo "postgrest: tắt"
    alive gateway music-preview-gateway && echo "cổng: http://127.0.0.1:$GPORT" || echo "cổng: tắt";;
  start)
    mkdir -p "$SOCK"
    if [ ! -d "$D/pg" ]; then
      bash "$ROOT/scripts/music-arrangement-stack.sh" build "$D/pg" "$SOCK" "$PGPORT"
      node -e '
        const d = require(process.argv[1]), admin = process.argv[2];
        const j = JSON.stringify(d); if (j.includes("$mc$")) throw new Error("dữ liệu chứa dấu phân cách");
        console.log(`insert into auth.users (id, email) values ('"'"'${admin}'"'"', '"'"'thay@xem-truoc.local'"'"');
insert into public.app_users (id, role, name, email) values ('"'"'${admin}'"'"', '"'"'admin'"'"', '"'"'Thầy (xem trước)'"'"', '"'"'thay@xem-truoc.local'"'"');
create temp table src as select $mc$${j}$mc$::jsonb as d;
insert into public.musicxml_library (id, title, composer, original_filename, musicxml_text, content_hash, size_bytes, created_by)
  select (x->>'"'"'id'"'"')::uuid, x->>'"'"'title'"'"', x->>'"'"'composer'"'"', x->>'"'"'filename'"'"', x->>'"'"'text'"'"',
         encode(sha256(convert_to(x->>'"'"'text'"'"', '"'"'UTF8'"'"')), '"'"'hex'"'"'), octet_length(x->>'"'"'text'"'"'), '"'"'${admin}'"'"'
    from src, jsonb_array_elements(d->'"'"'xml'"'"') x;
insert into public.music_works (id, title, composer, created_by)
  select (w->>'"'"'id'"'"')::uuid, w->>'"'"'title'"'"', nullif(btrim(w->>'"'"'composer'"'"'), '"'"''"'"'), '"'"'${admin}'"'"' from src, jsonb_array_elements(d->'"'"'works'"'"') w;
insert into public.music_work_items (work_id, musicxml_id, linked_by)
  select (x->>'"'"'work_id'"'"')::uuid, (x->>'"'"'id'"'"')::uuid, '"'"'${admin}'"'"' from src, jsonb_array_elements(d->'"'"'xml'"'"') x;`);
      ' "$D/thu-vien-nguon.json" "$ADMIN" | psqld -1 >/dev/null
      echo "đã nạp: $(psqld -tA -c 'select count(*) from public.music_works') tác phẩm, $(psqld -tA -c 'select count(*) from public.musicxml_library') bản nhạc"
    else
      "$PGBIN/pg_ctl" -D "$D/pg" status >/dev/null 2>&1 || "$PGBIN/pg_ctl" -D "$D/pg" -o "-p $PGPORT -k $SOCK -c listen_addresses='' -c shared_buffers=32MB" -l "$D/pg/pg.log" -w start >/dev/null
    fi
    if [ ! -f "$D/cong.json" ]; then
      (umask 077; node -e 'const s=require("crypto").randomBytes(32).toString("hex");console.log(JSON.stringify({jwtSecret:s,users:[{id:process.argv[1],email:process.argv[2],password:process.argv[3]}]}))' "$ADMIN" "$EMAIL" "$PASS" > "$D/cong.json")
    fi
    (umask 077; node -e 'const c=require(process.argv[1]);console.log([`db-uri = "postgres://authenticator:authenticator@/postgres?host=${process.argv[2]}&port=${process.argv[3]}"`,`db-schemas = "public"`,`db-anon-role = "anon"`,`db-pool = 3`,`server-host = "127.0.0.1"`,`server-port = ${process.argv[4]}`,`jwt-secret = "${c.jwtSecret}"`].join("\n"))' "$D/cong.json" "$SOCK" "$PGPORT" "$RPORT" > "$D/postgrest.conf")
    alive postgrest postgrest || { nohup postgrest "$D/postgrest.conf" >> "$D/postgrest.log" 2>&1 & echo $! > "$D/postgrest.pid"; }
    alive gateway music-preview-gateway || { nohup node "$ROOT/scripts/music-preview-gateway.mjs" "$GPORT" "$RPORT" "$D/cong.json" >> "$D/gateway.log" 2>&1 & echo $! > "$D/gateway.pid"; }
    sleep 2
    echo "cổng: http://127.0.0.1:$GPORT · đăng nhập thử: $EMAIL / $PASS";;
  *) echo "start|stop|status"; exit 2;;
esac
