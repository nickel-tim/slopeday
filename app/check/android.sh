#!/bin/bash
# In the emulator: start, tap through, lock the phone for over six minutes, unlock.
set -u; cd "$(dirname "$0")/.."; O=check/out; mkdir -p $O; ID=de.nickeltim.slopeday.test
adb install -r out/check.apk || exit 1
# The emulator sometimes starts without internet; then nobody can hear the phone and the check says nothing
for i in 1 2 3 4 5 6 7 8; do adb shell 'nc -w 5 -z slopeday.nickeltim.de 443' && N=1 && break; adb shell svc wifi disable; sleep 2; adb shell svc wifi enable; sleep 8; done
[ "${N:-}" ] || { echo "FAIL  the emulator has no internet, nothing checked"; exit 1; }
for p in ACCESS_FINE_LOCATION ACCESS_COARSE_LOCATION POST_NOTIFICATIONS; do adb shell pm grant $ID android.permission.$p; done
adb shell dumpsys battery unplug; adb logcat -c; adb logcat -v time > $O/logcat.txt & L=$!
shot() { adb exec-out screencap -p > $O/$1.png; }
( python3 check/route.py | while read a b h; do adb emu geo fix $b $a $h >/dev/null 2>&1; sleep 0.8; done ) & R=$!
node check/peer.mjs 1500 $O/peer.txt > /dev/null & P=$!
adb shell am start -W -n $ID/de.nickeltim.slopeday.MainActivity
sleep 1; shot 0-start; sleep 9; shot 1-home; sleep 18; shot 2-map3d; sleep 16; shot 3-lobby; sleep 30; shot 4-day; echo meet > peer.cmd; sleep 9; shot 5-meeting
echo "--- locked at peer second: $(tail -1 $O/peer.txt | cut -d' ' -f1)" >> $O/peer.txt; adb shell input keyevent 223; sleep 200; echo help > peer.cmd; sleep 200
adb shell dumpsys notification --noredact | grep -E "pkg=$ID|android.title|android.text|android.bigText" > $O/notifications.txt
adb shell input keyevent 224; sleep 2; shot 6-lockscreen; adb shell wm dismiss-keyguard; sleep 5; shot 7-back
echo "--- unlocked" >> $O/peer.txt
adb shell am start -a android.intent.action.VIEW -d "slopeday://join#k=abcdefghijklmnopqrstuvwxyz\&r=schladming\&n=Lisa" $ID; sleep 6; shot 8-invited-while-riding
adb shell input keyevent 4; sleep 3; shot 9-back-button
echo end > peer.cmd; sleep 2; pkill -f check/route.py; kill $R $L $P 2>/dev/null; grep -o "CHECK .*" $O/logcat.txt > $O/log.txt
python3 check/verdict.py $O
