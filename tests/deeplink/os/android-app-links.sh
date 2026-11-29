#!/usr/bin/env bash
# TEST BẰNG CƠ CHẾ THẬT CỦA ANDROID (Android ≥ 12, thiết bị/máy ảo đang cắm qua adb, ĐÃ CÀI APK cần thử).
#   bash tests/deeplink/os/android-app-links.sh                    # tên miền thật
#   LINK_HOST=<preview> bash …                                     # APK + assetlinks của bản xem trước
#   FORCE_VERIFY=1 bash …   # ÉP trạng thái "đã xác minh" (APK ký khoá debug/upload) → CHỈ kiểm định tuyến, KHÔNG kiểm xác minh
# Xác minh THẬT trên tên miền thật chỉ đạt với bản do Google Play ký (assetlinks chỉ khai khoá App signing).
# Khác iOS: Android < 15 không loại được tham số, nên ?embed=1 và đường dẫn con VẪN vào app (app tự xử lý:
# ?embed=1 bỏ qua, đường dẫn con báo "liên kết không hợp lệ").
set -euo pipefail
HOST="${LINK_HOST:-class.vananhaudio.com}"; P=com.vananhaudio.guitar
ADB="${ADB:-$HOME/Library/Android/sdk/platform-tools/adb}"
nap() { perl -e "select(undef,undef,undef,$1)"; }
top() { "$ADB" shell dumpsys activity activities </dev/null | grep -m1 topResumedActivity | sed -E 's/.* u0 ([^\/ }]+).*/\1/' | tr -d '\r'; }
if [[ ${FORCE_VERIFY:-0} == 1 ]]; then "$ADB" shell pm set-app-links --package $P 1 "$HOST"; echo "CHÚ Ý: xác minh bị ÉP — kết quả chỉ chứng minh định tuyến"
else
  "$ADB" shell pm verify-app-links --re-verify $P; st=""
  for _ in $(seq 1 20); do st="$("$ADB" shell pm get-app-links $P | tr -d '\r' | sed -n "s/^ *$HOST: *//p")"; [[ $st == verified ]] && break; nap 6; done
  echo "Android xác minh $HOST: ${st:-?}"; [[ $st == verified ]] || { echo "LỖI: chưa xác minh được"; exit 1; }
fi
A=mua-thu-cho-em-1a093; B=con-duong-xua-em-di-daisy-pham-va-huu-th-b016e
CASES=( "APP /teamlab/song/$A" "APP /teamlab/song/$A?zarsrc=30" "APP /teamlab/song/$A?embed=1" "APP /teamlab/song/$A/them"
        "APP /teamlab/song/" "WEB /teamlab/band/la-mua-thu-87e06" "WEB /me" "APP /teamlab/song/$B" )
fail=0; n=0
for c in "${CASES[@]}"; do
  n=$((n+1)); want=${c%% *}; path=${c#* }
  "$ADB" shell am force-stop $P </dev/null; "$ADB" shell am force-stop com.android.chrome </dev/null
  "$ADB" shell input keyevent KEYCODE_HOME </dev/null; nap 3
  "$ADB" shell "am start -a android.intent.action.VIEW -c android.intent.category.BROWSABLE -d 'https://$HOST$path'" </dev/null >/dev/null 2>&1
  t=""; for _ in $(seq 1 20); do nap 2; t="$(top)"; [[ -n $t && $t != *launcher* ]] && break; done
  nap 3; t="$(top)"   # đợi ổn định: app không được mở rồi văng
  if [[ $t == "$P" ]]; then got=APP; elif [[ $t == *chrome* || $t == *browser* ]]; then got=WEB; else got="KHÁC($t)"; fi
  if [[ $got == "$want" ]]; then r=ĐẠT; else r=LỖI; fail=1; fi
  echo "$r  ca $n: mong $want, được $got  $path"
done
echo "Android $("$ADB" shell getprop ro.build.version.release | tr -d '\r') · $("$ADB" shell getprop ro.product.model | tr -d '\r') · host $HOST"
exit $fail
