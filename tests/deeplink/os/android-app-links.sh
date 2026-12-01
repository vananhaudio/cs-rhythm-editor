#!/usr/bin/env bash
# TEST BẰNG CƠ CHẾ THẬT CỦA ANDROID (Android ≥ 12, thiết bị/máy ảo đang cắm qua adb, ĐÃ CÀI APK cần thử).
#   bash tests/deeplink/os/android-app-links.sh                    # tên miền thật
#   LINK_HOST=<preview> bash …                                     # APK + assetlinks của bản xem trước
#   FORCE_VERIFY=1 bash …   # ÉP trạng thái "đã xác minh" (APK ký khoá debug/upload) → CHỈ kiểm định tuyến, KHÔNG kiểm xác minh
# Xác minh THẬT trên tên miền thật chỉ đạt với bản do Google Play ký (assetlinks chỉ khai khoá App signing).
#
# Mỗi ca đo 3 thứ: cái gì hiện lên trước (APP/WEB) · ca WEB: Chrome có đúng địa chỉ đó · cổng LinkGate chạy ĐÚNG MỘT lần
# (chạy 2 lần trở lên = vòng lặp mở app). Ca WEB cần Chrome gỡ lỗi được (máy ảo / bản Chrome cho phép devtools).
#   GATE  = link nằm trong bộ lọc của manifest → đi qua cổng      OS = ngoài bộ lọc → hệ điều hành đưa thẳng trình duyệt
#   OFF   = ca WEB chạy khi BẬT chế độ máy bay: website tự đổi đường dẫn này (→ /me), chỉ khi không tải được mới đo được địa chỉ Chrome nhận
#   EXP   = gọi đích danh cổng (giả lập khi bộ lọc được mở rộng sau này, hoặc app khác cố đưa link lạ)
set -euo pipefail
HOST="${LINK_HOST:-class.vananhaudio.com}"; P=com.vananhaudio.guitar
ADB="${ADB:-$HOME/Library/Android/sdk/platform-tools/adb}"
nap() { perl -e "select(undef,undef,undef,$1)"; }
sh_() { "$ADB" shell "$@" </dev/null; }
top() { { sh_ dumpsys activity activities | grep -m1 topResumedActivity || true; } | sed -E "s/.* u0 ([^\/ }]+).*/\1/" | tr -d "\r"; }
gate_runs() { "$ADB" logcat -d -b main,system,events </dev/null | grep -cE "START u0 .*cmp=$P/\.deeplink\.LinkGateActivity" || true; }
# In cả địa chỉ Chrome ĐƯỢC GIAO (userTypedURL) lẫn địa chỉ hiện tại (trang web có thể tự đổi sau khi tải)
chrome_urls() { "$ADB" forward tcp:9333 localabstract:chrome_devtools_remote >/dev/null; node -e '
(async()=>{const l=await (await fetch("http://127.0.0.1:9333/json/list")).json()
for(const t of l.filter(t=>t.type==="page")){console.log(t.url)
 const ws=new WebSocket(t.webSocketDebuggerUrl); await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j;setTimeout(r,3000)})
 const m=await new Promise(r=>{ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id===1)r(m)};setTimeout(()=>r({}),3000);try{ws.send(JSON.stringify({id:1,method:"Page.getNavigationHistory"}))}catch{r({})}})
 for(const e of m.result?.entries??[]) console.log(e.userTypedURL+"\n"+e.url); ws.close()}
process.exit(0)})().catch(()=>process.exit(0))' </dev/null; }
# Bản ký debug không khớp assetlinks → trình xác minh chạy ngầm ghi đè trạng thái ép (1024). Ép lại trước MỖI ca và kiểm.
force_verify() { sh_ pm set-app-links --package $P 1 "$HOST"; sh_ pm get-app-links $P | tr -d '\r' | grep -E "^ *$HOST: (verified|1)$" >/dev/null || { echo "LỖI: không ép được trạng thái xác minh"; exit 1; }; }
# Chrome máy ảo: bỏ màn chào lần đầu (nếu không, địa chỉ không được nạp)
sh_ 'echo "chrome --disable-fre --no-default-browser-check --no-first-run" > /data/local/tmp/chrome-command-line'
sh_ am set-debug-app --persistent com.android.chrome >/dev/null 2>&1 || true

