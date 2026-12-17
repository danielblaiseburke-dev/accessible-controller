# Builds dist\VoiceHelper\VoiceHelper.exe on Windows, with the config and speech model next to it.
# Run from the repo root in PowerShell:  .\scripts\build_windows.ps1
$ErrorActionPreference = "Stop"

python -m pip install -r requirements-dev.txt

$model = "vosk-model-small-en-us-0.15"
if (-not (Test-Path "models\$model")) {
    New-Item -ItemType Directory -Force models | Out-Null
    Invoke-WebRequest "https://alphacephei.com/vosk/models/$model.zip" -OutFile "models\$model.zip"
    Expand-Archive "models\$model.zip" -DestinationPath models
    Remove-Item "models\$model.zip"
}

pyinstaller --noconfirm --name VoiceHelper --console `
    --collect-binaries vosk --collect-data vosk `
    --collect-binaries vgamepad --collect-data vgamepad `
    scripts\run_helper.py

Copy-Item -Recurse -Force config dist\VoiceHelper\config
Copy-Item -Recurse -Force "models\$model" "dist\VoiceHelper\models\$model"
Write-Host "Built dist\VoiceHelper\VoiceHelper.exe"
