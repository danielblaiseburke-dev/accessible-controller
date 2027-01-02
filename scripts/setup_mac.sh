#!/bin/bash
# One-time setup on macOS. Run from the repo folder:  bash scripts/setup_mac.sh
set -euo pipefail

PY=$(command -v python3.12 || command -v python3.13 || command -v python3 || true)
if [ -z "$PY" ] || ! "$PY" -c 'import sys; sys.exit(0 if sys.version_info >= (3, 11) else 1)'; then
  echo "Python 3.11 or newer is needed. Install it from https://www.python.org/downloads/macos/ and run this again."
  exit 1
fi

"$PY" -m venv .venv
.venv/bin/pip install --upgrade pip -q
.venv/bin/pip install -r requirements.txt -q

MODEL=vosk-model-small-en-us-0.15
if [ ! -d "models/$MODEL" ]; then
  mkdir -p models
  curl -L -o "models/$MODEL.zip" "https://alphacephei.com/vosk/models/$MODEL.zip"
  (cd models && unzip -q "$MODEL.zip" && rm "$MODEL.zip")
  echo "--frames-per-chunk=6" >> "models/$MODEL/conf/model.conf"   # hear words sooner
fi

FACE=models/face_landmarker.task      # face and head control
if [ ! -f "$FACE" ]; then
  curl -fL -o "$FACE.part" "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task"
  mv "$FACE.part" "$FACE"
fi

cat > play.command <<'EOS'
#!/bin/bash
cd "$(dirname "$0")"
.venv/bin/python -m voice_helper --keyboard "$@"
EOS
cat > Everplay.command <<'EOS'
#!/bin/bash
cd "$(dirname "$0")"
.venv/bin/python -m voice_helper --app
EOS

cat > "Check controller.command" <<'EOS'
#!/bin/bash
cd "$(dirname "$0")"
.venv/bin/python -m voice_helper.pad_check "$@"
EOS
chmod +x play.command Everplay.command "Check controller.command"

# macOS only shows its camera question when the camera is opened this way, not from inside the app.
if [ -z "${CI:-}" ]; then
  echo "macOS may now ask to use the microphone and the camera. Choose Allow for both."
  .venv/bin/python scripts/mac_allow.py || true
fi
echo "Done. Double-click Everplay.command to start Everplay, and 'Check controller.command' to test it without a game."
