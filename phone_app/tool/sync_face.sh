#!/usr/bin/env bash
# Copies the Stage 2 phone app (face scan, calibration, voice) into the Flutter web folder, unchanged.
set -euo pipefail
here="$(cd "$(dirname "$0")/.." && pwd)"
rm -rf "$here/web/face"
mkdir -p "$here/web/face"
cp -r "$here/../webapp/index.html" "$here/../webapp/style.css" "$here/../webapp/manifest.webmanifest" "$here/../webapp/js" "$here/web/face/"
