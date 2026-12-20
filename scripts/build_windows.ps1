# Builds dist\VoiceHelper\VoiceHelper.exe on Windows, with the config, speech model
# and ViGEmBus driver installer next to it.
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

# --paths . : run_helper.py sits in scripts\, so PyInstaller can't find the voice_helper
# package on its own (v0.1 exe failed with "No module named 'voice_helper'").
# The helper imports sounddevice, vosk and its own modules lazily, so name them explicitly.
pyinstaller --noconfirm --name VoiceHelper --console --paths . --paths vendor `
    --collect-submodules voice_helper `
    --hidden-import sounddevice --collect-all _sounddevice_data `
    --hidden-import vosk --collect-binaries vosk --collect-data vosk `
    --hidden-import vgamepad --hidden-import vgamepad.win.virtual_gamepad `
    --add-binary "vendor\vgamepad\win\vigem\client\x64\ViGEmClient.dll;vgamepad\win\vigem\client\x64" `
    scripts\run_helper.py

Copy-Item -Recurse -Force config dist\VoiceHelper\config
New-Item -ItemType Directory -Force dist\VoiceHelper\models | Out-Null
Copy-Item -Recurse -Force "models\$model" "dist\VoiceHelper\models\$model"
Copy-Item -Force "vendor\vgamepad\win\vigem\install\x64\ViGEmBusSetup_x64.msi" dist\VoiceHelper\
Copy-Item -Force docs\STAGE1_SETUP.md dist\VoiceHelper\
Write-Host "Built dist\VoiceHelper\VoiceHelper.exe"
