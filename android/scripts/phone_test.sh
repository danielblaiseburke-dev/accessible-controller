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
log() { adb shell cat $data/logs/everplay.log 2>/dev/null; }
seen() { log | grep -qE "$1" || fail "$2"; }
# Taps the button with this text, wherever it is on the screen.
tap() {
  local at try
  for try in 1 2 3; do at=$(where "$1"); [ -n "$at" ] && break; sleep 5; done
  [ -n "$at" ] && adb shell input tap $at || fail "no button '$1' on the screen"
}
where() {
  adb shell "rm -f /sdcard/ui.xml; uiautomator dump /sdcard/ui.xml" >/dev/null 2>&1; adb shell cat /sdcard/ui.xml > "$out/ui.xml" 2>/dev/null
  python3 - "$out/ui.xml" "$1" <<'P'
import re, sys
for n in re.findall(r"<node [^>]*>", open(sys.argv[1], encoding="utf-8").read()):
    t = re.search(r' text="([^"]*)"', n)[1] or re.search(r'content-desc="([^"]*)"', n)[1]
    if t.startswith(sys.argv[2]) or len(sys.argv[2]) > 6 and sys.argv[2] in t:
        a, b, c, d = map(int, re.search(r'bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"', n).groups())
        print((a + c) // 2, (b + d) // 2); break
P
}
adb shell settings put secure immersive_mode_confirmations confirmed
adb shell settings put global hide_error_dialogs 1
adb shell pm disable-user --user 0 com.google.android.apps.nexuslauncher   # its own home screen freezes and covers the app
sleep 5
echo "runs apps for: $(adb shell getprop ro.product.cpu.abilist)"
adb logcat -c
# The command log first, in a game opened straight away: the simulated phone can stop at the set-up's 3D.
owner=$(adb shell stat -c %u /data/data/$app | tr -d '\r')
adb shell mkdir -p $data/games
echo '{"onboarded":true,"useVoice":true,"useFace":false}' > "$out/voice-only.json"
adb push "$out/voice-only.json" $data/player.json >/dev/null; adb push "$game" $data/games/firered.gba >/dev/null
adb shell chown -R $owner:$owner $data; adb shell restorecon -R $data
adb shell am start -W -n $app/app.everplay.GbaActivity --es game firered; sleep 15; shot 0-game
# Held for half a second: a plain keyevent lasts 1 ms, which falls between two looks of the game.
adb shell input gamepad keycombination -t 500 BUTTON_A BUTTON_B; sleep 3
seen "chain gamepad button A down" "the log doesn't say what pressed A"
seen "chain gamepad game read A" "the log doesn't say that the game read A"
echo "--- command log"; log | tee "$out/command.log"
adb shell am force-stop $app; adb shell pm clear $app; adb install -r -g "$apk"      # a new player again
adb logcat -c
# First launch: the 20-second introduction, the allow screen, then face set-up, then voice.
adb shell am start -W -n $app/app.everplay.HomeActivity --ez still true; sleep 10; shot 1-intro
front | grep -q HomeActivity || fail "the first screen isn't open"
sleep 6; shot 1b-setup
# Since 30 Dec the set-up first asks to use the camera and microphone (Daniel's build 16 notes): say yes.
tap "Allow and start"; sleep 3
seen "screen setup" "the set-up didn't open after the introduction"
seen "screen calibrate face" "face set-up didn't start by itself"
sleep 15; seen "face model on" "the face model didn't start"; shot 1c-face
# The simulated camera shows no face: the scan gives up after 25 seconds and asks to try again, with Skip.
sleep 15; shot 1d-again
for n in 1 2 3 4 5 6; do tap "Skip"; sleep 5; done
shot 1e-face-results
seen "screen results face" "the face results didn't show"
tap "Proceed"; sleep 2; shot 1f-voice; tap Start; sleep 4; shot 1g-word; sleep 6
seen "screen calibrate voice" "voice set-up didn't start"
seen "voicetake" "voice set-up didn't listen for a word"
adb shell am force-stop $app

# A player who has finished the set-up, with the test game in place of FireRed
owner=$(adb shell stat -c %u /data/data/$app | tr -d '\r')
cat > "$out/player.json" <<'P'
{"onboarded":true,"useVoice":true,"useFace":true,"faceDone":true,"head_neutral":[0,0,0],"head_signs":{"x":1,"y":1,"r":1},"head":{"deadzoneDeg":5,"rangeDeg":12},
 "gestures":{"brows_up":{"signal":"browInnerUp","neutral":0.05,"peak":0.5,"on_level":0.45,"off_level":0.25}}}
P
adb shell mkdir -p $data/games; adb push "$out/player.json" $data/player.json >/dev/null; adb push "$game" $data/games/firered.gba >/dev/null
adb shell chown -R $owner:$owner $data; adb shell restorecon -R $data
adb shell am start -W -n $app/app.everplay.HomeActivity --ez still true; sleep 6; shot 2-home
adb shell am start -W -n $app/app.everplay.GbaActivity --es game firered; sleep 30; shot 3-game
front | grep -q GbaActivity || fail "the Game Boy game isn't open"
adb shell input gamepad keyevent BUTTON_A; sleep 3
seen "pad A" "a controller's A doesn't reach the game"
size=$(adb shell wm size | grep -oE "[0-9]+x[0-9]+" | tail -1); w=${size%x*}; h=${size#*x}
adb shell input swipe $((w * 85 / 100)) $((h * 70 / 100)) $((w * 85 / 100)) $((h * 70 / 100)) 1500 & sleep 0.7; shot 4-game-a; wait
sleep 20; seen "camera .* pictures a second" "the camera isn't watching during the game"
adb shell input tap $((w / 2)) $((h * 83 / 1000)); sleep 3; shot 4b-menu
tap "Save"; sleep 3; seen "saved true" "Save in the game's menu didn't keep the place"
adb shell input tap $((w / 2)) $((h * 83 / 1000)); sleep 3
tap "Save and exit"; sleep 4; shot 4c-after-exit
seen "save and exit" "Save and exit didn't leave the game"
front | grep -q HomeActivity || fail "Save and exit didn't go back to the home page"
adb shell ls -l $data/saves | tee "$out/saves.txt"; grep -q firered.place "$out/saves.txt" || fail "the place in the game wasn't kept"
adb shell am force-stop $app
adb shell am start -W -n $app/app.everplay.HomeActivity; sleep 3

# Zelda with an empty file in place of the game: the engine must start, look at it and say it isn't the game.
z=/sdcard/Android/data/$app/files
adb shell "mkdir -p $z && dd if=/dev/zero of=$z/OOT.z64 bs=1048576 count=32 2>/dev/null"
adb shell am force-stop $app
adb shell am start -W -n $app/app.everplay.HomeActivity; sleep 5
adb shell am start -W -n $app/app.everplay.HomeActivity --es play oot; sleep 90; shot 5-zelda
front | grep -q ZeldaActivity || fail "the Zelda engine isn't open"
sleep 15; shot 6-zelda-later
adb shell ls -la $z | tee "$out/zelda-files.txt"; adb pull $z/shipofharkinian.json "$out/" >/dev/null 2>&1; adb pull $z/logs "$out/zelda-logs" >/dev/null 2>&1
adb pull $data/logs/everplay.log "$out/everplay.log" >/dev/null
timeout 60 adb logcat -d > "$out/logcat.txt" || fail "the simulated phone stopped"
grep -q "heard\|listening\|mic" "$out/everplay.log" || echo "note: nothing about the microphone in the log"
grep -E "FATAL EXCEPTION|Fatal signal|UnsatisfiedLink" -A12 "$out/logcat.txt" | head -60
grep -qE "FATAL EXCEPTION.*|Fatal signal" "$out/logcat.txt" && grep -E "Process: $app|>>> $app" "$out/logcat.txt" && fail "something in the app crashed"
echo "--- app log"; tail -80 "$out/everplay.log"
[ $bad = 0 ] && echo "all good"
exit $bad
