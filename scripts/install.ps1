# Installs (or reinstalls) the Accessible Controller app for the current Windows user.
#
# Paste this into PowerShell (no admin needed, except once for the controller driver):
#   irm https://github.com/danielblaiseburke-dev/accessible-controller/releases/latest/download/install.ps1 | iex
#
# What it does:
#   1. Downloads the newest AccessibleController-windows.zip from GitHub Releases.
#   2. Unpacks it to %LOCALAPPDATA%\AccessibleController\versions\<version>.
#   3. Adds Desktop and Start menu shortcuts.
#   4. Installs the ViGEmBus controller driver if it isn't there yet (one admin prompt).
#   5. Opens the app. From then on the app updates itself.
# Profiles and settings in %APPDATA%\VoiceHelper are never touched.

$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"   # makes Invoke-WebRequest much faster
$repo = "danielblaiseburke-dev/accessible-controller"
$root = Join-Path $env:LOCALAPPDATA "AccessibleController"
$asset = "AccessibleController-windows.zip"

Write-Host "Looking for the newest Accessible Controller..." -ForegroundColor Cyan
$releases = Invoke-RestMethod "https://api.github.com/repos/$repo/releases?per_page=30" -Headers @{ "User-Agent" = "accessible-controller-installer" }
$best = $null; $bestKey = $null
foreach ($r in $releases) {
    if ($r.draft) { continue }
    if ($r.tag_name -notmatch '^app-v(\d+)\.(\d+)\.(\d+)-b(\d+)$') { continue }
    $key = [int]$Matches[1] * 1e9 + [int]$Matches[2] * 1e6 + [int]$Matches[3] * 1e4 + [int]$Matches[4]
    $zip = $r.assets | Where-Object { $_.name -eq $asset } | Select-Object -First 1
    if ($zip -and ($null -eq $bestKey -or $key -gt $bestKey)) { $best = @{ tag = $r.tag_name; url = $zip.browser_download_url }; $bestKey = $key }
}
if (-not $best) { throw "No app release found on GitHub yet." }

$target = Join-Path $root "versions\$($best.tag)"
$exe = Join-Path $target "AccessibleController.exe"
if (-not (Test-Path $exe)) {
    Write-Host "Downloading $($best.tag)..." -ForegroundColor Cyan
    New-Item -ItemType Directory -Force (Join-Path $root "downloads") | Out-Null
    $zipPath = Join-Path $root "downloads\$($best.tag).zip"
    Invoke-WebRequest $best.url -OutFile $zipPath
    $partial = "$target.partial"
    if (Test-Path $partial) { Remove-Item -Recurse -Force $partial }
    Expand-Archive $zipPath -DestinationPath $partial
    Remove-Item $zipPath
    if (Test-Path $target) { Remove-Item -Recurse -Force $target }
    Rename-Item $partial (Split-Path $target -Leaf)
}
Set-Content -Path (Join-Path $root "current.txt") -Value $best.tag -Encoding ascii

$shell = New-Object -ComObject WScript.Shell
foreach ($dir in @([Environment]::GetFolderPath("Desktop"), (Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs"))) {
    $s = $shell.CreateShortcut((Join-Path $dir "Accessible Controller.lnk"))
    $s.TargetPath = $exe; $s.WorkingDirectory = $target; $s.IconLocation = "$exe,0"
    $s.Description = "Accessible Controller"; $s.Save()
}
Write-Host "Shortcuts added to the Desktop and Start menu." -ForegroundColor Green

if (-not (Get-Service -Name ViGEmBus -ErrorAction SilentlyContinue)) {
    $msi = Join-Path $target "ViGEmBusSetup_x64.msi"
    if (Test-Path $msi) {
        Write-Host "Installing the ViGEmBus controller driver (Windows will ask for permission)..." -ForegroundColor Cyan
        Start-Process msiexec.exe -ArgumentList "/i `"$msi`" /passive /norestart" -Verb RunAs -Wait
    }
}

Write-Host "Opening Accessible Controller $($best.tag)." -ForegroundColor Green
Start-Process $exe -WorkingDirectory $target
