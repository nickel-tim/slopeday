#!/bin/bash
# In the simulator: start, tap through, send the app to the background for over six minutes, come back.
set -u; cd "$(dirname "$0")/.."; O=check/out; mkdir -p $O; ID=de.nickeltim.slopeday
xcrun simctl list devices available | grep iPhone | head -20
D=$(xcrun simctl list devices available -j | python3 -c "import json,sys;d=json.load(sys.stdin)['devices'];a=[x for k in sorted(d) if 'iOS' in k for x in d[k] if x['name'].startswith('iPhone')];p=[x for x in a if 'Pro' in x['name'] and 'Max' not in x['name']] or a;print(p[-1]['udid'])")
xcrun simctl boot $D; xcrun simctl bootstatus $D -b > /dev/null; xcrun simctl install $D build/Build/Products/Debug-iphonesimulator/App.app || exit 1
xcrun simctl privacy $D grant location-always $ID; xcrun simctl status_bar $D override --time 9:41 --batteryState charged --batteryLevel 100
# by the clock, not step by step: on a slow Mac the way would take twice as long
python3 check/route.py > route.txt; ( T=$SECONDS; while true; do read a b h < <(sed -n "$((SECONDS - T + 1))p" route.txt); [ "$a" ] || break; xcrun simctl location $D set $a,$b; sleep 0.7; done ) & R=$!
node check/peer.mjs 1500 $O/peer.txt > /dev/null & P=$!
shot() { xcrun simctl io $D screenshot $O/$1.png > /dev/null 2>&1; }
( xcrun simctl launch --console-pty $D $ID > $O/console.txt 2>&1 ) & L=$!
sleep 4; shot 0-start; sleep 9; shot 1-home; sleep 18; shot 2-map3d; sleep 16; shot 3-lobby; for i in $(seq 90); do grep -q '"view":"live"' $O/console.txt && break; sleep 2; done; sleep 25; shot 4-day; echo meet > peer.cmd; sleep 9; shot 5-meeting
echo "--- locked at peer second: $(tail -1 $O/peer.txt | cut -d' ' -f1)" >> $O/peer.txt; xcrun simctl launch $D com.apple.Preferences > /dev/null; sleep 3; shot 6-background; sleep 200; echo help > peer.cmd; sleep 3; shot 6-help; sleep 200
echo "--- unlocked" >> $O/peer.txt; xcrun simctl launch $D $ID > /dev/null; sleep 6; shot 7-back
xcrun simctl openurl $D "slopeday://join#k=abcdefghijklmnopqrstuvwxyz&r=schladming&n=Lisa"; sleep 6; shot 8-invited-while-riding
echo end > peer.cmd; sleep 2; pkill -f check/route.py; kill $R $L $P 2>/dev/null; grep -o "CHECK .*" $O/console.txt > $O/log.txt
python3 check/verdict.py $O
