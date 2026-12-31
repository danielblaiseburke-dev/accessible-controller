#!/usr/bin/env bash
# Publishes a signed app and the current pages, so the phone gets them by itself (Daniel, 31 Dec).
# Runs on the private machine that signs the app, after add_assist_files.sh, zipalign and apksigner, because
# the signed app holds AI Assist's vision files, which never go to the public repository or its builds.
#
#   PROJECT=my-everplay bash cloud/everplay/publish.sh Everplay-0.1.20.apk 20 [tester@gmail.com]
#
# Uploads app/everplay-<number>.apk and pages/<hash>.zip to the private bucket, then latest.json, which the
# updates server reads. The pages say which app number they need, so an older app keeps its own pages.
# With a tester address and the firebase command installed, it also sends the build through App Distribution.
set -euo pipefail
: "${PROJECT:?set PROJECT to the project ID}"
apk="$(realpath "$1")"; number="$2"; tester="${3:-}"
BUCKET="gs://$PROJECT-everplay"
repo="$(cd "$(dirname "$0")/../.." && pwd)"
t="$(mktemp -d)"; trap 'rm -rf "$t"' EXIT
[[ "$number" =~ ^[0-9]+$ ]] || { echo "the app number is a whole number, like 20" >&2; exit 1; }
unzip -tq "$apk" >/dev/null || { echo "not an app file: $apk" >&2; exit 1; }

# The pages, built the same way as inside the app (android/app/build.gradle: everplayPages, sharedAssets)
mkdir -p "$t/pages/everplay/static/phone/js"
python3 "$repo/scripts/build_preview.py" "$t/pages/everplay/index.html" --phone --all-consoles >/dev/null
cp "$repo/webapp/js/calibrate.js" "$repo/webapp/js/scan.js" "$t/pages/everplay/static/phone/js/"
(cd "$t/pages" && find everplay -type f -exec touch -d '1981-01-01 01:01' {} + && zip -q -X -r -D "$t/pages.zip" everplay)
psha=$(sha256sum "$t/pages.zip" | cut -d' ' -f1); pver="${psha:0:12}"
asha=$(sha256sum "$apk" | cut -d' ' -f1); asize=$(stat -c %s "$apk")

gcloud storage cp --quiet "$apk" "$BUCKET/app/everplay-$number.apk"
gcloud storage cp --quiet "$t/pages.zip" "$BUCKET/pages/$pver.zip"
python3 - "$t/latest.json" <<P
import json, sys, time
json.dump({"published": int(time.time()),
           "app": {"version": $number, "sha256": "$asha", "size": $asize, "file": "app/everplay-$number.apk"},
           "pages": {"version": "$pver", "minApp": $number, "sha256": "$psha", "file": "pages/$pver.zip"}},
          open(sys.argv[1], "w"), indent=1)
P
gcloud storage cp --quiet --cache-control=no-store "$t/latest.json" "$BUCKET/latest.json"
# Keep the three newest apps; older ones are only storage
gcloud storage ls "$BUCKET/app/" | sort -t- -k2 -n | head -n -3 | xargs -r gcloud storage rm --quiet

if [ -n "$tester" ] && command -v firebase >/dev/null; then
  appid=$(python3 -c "import json,sys; print(json.load(open('$repo/android/app/google-services.json'))['client'][0]['client_info']['mobilesdk_app_id'])" 2>/dev/null || true)
  [ -n "$appid" ] && firebase appdistribution:distribute "$apk" --app "$appid" --testers "$tester" --release-notes "Everplay $number"
fi
echo "Published app $number and pages $pver. The phone picks them up the next time Everplay opens."
