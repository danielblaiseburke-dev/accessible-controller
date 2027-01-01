#!/usr/bin/env bash
# Puts the test app together in dist/: our files, plus the public programs it uses at fixed versions.
# VOICE=<folder> uses a Vosk model that is already here instead of downloading it.
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p fetched && rm -rf dist
pack() {  # name version
  local to="fetched/$(basename "$1")-$2"
  if [ ! -d "$to" ]; then
    rm -rf "$to.part"; mkdir -p "$to.part"
    curl -fsSL --retry 4 "https://registry.npmjs.org/$1/-/$(basename "$1")-$2.tgz" | tar xz --strip-components=1 -C "$to.part"
    mv "$to.part" "$to"
  fi
}
pack vosk-browser 0.0.8
pack onnxruntime-web 1.31.1
pack @mediapipe/tasks-vision 1.5.0
pack @thenick775/mgba-wasm 2.7.1          # mGBA with a memory the 3D view can read (MPL-2.0)
if [ ! -f fetched/voice.tar.gz ]; then
  t="$(mktemp -d)"; name=vosk-model-small-en-us-0.15
  if [ -n "${VOICE:-}" ]; then cp -r "$VOICE" "$t/model"; else
    curl -fsSL --retry 4 -o "$t/m.zip" "https://alphacephei.com/vosk/models/$name.zip"
    unzip -q "$t/m.zip" -d "$t"; mv "$t/$name" "$t/model"
    printf '\n--frames-per-chunk=6\n' >> "$t/model/conf/model.conf"      # words are found sooner, as in the installed app
  fi
  tar czf fetched/voice.part -C "$t" model && mv fetched/voice.part fetched/voice.tar.gz; rm -rf "$t"
fi
if [ ! -f fetched/face_landmarker.task ]; then
  curl -fsSL --retry 4 -o fetched/face.part https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task
  mv fetched/face.part fetched/face_landmarker.task
fi
echo "64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff  fetched/face_landmarker.task" | sha256sum -c --quiet -

cp -r web dist
mkdir -p dist/mgba dist/ort dist/face/wasm
cp ../voice_helper/web/phone/{avc_core.mjs,avc_core.wasm,emulator.mjs,MGBA_LICENSE.txt,MGBA_SOURCE.txt} dist/mgba/
cp fetched/mgba-wasm-2.7.1/dist/{mgba.wrapper.js,mgba.js,mgba.wasm,mgba.data} dist/emerald/
cp fetched/voice.tar.gz dist/
cp fetched/vosk-browser-0.0.8/dist/vosk.js dist/
cp fetched/onnxruntime-web-1.31.1/dist/{ort.webgpu.min.mjs,ort-wasm-simd-threaded.asyncify.mjs,ort-wasm-simd-threaded.asyncify.wasm} dist/ort/
cp fetched/tasks-vision-1.5.0/vision_bundle.mjs fetched/face_landmarker.task dist/face/
cp fetched/tasks-vision-1.5.0/wasm/vision_wasm_internal.{js,wasm} dist/face/wasm/
python3 -I - <<'PY'
import hashlib, json
from pathlib import Path
root, files = Path("dist"), []
for p in sorted(root.rglob("*")):
    if p.is_file() and p.name != "sw.js":
        files.append({"path": "/" + p.relative_to(root).as_posix(), "size": p.stat().st_size, "hash": hashlib.sha256(p.read_bytes()).hexdigest()})
version = hashlib.sha256(json.dumps(files).encode()).hexdigest()[:7]
(root / "files.json").write_text(json.dumps({"version": version, "files": files}))
print(f"Version {version}: {len(files)} files, {sum(f['size'] for f in files) / 1e6:.0f} MB")
PY
