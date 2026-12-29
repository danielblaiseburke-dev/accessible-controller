#!/usr/bin/env bash
# Packs the Zelda engine's own pictures and shaders into external/pieces/soh.o2r, with the engine's own tool.
# Nothing from a game file goes in. Runs on Linux; the libraries it needs are in the workflow.
set -euo pipefail
cd "$(dirname "$0")/.."
cmake -S external/shipwright -B external/host -G Ninja -DCMAKE_BUILD_TYPE=Release \
  -DCMAKE_C_COMPILER_LAUNCHER=ccache -DCMAKE_CXX_COMPILER_LAUNCHER=ccache >/dev/null
cmake --build external/host --target GenerateSohOtr 2>&1 | tail -4
python3 - <<'P'
import sys, zipfile
names = set(zipfile.ZipFile("external/shipwright/soh/soh.o2r").namelist())
want = {f"textures/wind-waker/clouds/{n}" for n in ("cloud_mae", "cloud_naka", "cloudtx_01", "cloudtx_02", "cloudtx_03")}
missing = sorted(want - names) + ([] if any("shaders/" in n for n in names) else ["shaders"])
sys.exit("missing: " + ", ".join(missing) if missing else 0)
P
mkdir -p external/pieces && cp external/shipwright/soh/soh.o2r external/pieces/
ls -l external/pieces
