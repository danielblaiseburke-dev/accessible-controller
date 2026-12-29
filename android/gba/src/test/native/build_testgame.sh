#!/usr/bin/env bash
# Builds our own little test game with clang. Usage: build_testgame.sh out.gba
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; t="$(mktemp -d)"
F="--target=armv4t-none-eabi -mcpu=arm7tdmi -marm -ffreestanding -nostdlib -Os"
clang $F -c "$here/start.s" -o "$t/s.o"
clang $F -c "$here/testgame.c" -o "$t/g.o"
LLD="$(command -v ld.lld || ls /usr/bin/ld.lld-* | tail -1)"; OBJ="$(command -v llvm-objcopy || ls /usr/bin/llvm-objcopy-* | tail -1)"
printf 'SECTIONS { . = 0x8000000; .text : { *(.start) *(.text*) *(.rodata*) } /DISCARD/ : { *(.ARM*) } }' > "$t/l.ld"
"$LLD" -T "$t/l.ld" "$t/s.o" "$t/g.o" -o "$t/g.elf"
"$OBJ" -O binary "$t/g.elf" "$1"
truncate -s 65536 "$1"
