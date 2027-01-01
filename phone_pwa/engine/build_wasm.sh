#!/usr/bin/env bash
# Builds mGBA's GBA core plus avc_core.c to WebAssembly for the installed app.
# Needs the Emscripten SDK on PATH (source emsdk_env.sh). mGBA's own files are used unchanged.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
work="${WORK:-$here/../fetched/mgba-build}"
MGBA_COMMIT="${MGBA_COMMIT:-b01b445}"
mkdir -p "$work"
if [ ! -d "$work/mgba" ]; then
  git clone -q https://github.com/mgba-emu/mgba.git "$work/mgba"
fi
git -C "$work/mgba" checkout -q "$MGBA_COMMIT" 2>/dev/null || true
mkdir -p "$work/build"
(cd "$work/build" && emcmake cmake "$work/mgba" -DCMAKE_BUILD_TYPE=Release -DLIBMGBA_ONLY=ON \
  -DBUILD_STATIC=ON -DBUILD_SHARED=OFF -DM_CORE_GB=OFF -DDISABLE_DEPS=ON -DUSE_LUA=OFF -DUSE_FFMPEG=OFF \
  -DUSE_EDITLINE=OFF -DENABLE_DEBUGGERS=OFF -DENABLE_GDB_STUB=OFF -DUSE_LZMA=OFF -DUSE_ELF=OFF \
  -DUSE_MINIZIP=OFF -DUSE_LIBZIP=OFF -DENABLE_SCRIPTING=OFF -DBUILD_GL=OFF -DBUILD_GLES2=OFF \
  -DBUILD_GLES3=OFF -DUSE_EPOXY=OFF -DUSE_PTHREADS=OFF \
  -DCMAKE_C_FLAGS="-DDISABLE_THREADING -D_GNU_SOURCE -O2" >/dev/null && emmake make -j4 mgba >/dev/null)
out="$here/../everplay/mgba"
mkdir -p "$out"
# avc_core.c must see mGBA's structs exactly as the library was built, so use the library's own defines.
defs="$(sed -n 's/^C_DEFINES = //p' "$work/build/CMakeFiles/mgba.dir/flags.make")"
emcc -O3 "$here/avc_core.c" "$work/build/libmgba.a" \
  -I"$work/mgba/include" -I"$work/build/include" $defs -DDISABLE_THREADING -D_GNU_SOURCE \
  -sMODULARIZE=1 -sEXPORT_ES6=1 -sEXPORT_NAME=createAvcCore -sENVIRONMENT=web,worker,node \
  -sALLOW_MEMORY_GROWTH=1 -sEXPORTED_FUNCTIONS=_malloc,_free \
  -sEXPORTED_RUNTIME_METHODS=HEAPU8,HEAP16 \
  -o "$out/avc_core.mjs"
cp "$work/mgba/LICENSE" "$out/MGBA_LICENSE.txt"
echo "mGBA source: https://github.com/mgba-emu/mgba commit $MGBA_COMMIT (unchanged)" > "$out/MGBA_SOURCE.txt"
ls -la "$out"
