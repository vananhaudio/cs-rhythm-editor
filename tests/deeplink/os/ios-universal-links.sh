#!/usr/bin/env bash
# TEST BẰNG CƠ CHẾ THẬT CỦA iOS (không phải mô phỏng): build app cho Simulator có Associated Domains, để iOS tự tải AASA
# qua máy chủ Apple, mở link https bằng `simctl openurl`, xem iOS mở APP hay TRÌNH DUYỆT.
# BẮT BUỘC chạy lại mỗi khi đổi public/.well-known/apple-app-site-association (test:deeplink sẽ đỏ cho tới khi chạy).
#
#   npm run build:native && npx cap sync ios          # trước đó, một lần
#   bash tests/deeplink/os/ios-universal-links.sh                       # tên miền thật
#   LINK_HOST=<deployid>--<site>.netlify.app bash tests/deeplink/os/ios-universal-links.sh   # thử AASA TRƯỚC khi gộp
#     (mỗi deploy Netlify có địa chỉ riêng nên không dính bộ đệm của máy chủ Apple; địa chỉ lấy ở trang deploy)
# Đạt hết trên tên miền thật HOẶC trên preview có đúng byte AASA đang ở repo → ghi tests/deeplink/os-verified.json.
# Giới hạn: chỉ là Simulator; không thay nghiệm thu máy thật; không chứng minh gì về Zalo hay âm thanh.
set -euo pipefail
cd "$(dirname "$0")/../../.."
HOST="${LINK_HOST:-class.vananhaudio.com}"; BUNDLE=com.vananhaudio.guitar
AASA=public/.well-known/apple-app-site-association
UDID="${SIM_UDID:-$(xcrun simctl list devices available | sed -n 's/^ *iPhone 16 Pro (\([0-9A-F-]*\)).*/\1/p' | head -1)}"
[[ -n "$UDID" ]] || { echo "DỪNG: không có iPhone Simulator (đặt SIM_UDID)"; exit 2; }
curl -fsS -m 30 "https://$HOST/.well-known/apple-app-site-association" | cmp -s - "$AASA" \
  || { echo "DỪNG: AASA trên $HOST khác file trong repo"; exit 2; }
# LINK_MODE=developer: iOS lấy AASA THẲNG từ máy chủ web (bỏ qua máy chủ Apple) — thử được ngay, nhưng KHÔNG chứng minh
# được đường mà máy người dùng đi; kết quả loại này không ghi vào os-verified.json mục "cdn".
MODE="${LINK_MODE:-cdn}"; SUFFIX=""; [[ $MODE == developer ]] && SUFFIX="?mode=developer"
if [[ $MODE == cdn ]]; then
  # Máy chủ Apple giữ bản đệm RIÊNG theo Accept-Encoding (30/11: bản không nén đã mới, bản gzip còn cũ ~6 giờ) → kiểm cả hai.
  for enc in identity gzip br; do
    curl -fsS -m 30 --compressed -H "Accept-Encoding: $enc" "https://app-site-association.cdn-apple.com/a/v1/$HOST" | cmp -s - "$AASA" \
      || { echo "DỪNG: máy chủ Apple (biến thể $enc) chưa trả đúng AASA của $HOST — chờ rồi chạy lại"; exit 2; }
  done
fi

TMP="${OUT_DIR:-$(mktemp -d)}"; mkdir -p "$TMP"
printf '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0"><dict><key>com.apple.developer.associated-domains</key><array><string>applinks:%s%s</string></array></dict></plist>\n' "$HOST" "$SUFFIX" > "$TMP/e.entitlements"
# Tên miền thật: dùng đúng App.entitlements của dự án (không ghi đè). Preview: ghi đè bằng đường dẫn tuyệt đối (áp cả Pods, vô hại).
OVERRIDE=(); [[ $HOST == class.vananhaudio.com && $MODE == cdn ]] || OVERRIDE=("CODE_SIGN_ENTITLEMENTS=$TMP/e.entitlements")
LANG=en_US.UTF-8 xcodebuild -workspace ios/App/App.xcworkspace -scheme App -configuration Debug -sdk iphonesimulator \
  -destination 'generic/platform=iOS Simulator' -derivedDataPath "$TMP/dd" ${OVERRIDE[@]+"${OVERRIDE[@]}"} build > "$TMP/build.log" 2>&1 \
  || { echo "DỪNG: build lỗi — $TMP/build.log"; exit 2; }

nap() { perl -e "select(undef,undef,undef,$1)"; }
xcrun simctl boot "$UDID" 2>/dev/null || true; xcrun simctl bootstatus "$UDID" -b >/dev/null
xcrun simctl uninstall "$UDID" "$BUNDLE" 2>/dev/null || true
xcrun simctl install "$UDID" "$TMP/dd/Build/Products/Debug-iphonesimulator/App.app"
nap 45   # iOS tải AASA sau khi cài

A=mua-thu-cho-em-1a093; B=con-duong-xua-em-di-daisy-pham-va-huu-th-b016e
CASES=( "APP /teamlab/song/$A" "APP /teamlab/song/$A?zarsrc=30" "WEB /teamlab/song/$A?embed=1" "WEB /teamlab/song/$A/them"
        "WEB /teamlab/song/" "WEB /teamlab/band/la-mua-thu-87e06" "WEB /me" "APP /teamlab/song/$B" )
fail=0; n=0
for c in "${CASES[@]}"; do
  n=$((n+1)); want=${c%% *}; path=${c#* }
  xcrun simctl terminate "$UDID" "$BUNDLE" >/dev/null 2>&1 || true
  xcrun simctl terminate "$UDID" com.apple.mobilesafari >/dev/null 2>&1 || true
  xcrun simctl openurl "$UDID" "https://$HOST$path"; nap 14
  xcrun simctl io "$UDID" screenshot "$TMP/ios-$n.png" >/dev/null 2>&1 || true
  if xcrun simctl terminate "$UDID" "$BUNDLE" >/dev/null 2>&1; then got=APP; else got=WEB; fi
  if [[ $got == "$want" ]]; then r=ĐẠT; else r=LỖI; fail=1; fi
  echo "$r  ca $n: mong $want, được $got  $path"
done
echo "đường lấy AASA: $MODE · iOS: $(xcrun simctl list devices -j | python3 -I -c "import json,sys; print(next(k.split('.')[-1] for k,v in json.load(sys.stdin)['devices'].items() if any(d['udid']=='$UDID' for d in v)))") · host: $HOST · ảnh: $TMP"
(( fail )) && exit 1
python3 -I - "$AASA" "$HOST" "$MODE" <<'PY'
import hashlib, json, sys, time
json.dump({"ios": {"aasaSha256": hashlib.sha256(open(sys.argv[1],'rb').read()).hexdigest(), "host": sys.argv[2], "mode": sys.argv[3],
  "date": time.strftime("%Y-%m-%d"), "how": "tests/deeplink/os/ios-universal-links.sh (iOS Simulator), 8/8"}},
  open('tests/deeplink/os-verified.json','w'), indent=2); open('tests/deeplink/os-verified.json','a').write('\n')
PY
echo "8/8 ĐẠT → đã ghi tests/deeplink/os-verified.json"
