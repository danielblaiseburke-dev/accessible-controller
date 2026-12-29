#!/usr/bin/env bash
# A copy of the app that the simulated phone can run. Usage: for_simulator.sh in.apk out.apk
# Its ARM translation doesn't know two instructions in the voice library, "send event local" and "wait for event", hints that
# real phones know. In this copy only, they become "do nothing". The app for the real phone stays as it is.
set -euo pipefail
in="$(realpath "$1")"; out="$(realpath -m "$2")"; t="$(mktemp -d)"; lib=lib/arm64-v8a/libvosk.so
tools="$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)"
cp "$in" "$t/app.apk"; cd "$t"; unzip -q app.apk "$lib"
python3 - "$lib" <<'P'
import sys
d = bytearray(open(sys.argv[1], "rb").read()); n = 0
for i in range(0, len(d) - 3, 4):
    if d[i:i + 4] in (b"\xbf\x20\x03\xd5", b"\x5f\x20\x03\xd5"): d[i:i + 4] = b"\x1f\x20\x03\xd5"; n += 1
print("changed", n)
open(sys.argv[1], "wb").write(d)
P
zip -q app.apk "$lib"
"$tools/zipalign" -p -f 4 app.apk aligned.apk
keytool -genkeypair -keystore k -storepass testing -alias t -keyalg RSA -keysize 2048 -validity 30 -dname CN=test 2>/dev/null
"$tools/apksigner" sign --ks k --ks-pass pass:testing --out "$out" aligned.apk
