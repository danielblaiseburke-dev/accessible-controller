# Builds dist\VoiceHelper\VoiceHelper.exe (Stage 1) and dist\FaceHelper\FaceHelper.exe (Stage 2)
# on Windows, with the config, models and ViGEmBus driver installer next to each.
# Run from the repo root in PowerShell:  .\scripts\build_windows.ps1
$ErrorActionPreference = "Stop"

python -m pip install -r requirements-dev.txt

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

pyinstaller --noconfirm --name VoiceHelper --console --paths . --paths vendor `
    --collect-binaries vosk --collect-data vosk `
    --hidden-import vgamepad --hidden-import vgamepad.win.virtual_gamepad `
    --add-binary "vendor\vgamepad\win\vigem\client\x64\ViGEmClient.dll;vgamepad\win\vigem\client\x64" `
    scripts\run_helper.py

Copy-Item -Recurse -Force config dist\VoiceHelper\config
New-Item -ItemType Directory -Force dist\VoiceHelper\models | Out-Null
Copy-Item -Recurse -Force "models\$model" "dist\VoiceHelper\models\$model"
Copy-Item -Force "vendor\vgamepad\win\vigem\install\x64\ViGEmBusSetup_x64.msi" dist\VoiceHelper\
Copy-Item -Force docs\STAGE1_SETUP.md dist\VoiceHelper\
Write-Host "Built dist\VoiceHelper\VoiceHelper.exe"

# ---- Stage 2: FaceHelper.exe (face + head, and the voice words with --voice) ----
$face = "face_landmarker.task"
if (-not (Test-Path "models\$face")) {
    Invoke-WebRequest "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/$face" -OutFile "models\$face"
}
if ((Get-FileHash "models\$face" -Algorithm SHA256).Hash -ne "64184E229B263107BC2B804C6625DB1341FF2BB731874B0BCC2FE6544E0BC9FF") { throw "face model checksum mismatch" }

pyinstaller --noconfirm --name FaceHelper --console --paths . --paths vendor `
    --collect-all mediapipe --exclude-module tkinter --exclude-module PyQt5 --exclude-module PySide6 `
    --collect-binaries vosk --collect-data vosk `
    --collect-all imageio_ffmpeg --collect-submodules openai `
    --add-data "face_helper\web;face_helper\web" `
    --hidden-import vgamepad --hidden-import vgamepad.win.virtual_gamepad `
    --add-binary "vendor\vgamepad\win\vigem\client\x64\ViGEmClient.dll;vgamepad\win\vigem\client\x64" `
    scripts\run_face_helper.py

Copy-Item -Recurse -Force config dist\FaceHelper\config
New-Item -ItemType Directory -Force dist\FaceHelper\models, dist\FaceHelper\profiles | Out-Null
Copy-Item -Force "models\$face" "dist\FaceHelper\models\$face"
Copy-Item -Recurse -Force "models\$model" "dist\FaceHelper\models\$model"
Copy-Item -Force "vendor\vgamepad\win\vigem\install\x64\ViGEmBusSetup_x64.msi" dist\FaceHelper\
Copy-Item -Force docs\STAGE2_SETUP.md dist\FaceHelper\
Write-Host "Built dist\FaceHelper\FaceHelper.exe"
