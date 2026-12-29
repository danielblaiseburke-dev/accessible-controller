#!/usr/bin/env bash
# Fetches the two game engines at fixed versions and makes our small changes to the Zelda one.
# Neither is kept in this repository. No game files are fetched: the player brings their own.
set -euo pipefail
cd "$(dirname "$0")/.."
# RoboRich's cel-shaded version (github.com/roborich/Shipwright), brought to Android by Linkzenic
SOH_COMMIT=f6f3e135301dff3a4309c0089138d95f3811dcde
MGBA_COMMIT=b01b4455babc57f8c7f425783ac149e97eec1dd1
mkdir -p external

fetch() {  # name url commit
  if [ ! -d "external/$1/.git" ]; then git init -q "external/$1"; git -C "external/$1" remote add origin "$2"; fi
  git -C "external/$1" remote set-url origin "$2"
  git -C "external/$1" fetch -q --depth 1 origin "$3"
  git -C "external/$1" checkout -q -f FETCH_HEAD
}
fetch mgba https://github.com/mgba-emu/mgba.git "$MGBA_COMMIT"
fetch shipwright https://github.com/linkzenic/Shipwright-Ports.git "$SOH_COMMIT"
git -C external/shipwright submodule update -q --init --depth 1 --force
git -C external/shipwright/libultraship apply --ignore-whitespace --whitespace=nowarn ../patches/libultraship-touch-camera-active.patch
python3 scripts/patch_shipwright.py external/shipwright
