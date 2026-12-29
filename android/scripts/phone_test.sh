#!/usr/bin/env bash
# Tries the app on a simulated phone, with our own test game (no real game file). Usage: phone_test.sh app.apk test.gba outdir
set -uo pipefail
apk="$1"; game="$2"; out="$3"; app=app.everplay.phone; data=/data/data/$app/files
mkdir -p "$out"; bad=0
fail() { echo "FAILED: $1"; bad=1; }
shot() { adb exec-out screencap -p > "$out/$1.png"; }
front() { adb shell dumpsys activity activities | grep -m1 -E "topResumedActivity|mResumedActivity"; }
adb root >/dev/null; adb wait-for-device; sleep 2
adb install -r -g "$apk" || exit 1
adb logcat -c
adb shell am start -W -n $app/app.everplay.HomeActivity; sleep 8; shot 1-welcome
front | grep -q HomeActivity || fail "the first screen isn't open"
adb shell am force-stop $app

# A player who has finished the set-up, with the test game in place of FireRed
owner=$(adb shell stat -c %u /data/data/$app | tr -d '\r')
echo '{"onboarded":true,"useVoice":true,"useFace":true}' > "$out/player.json"
adb shell mkdir -p $data/games; adb push "$out/player.json" $data/player.json >/dev/null; adb push "$game" $data/games/firered.gba >/dev/null
adb shell chown -R $owner:$owner $data; adb shell restorecon -R $data
adb shell am start -W -n $app/app.everplay.HomeActivity; sleep 6; shot 2-home
adb shell am start -W -n $app/app.everplay.GbaActivity --es game firered; sleep 5; shot 3-game
front | grep -q GbaActivity || fail "the Game Boy game isn't open"
adb shell input gamepad keyevent BUTTON_A; sleep 1; shot 4-game-a
adb shell input keyevent HOME; sleep 2
adb shell ls -l $data/saves | tee "$out/saves.txt"; grep -q firered.place "$out/saves.txt" || fail "the place in the game wasn't kept"
adb shell am force-stop $app
adb shell am start -W -n $app/app.everplay.HomeActivity; sleep 3

# Zelda without a game file: does the engine itself start?
adb shell am start -n $app/app.everplay.ZeldaActivity; sleep 25; shot 5-zelda
front | grep -q ZeldaActivity || fail "the Zelda engine isn't open"
sleep 15; shot 6-zelda-later
adb pull $data/logs/everplay.log "$out/everplay.log" >/dev/null
adb logcat -d > "$out/logcat.txt"
grep -q "heard\|listening\|mic" "$out/everplay.log" || echo "note: nothing about the microphone in the log"
grep -E "FATAL EXCEPTION|Fatal signal|UnsatisfiedLink" -A12 "$out/logcat.txt" | head -60
grep -qE "FATAL EXCEPTION.*|Fatal signal" "$out/logcat.txt" && grep -E "Process: $app|>>> $app" "$out/logcat.txt" && fail "something in the app crashed"
echo "--- app log"; head -60 "$out/everplay.log"
[ $bad = 0 ] && echo "all good"
exit $bad
