#!/bin/bash
# In the emulator: does an invitation link open the app by itself? Needs the published .well-known/assetlinks.json.
set -u; cd "$(dirname "$0")/.."; O=check/out; mkdir -p $O; ID=de.nickeltim.slopeday.test; bad=0
for i in 1 2 3 4 5 6 7 8; do adb shell 'nc -w 5 -z slopeday.de 443' && N=1 && break; adb shell svc wifi disable; sleep 2; adb shell svc wifi enable; sleep 8; done
[ "${N:-}" ] || { echo "FAIL  the emulator has no internet, nothing checked"; exit 1; }
adb install -r out/Slopeday-Test.apk || exit 1; sleep 25
for i in $(seq 12); do adb shell pm get-app-links $ID > $O/links.txt; grep -q "slopeday.de: verified" $O/links.txt && break; adb shell pm verify-app-links --re-verify $ID; sleep 20; done; cat $O/links.txt
try() { # name, address
  adb shell "am start -W -a android.intent.action.VIEW -c android.intent.category.BROWSABLE -d '$2'" > $O/$1.txt 2>&1; sleep $3; adb exec-out screencap -p > $O/$1.png
  adb shell dumpsys activity activities | grep -m1 -i "ResumedActivity" >> $O/$1.txt; if tail -1 $O/$1.txt | grep -q "$ID/"; then echo "OK    $1"; else echo "FAIL  $1: $(tail -1 $O/$1.txt)"; bad=1; fi; }
K='k=X1oK2bDV5sYqo4_UaPPmVmr5G3B-82l2&r=kitzbuehel&n='
( try 1-app-closed "https://slopeday.de/#${K}Ben" 25; adb shell input keyevent 3; sleep 2; try 2-app-in-background "https://slopeday.de/#${K}Carla" 8; adb shell am force-stop $ID; try 3-old-address "https://slopeday.nickeltim.de/#${K}Dirk" 25; exit $bad ) | tee $O/log.txt
grep -q FAIL $O/log.txt && exit 1; exit 0
