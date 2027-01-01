#!/usr/bin/env bash
# Rebuilds web/emerald/emerald.js. Only needed after changing play.ts: the result is kept in the repository, so Cloud Shell needs no Node.
#   bash phone_pwa/emerald/build.sh <folder with emerald-lab at the commit below, after npm ci>
set -euo pipefail
COMMIT=41b910e3fd98b22ddb49a6260bacbca4dd5eb4e0
here="$(cd "$(dirname "$0")" && pwd)"; cd "$1"
[ "$(git rev-parse HEAD)" = "$COMMIT" ] || { echo "Needs emerald-lab at $COMMIT"; exit 1; }
cp "$here/play.ts" src/play.ts
npx tsc --noEmit
node --input-type=module -e "
import { build } from 'vite';
await build({ configFile: false, publicDir: false, logLevel: 'warn', build: { outDir: '$here/out', emptyOutDir: true, target: 'es2022', modulePreload: false, lib: { entry: 'src/play.ts', formats: ['es'], fileName: () => 'emerald.js' } } });"
{ echo "/* 3D view: Emerald Lab, github.com/NathanMabasa/emerald-lab, MIT, see LICENSE.txt. Source of this screen: phone_pwa/emerald/play.ts */"; cat "$here/out/emerald.js"; } > "$here/../web/emerald/emerald.js"
cp LICENSE "$here/../web/emerald/LICENSE.txt"; rm -r "$here/out"
