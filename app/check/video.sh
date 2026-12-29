#!/bin/bash
# In the emulator: export the video of a day and see whether the share sheet opens with it.
set -u; cd "$(dirname "$0")/.."; O=check/out; mkdir -p $O; ID=de.nickeltim.slopeday.test
adb install -r out/check.apk || exit 1; adb shell settings put system screen_off_timeout 30000; adb logcat -c; adb logcat -v time > $O/logcat.txt & L=$!
adb shell am start -W -n $ID/de.nickeltim.slopeday.MainActivity; sleep 40; adb exec-out screencap -p > $O/1-making.png
for i in $(seq 60); do grep -q "CHECK .* VIDEO" $O/logcat.txt && break; sleep 10; done; sleep 12; adb exec-out screencap -p > $O/2-share.png
adb shell dumpsys activity activities | grep -iE "ResumedActivity|Chooser|Resolver" | head > $O/activity.txt; adb shell run-as $ID ls -la cache > $O/cache.txt; adb exec-out run-as $ID cat cache/slopeday.mp4 > $O/slopeday.mp4
kill $L; grep -o "CHECK .*" $O/logcat.txt > $O/log.txt; cat $O/log.txt $O/activity.txt $O/cache.txt