if [[ ${FORCE_VERIFY:-0} == 1 ]]; then force_verify; echo "CHÚ Ý: xác minh bị ÉP — kết quả chỉ chứng minh định tuyến"
else
  sh_ pm verify-app-links --re-verify $P; st=""
  for _ in $(seq 1 20); do st="$(sh_ pm get-app-links $P | tr -d '\r' | sed -n "s/^ *$HOST: *//p")"; [[ $st == verified ]] && break; nap 6; done
  echo "Android xác minh $HOST: ${st:-?}"; [[ $st == verified ]] || { echo "LỖI: chưa xác minh được"; exit 1; }
fi
A=mua-thu-cho-em-1a093; B=con-duong-xua-em-di-daisy-pham-va-huu-th-b016e
# "mong  đường-vào  đường-dẫn"
CASES=(
  "APP GATE /teamlab/song/$A"  "APP GATE /teamlab/song/$A?zarsrc=30"  "APP GATE /teamlab/song/$B?fbclid=x"
  "WEB GATE /teamlab/song/$A?embed=1"  "OFF GATE /teamlab/song/$A/them"  "WEB GATE /teamlab/song/"  "WEB GATE /teamlab/song/SaiSlug"
  "WEB OS /teamlab/band/la-mua-thu-87e06"  "WEB OS /me"
  "WEB EXP /me/chat"  "WEB EXP /teamlab/band/la-mua-thu-87e06"
)
fail=0; n=0
trap 'sh_ cmd connectivity airplane-mode disable' EXIT
for state in TẮT CHẠY; do
for c in "${CASES[@]}"; do
  n=$((n+1)); read -r want via path <<<"$c"; url="https://$HOST$path"
  offline=0; [[ $want == OFF ]] && { offline=1; want=WEB; sh_ cmd connectivity airplane-mode enable; }
  sh_ am force-stop $P; sh_ pm clear com.android.chrome >/dev/null   # mỗi ca một Chrome sạch, không đọc nhầm tab cũ
  if [[ $state == CHẠY ]]; then sh_ am start -W -n $P/.MainActivity >/dev/null 2>&1; nap 6; fi
  sh_ input keyevent KEYCODE_HOME; nap 2; [[ ${FORCE_VERIFY:-0} == 1 ]] && force_verify; "$ADB" logcat -c </dev/null
  extra=""; [[ $via == EXP ]] && extra="-n $P/.deeplink.LinkGateActivity"
  sh_ "am start -a android.intent.action.VIEW -c android.intent.category.BROWSABLE $extra -d '$url'" >/dev/null 2>&1
  t=""; for _ in $(seq 1 20); do nap 2; t="$(top)"; [[ -n $t && $t != *launcher* ]] && break; done
  nap 6; t="$(top)"   # đợi ổn định: không được mở rồi văng, không được bật qua lại
  if [[ $t == "$P" ]]; then got=APP; elif [[ $t == *chrome* || $t == *browser* ]]; then got=WEB; else got="KHÁC($t)"; fi
  runs="$(gate_runs)"; wantRuns=1; [[ $via == OS ]] && wantRuns=0
  why=""
  [[ $got == "$want" ]] || why+=" mong $want được $got;"
  [[ $runs == "$wantRuns" ]] || why+=" cổng chạy $runs lần (mong $wantRuns);"
  if [[ $want == WEB ]]; then seen="$(chrome_urls)"; grep -xF -- "$url" <<<"$seen" >/dev/null || why+=" Chrome không nhận đúng địa chỉ ($(sort -u <<<"$seen" | tr '\n' ' '));"; fi
  crash="$("$ADB" logcat -d -b crash </dev/null)"; [[ $crash == *"$P"* ]] && why+=" APP VĂNG;"
  [[ $offline == 1 ]] && sh_ cmd connectivity airplane-mode disable
  if [[ -z $why ]]; then r=ĐẠT; else r=LỖI; fail=1; fi
  echo "$r  ca $n [app $state · $via] → $got  $path$why"
done
done
echo "Android $(sh_ getprop ro.build.version.release | tr -d '\r') · $(sh_ getprop ro.product.model | tr -d '\r') · host $HOST"
exit $fail
