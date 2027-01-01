#!/usr/bin/env bash
# Puts both apps together, Everplay in dist-everplay/ and Everplay Test in dist/: our files, plus the public programs it uses at fixed versions.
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
  # The same file every time it is made, or every phone would fetch these 40 MB again.
  tar c --sort=name --mtime=@0 --owner=0 --group=0 --numeric-owner --mode=u=rwX,go=rX -C "$t" model | gzip -n > fetched/voice.part && mv fetched/voice.part fetched/voice.tar.gz; rm -rf "$t"
fi
if [ ! -f fetched/face_landmarker.task ]; then
  curl -fsSL --retry 4 -o fetched/face.part https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task
  mv fetched/face.part fetched/face_landmarker.task
fi
# Dolphin, the Wii engine (GPL, everplay/wii/engine-source.txt). Everplay fetches it only on phones that play a Wii game (wii/keep.js).
WII=retrom-core-ga907b37f3b9d-r5 WII_SUM=424215dd35f0e05e7d34769fbdb8711d72ac694b0c6e8177f497da031ce0d1f6
if [ ! -d "fetched/$WII" ]; then
  rm -rf "fetched/$WII.part"; mkdir -p "fetched/$WII.part"
  for f in LICENSE dolphin-audio-worklet.mjs dolphin-core-upstream.js dolphin-core-upstream.wasm dolphin-retrom.mjs dolphin-worker.mjs; do
    curl -fsSL --retry 4 -o "fetched/$WII.part/$f" "https://github.com/retrom-project/wasm-dolphin/releases/download/$WII/$f"
  done
  mv "fetched/$WII.part" "fetched/$WII"
fi
[ "$(cd "fetched/$WII" && LC_ALL=C sha256sum * | sha256sum | cut -d' ' -f1)" = "$WII_SUM" ] || { echo "The Wii engine isn't the one we checked"; exit 1; }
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

# Everplay itself: the Android app's own pages (built from voice_helper/web), on top of what everplay/ brings.
rm -rf dist-everplay
cp -r everplay dist-everplay
mkdir -p dist-everplay/everplay dist-everplay/face
cp web/{app.css,logo.svg,icon-192.png,icon-512.png,lexend.woff2,sw.js,update.js,report.js} dist/vosk.js dist/voice.tar.gz dist-everplay/
cp -r dist/face/. dist-everplay/face/
mkdir -p dist-everplay/wii/engine && cp "fetched/$WII"/* dist-everplay/wii/engine/
patch -s -p1 -d dist-everplay/wii/engine < everplay/wii/engine.patch && rm dist-everplay/wii/engine.patch
cp -r dist-everplay/wii dist/        # Everplay Test's Wii speed check
(cd .. && python3 scripts/build_preview.py phone_pwa/dist-everplay/everplay/index.html --phone --all-consoles)
mkdir -p dist-everplay/everplay/static/phone/js
cp ../webapp/js/{calibrate.js,scan.js} dist-everplay/everplay/static/phone/js/
rm dist-everplay/everplay/static/phone/{avc_core.mjs,avc_core.wasm,emulator.mjs}        # everplay/mgba is the newer one
python3 -I - <<'PY'
import hashlib, json, re, shutil
from pathlib import Path
page = Path("dist-everplay/everplay/index.html")
html = page.read_text(encoding="utf-8")
games = json.dumps(json.loads(Path("../android/app/src/main/assets/controls.json").read_text(encoding="utf-8"))).replace("</", "<\\/")
def put(old, new):
    global html
    assert old in html, f"The pages changed: {old!r} is gone"
    html = html.replace(old, new, 1)
put("<head>", f"""<head><script>window.EVERPLAY_GAMES = {games};</script><script src="/play/native.js"></script><link rel="stylesheet" href="/play/game.css"><link rel="manifest" href="/manifest.webmanifest">""")
put('content="width=device-width, initial-scale=1"', 'content="width=device-width, initial-scale=1, viewport-fit=cover"')
put("<title>Accessible Controller</title>", "<title>Everplay</title>")
html = re.sub(r'<meta name="claude:search"[^>]*>', "", html)
page.write_text(html, encoding="utf-8")
engine = [{"name": p.name, "size": p.stat().st_size, "hash": hashlib.sha256(p.read_bytes()).hexdigest()} for p in sorted(Path("dist-everplay/wii/engine").iterdir()) if p.suffix in (".js", ".mjs", ".wasm")]
for name in ("dist", "dist-everplay"): Path(name, "wii/engine.json").write_text(json.dumps({"files": engine}))
shutil.rmtree("dist-everplay/wii")      # Everplay itself gets Wii games with pull request 25; until then only Everplay Test has the engine
for name in ("dist", "dist-everplay"):
    root, files = Path(name), []
    for p in sorted(root.rglob("*")):
        if p.is_file() and p.name != "sw.js" and "engine" not in p.relative_to(root).parts:
            files.append({"path": "/" + p.relative_to(root).as_posix(), "size": p.stat().st_size, "hash": hashlib.sha256(p.read_bytes()).hexdigest()})
    version = hashlib.sha256(json.dumps(files).encode()).hexdigest()[:7]
    (root / "files.json").write_text(json.dumps({"version": version, "files": files}))
    print(f"{name} {version}: {len(files)} files, {sum(f['size'] for f in files) / 1e6:.0f} MB")
PY
