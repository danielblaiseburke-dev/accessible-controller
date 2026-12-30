#!/usr/bin/env bash
# Fetches the files the app listens and looks with. They are put inside the app, so it never needs the internet.
set -euo pipefail
cd "$(dirname "$0")/../app/src/main/assets"
if [ ! -f model/conf/model.conf ]; then
  name=vosk-model-small-en-us-0.15
  t="$(mktemp -d)"
  curl -fsSL --retry 4 -o "$t/m.zip" "https://alphacephei.com/vosk/models/$name.zip"
  unzip -q "$t/m.zip" -d "$t"
  rm -rf model && mv "$t/$name" model
  # Smaller steps: words are found sooner (measured in the voice tuning of 25 December)
  grep -q frames-per-chunk model/conf/model.conf || printf '\n--frames-per-chunk=6\n' >> model/conf/model.conf
fi
if [ ! -f face_landmarker.task ]; then
  curl -fsSL --retry 4 -o face.new https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task
  mv face.new face_landmarker.task
fi
echo "64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff  face_landmarker.task" | sha256sum -c -
# AI Assist's reading of menus (PP-OCR, Apache 2.0), the same files as in the Windows app, taken out of the RapidOCR package.
# Its vision models aren't public: scripts/add_assist_files.sh puts them into the finished app.
if [ ! -f assist/reading/text_read.onnx ]; then
  t="$(mktemp -d)"; mkdir -p assist/reading
  curl -fsSL --retry 4 -o "$t/r.zip" https://files.pythonhosted.org/packages/b7/ef/0df9a58310895ab357f85df67935af6a8fb98f0965c7476cee6fcb966a7e/rapidocr_onnxruntime-1.2.3-py3-none-any.whl
  unzip -q -j "$t/r.zip" 'rapidocr_onnxruntime/models/*' -d "$t"
  mv "$t/ch_PP-OCRv3_det_infer.onnx" assist/reading/text_find.onnx
  mv "$t/ch_PP-OCRv3_rec_infer.onnx" assist/reading/text_read.onnx
fi
sha256sum -c - <<'SUMS'
3439588c030faea393a54515f51e983d8e155b19a2e8aba7891934c1cf0de526  assist/reading/text_find.onnx
897a3ededb38fee0dae2c1ccee38241f37df202c9509e3abca02e9217c5ee615  assist/reading/text_read.onnx
SUMS
