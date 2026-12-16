#!/bin/sh
# Dựng bản thử (tĩnh) ra ~/Projects/nop-bai-dot23-work/xem-truoc/ + tạo MO-XEM-TRUOC.command (bấm đúp để mở trong Chrome).
#   sh scripts/nop-bai/xem-truoc/dung.sh
set -e
cd "$(dirname "$0")/../../.."
W="$HOME/Projects/nop-bai-dot23-work"
mkdir -p "$W"
npx vite build --config scripts/nop-bai/xem-truoc/vite.config.ts
printf 'Het han: 2026-12-29\nLy do giu: ban thu nop bai dot 2-3 cho Owner nghiem thu; xoa khi da phat hanh hoac bo.\nTu xoa: khong\n' > "$W/HET-HAN.txt"
cat > "$W/MO-XEM-TRUOC.command" <<'CMD'
#!/bin/sh
# Bấm đúp để mở bản thử «Nộp bài ảnh / ghi âm + Chấm theo tiêu chí». Chỉ máy này truy cập được. Đóng cửa sổ Terminal này là tắt.
cd "$(dirname "$0")/xem-truoc" || exit 1
URL=http://127.0.0.1:5308/
if curl -s -o /dev/null "$URL"; then open -a "Google Chrome" "$URL"; exit 0; fi
(sleep 1; open -a "Google Chrome" "$URL") &
echo "Bản thử Nộp bài: $URL   (đóng cửa sổ này để tắt)"
exec python3 -m http.server 5308 --bind 127.0.0.1
CMD
chmod +x "$W/MO-XEM-TRUOC.command"
echo "xong: $W/xem-truoc"
