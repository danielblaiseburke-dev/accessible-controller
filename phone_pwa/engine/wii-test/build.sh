#!/usr/bin/env bash
# Rebuilds test/testwii.dol. Needs devkitPPC and libogc (the devkitpro/devkitppc container has both).
set -euo pipefail
cd "$(dirname "$0")"
: "${DEVKITPRO:=/opt/devkitpro}"; export PATH="$DEVKITPRO/devkitPPC/bin:$DEVKITPRO/tools/bin:$PATH"; t="$(mktemp -d)"
powerpc-eabi-gcc -DGEKKO -mrvl -mcpu=750 -meabi -mhard-float -O2 -I"$DEVKITPRO/libogc/include" main.c -L"$DEVKITPRO/libogc/lib/wii" -lwiiuse -lbte -logc -lm -Wl,--gc-sections -s -o "$t/a.elf"
elf2dol "$t/a.elf" ../../test/testwii.dol; rm -r "$t"; ls -l ../../test/testwii.dol
