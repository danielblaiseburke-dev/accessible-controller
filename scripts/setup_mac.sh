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

cat > play.command <<'EOS'
#!/bin/bash
cd "$(dirname "$0")"
.venv/bin/python -m voice_helper --keyboard "$@"
EOS
chmod +x play.command
echo "Done. Double-click play.command (or run ./play.command) to start the voice helper."
