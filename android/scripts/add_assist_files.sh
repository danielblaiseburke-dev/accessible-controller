#!/usr/bin/env bash
# Puts AI Assist's vision models into a finished app. They learned from pictures of the games, so they are never in this
# public repository or its builds: this runs on the private machine that signs the app, just before zipalign and apksigner.
# Usage: add_assist_files.sh in.apk folder out.apk     folder: pokemon/{screen,people,things}.onnx, minish/{ground,people,things}.onnx + hud.npz
set -euo pipefail
in="$(realpath "$1")"; from="$(realpath "$2")"; out="$(realpath -m "$3")"; t="$(mktemp -d)"
for f in pokemon/{screen,people,things}.onnx minish/{ground,people,things}.onnx minish/hud.npz; do
  [ -s "$from/$f" ] || { echo "missing: $from/$f" >&2; exit 1; }
  install -D -m 644 "$from/$f" "$t/assets/assist/$f"
done
cp "$in" "$t/app.apk"
(cd "$t" && zip -q -0 -X -D -r app.apk assets && unzip -l app.apk | grep "assets/assist/")
mv "$t/app.apk" "$out"; rm -rf "$t"
echo "now: zipalign -p -f 4, then apksigner"
