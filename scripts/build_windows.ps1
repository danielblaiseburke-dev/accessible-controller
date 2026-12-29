# Builds dist\AccessibleController\AccessibleController.exe on Windows, with the app window,
# config, speech model and ViGEmBus driver installer next to it.
# Run from the repo root in PowerShell:  .\scripts\build_windows.ps1 [-Build 42]
param([int]$Build = 0)
$ErrorActionPreference = "Stop"

python -m pip install -r requirements-dev.txt pillow

# Build number: every pushed build gets a higher one, which is how the app knows an update is newer.
"BUILD = $Build" | Set-Content -Encoding ascii voice_helper\_build.py

# vgamepad: use its source package directly. "pip install vgamepad" would launch the
# ViGEmBus installer window, which hangs unattended builds.
$vg = "vgamepad-0.2.0"
if (-not (Test-Path "vendor\vgamepad")) {
    New-Item -ItemType Directory -Force vendor | Out-Null
    # Plain download: even "pip download" runs vgamepad's setup.py, which starts the installer.
    Invoke-WebRequest "https://files.pythonhosted.org/packages/06/a5/990701a89ea8d7528a269c2be1ba71d888de38a762a1b0f8d8eae4c2be62/vgamepad-0.2.0.tar.gz" -OutFile "vendor\$vg.tar.gz"
    if ((Get-FileHash "vendor\$vg.tar.gz" -Algorithm SHA256).Hash -ne "6AC247E6441E194A0277B46F6F9ABC02D7995DE5ED8DC495B67EDDD214364A88") { throw "vgamepad download checksum mismatch" }
    tar -xzf "vendor\$vg.tar.gz" -C vendor
    Move-Item "vendor\$vg\vgamepad" "vendor\vgamepad"
    Remove-Item -Recurse -Force "vendor\$vg", "vendor\$vg.tar.gz"
}
$env:PYTHONPATH = (Resolve-Path vendor).Path

$model = "vosk-model-small-en-us-0.15"
if (-not (Test-Path "models\$model")) {
    New-Item -ItemType Directory -Force models | Out-Null
    Invoke-WebRequest "https://alphacephei.com/vosk/models/$model.zip" -OutFile "models\$model.zip"
    Expand-Archive "models\$model.zip" -DestinationPath models
    Remove-Item "models\$model.zip"
}

# Let the recogniser answer every 60 ms of speech instead of every 210 ms: words are heard sooner.
$conf = "models\$model\conf\model.conf"
if (-not (Select-String -Path $conf -Pattern "frames-per-chunk" -Quiet)) {
    [IO.File]::AppendAllText((Resolve-Path $conf).Path, "--frames-per-chunk=6`n")
}

# Face and head tracking model (MediaPipe Face Landmarker), next to the speech model.
$face = "models\face_landmarker.task"
if (-not (Test-Path $face)) {
    New-Item -ItemType Directory -Force models | Out-Null
    Invoke-WebRequest "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task" -OutFile $face
}
if ((Get-FileHash $face -Algorithm SHA256).Hash -ne "64184E229B263107BC2B804C6625DB1341FF2BB731874B0BCC2FE6544E0BC9FF") { throw "face model checksum mismatch" }

# Reading words on the game's screen (PP-OCR models, Apache 2.0), taken out of the RapidOCR package.
$read = @{ "text_find.onnx" = @("ch_PP-OCRv3_det_infer.onnx", "3439588C030FAEA393A54515F51E983D8E155B19A2E8ABA7891934C1CF0DE526");
           "text_read.onnx" = @("ch_PP-OCRv3_rec_infer.onnx", "897A3EDEDB38FEE0DAE2C1CCEE38241F37DF202C9509E3ABCA02E9217C5EE615") }
if (-not (Test-Path "models\text_read.onnx")) {
    Invoke-WebRequest "https://files.pythonhosted.org/packages/b7/ef/0df9a58310895ab357f85df67935af6a8fb98f0965c7476cee6fcb966a7e/rapidocr_onnxruntime-1.2.3-py3-none-any.whl" -OutFile "models\rapidocr.zip"
    Expand-Archive "models\rapidocr.zip" -DestinationPath "models\rapidocr"
    foreach ($f in $read.Keys) { Move-Item "models\rapidocr\rapidocr_onnxruntime\models\$($read[$f][0])" "models\$f" }
    Remove-Item -Recurse -Force "models\rapidocr", "models\rapidocr.zip"
}
foreach ($f in $read.Keys) { if ((Get-FileHash "models\$f" -Algorithm SHA256).Hash -ne $read[$f][1]) { throw "$f checksum mismatch" } }

New-Item -ItemType Directory -Force build | Out-Null
python scripts\make_icon.py build\icon.ico

# --paths . : run_helper.py sits in scripts\, so PyInstaller can't find the voice_helper
# package on its own (v0.1 exe failed with "No module named 'voice_helper'").
# The app imports sounddevice, vosk, pynput and its own modules lazily, so name them explicitly.
# --console keeps the command-line options working; the app hides its console window itself.
# Google sign-in identifiers (written by CI from repo secrets; never committed).
$cloudData = @()
if (Test-Path voice_helper\cloud_config.json) { $cloudData = @("--add-data", "voice_helper\cloud_config.json;voice_helper") }

pyinstaller --noconfirm --name AccessibleController --console --icon build\icon.ico --paths . --paths vendor `
    --collect-submodules voice_helper `
    --add-data "voice_helper\web;voice_helper\web" @cloudData `
    --hidden-import sounddevice --collect-all _sounddevice_data `
    --hidden-import vosk --collect-binaries vosk --collect-data vosk `
    --hidden-import vgamepad --hidden-import vgamepad.win.virtual_gamepad `
    --hidden-import pynput.keyboard._win32 --hidden-import pynput.mouse._win32 `
    --hidden-import PIL.ImageGrab --hidden-import PIL.JpegImagePlugin --hidden-import PIL.PngImagePlugin `
    --collect-submodules anthropic `
    --hidden-import onnxruntime --collect-binaries onnxruntime `
    --hidden-import sherpa_onnx --collect-all sherpa_onnx `
    --collect-submodules face_helper --collect-all mediapipe --collect-all imageio_ffmpeg --collect-submodules openai `
    --add-binary "vendor\vgamepad\win\vigem\client\x64\ViGEmClient.dll;vgamepad\win\vigem\client\x64" `
    scripts\run_helper.py

$dist = "dist\AccessibleController"
Copy-Item -Recurse -Force config "$dist\config"
New-Item -ItemType Directory -Force "$dist\models" | Out-Null
Copy-Item -Recurse -Force "models\$model" "$dist\models\$model"
Copy-Item -Force $face "$dist\models\face_landmarker.task"
foreach ($f in $read.Keys) { Copy-Item -Force "models\$f" "$dist\models\$f" }
Copy-Item -Force "vendor\vgamepad\win\vigem\install\x64\ViGEmBusSetup_x64.msi" $dist
Copy-Item -Force docs\APP.md $dist\README.md
Write-Host "Built $dist\AccessibleController.exe (build $Build)"
