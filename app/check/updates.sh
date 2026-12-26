#!/bin/bash
# Do the installed apps update themselves, and come back from a broken update? Takes about three minutes.
#   prepare   builds the packages v2, v3 (broken), v4 and an app that says v1 and looks for updates on this computer
#   android | ios
set -u; cd "$(dirname "$0")/.."; O=check/out; S=check/out/server; U=http://localhost:8099/; mkdir -p $O
put() { rm -rf $S && mkdir -p $S && cp -r check/packages/$1/. $S/; }
if [ "$1" = prepare ]; then
  for v in v2 v4; do node bundle.mjs --site --out check/packages/$v --mark $v --from $U; done; node bundle.mjs --site --out check/packages/v3 --mark v3 --from $U --broken
  node bundle.mjs --mark v1 --from $U
  python3 - <<P
import json,pathlib,re
p=pathlib.Path('capacitor.config.json'); d=json.loads(p.read_text()); d['plugins']['CapacitorUpdater']['httpsOnly']=False; d['server']={'cleartext':True}; p.write_text(json.dumps(d))
p=pathlib.Path('ios/App/App/Info.plist'); s=p.read_text(); i=s.rindex('</dict>'); p.write_text(s[:i]+'<key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>'+s[i:])
p=pathlib.Path('android/app/src/main/AndroidManifest.xml'); p.write_text(p.read_text().replace('<application','<application android:usesCleartextTraffic="true"',1))
P
  exit
fi
python3 - <<'P' & W=$!
import http.server
class H(http.server.SimpleHTTPRequestHandler):
    def __init__(s,*a): super().__init__(*a,directory='check/out/server')
    def end_headers(s): s.send_header('Access-Control-Allow-Origin','*'); s.send_header('Cache-Control','no-store'); super().end_headers()
    def log_message(s,f,*a): open('check/out/requests.txt','a').write(f%a+'\n')
http.server.ThreadingHTTPServer(('0.0.0.0',8099),H).serve_forever()
P
: > $O/builds.txt
if [ "$1" = android ]; then ID=de.nickeltim.slopeday.test
  adb install -r out/check.apk > /dev/null || exit 1; adb reverse tcp:8099 tcp:8099
  run() { adb logcat -c; adb shell am start -W -n $ID/de.nickeltim.slopeday.MainActivity > /dev/null; sleep $1; adb logcat -d -v brief > $O/last.txt; cat $O/last.txt >> $O/logcat.txt; adb exec-out screencap -p > $O/$2.png; adb shell am force-stop $ID; }
else ID=de.nickeltim.slopeday
  D=$(xcrun simctl list devices available -j | python3 -c "import json,sys;d=json.load(sys.stdin)['devices'];a=[x for k in sorted(d) if 'iOS' in k for x in d[k] if x['name'].startswith('iPhone')];print(a[-1]['udid'])")
  xcrun simctl boot $D; xcrun simctl bootstatus $D -b > /dev/null; xcrun simctl install $D build/Build/Products/Debug-iphonesimulator/App.app || exit 1
  run() { ( xcrun simctl launch --console-pty $D $ID > $O/last.txt 2>&1 ) & sleep $1; xcrun simctl io $D screenshot $O/$2.png > /dev/null 2>&1; xcrun simctl terminate $D $ID; sleep 1; cat $O/last.txt >> $O/console.txt; }
fi
bad=0; step() { local got; got=$(grep -o "Slopeday v[0-9]" $O/last.txt | sed 's/Slopeday //' | uniq | tr '\n' ' ' | sed 's/ $//'); if [ "$got" = "$2" ]; then echo "OK    $1: $got"; else echo "FAIL  $1: '$got' instead of '$2'"; bad=1; fi; echo "$1: $got" >> $O/builds.txt; }
put v2; run 25 u1; step "first start, fetches v2" "v1"
run 12 u2; step "next start: v1 hands over to v2" "v2"
put v3; run 18 u3; step "v2 fetches the broken v3" "v2"
run 32 u4; step "v3 does not start, back to v2" "v2"
run 14 u5; step "stays on v2, does not try v3 again" "v2"
put v4; run 18 u6; step "fetches the repaired v4" "v2"
run 12 u7; step "runs v4" "v4"
kill $W; exit $bad
