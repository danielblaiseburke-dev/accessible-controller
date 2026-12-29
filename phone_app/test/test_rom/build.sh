#!/usr/bin/env bash
# Assembles test_rom.s into test_rom.bin (our own program; .bin so it is never mistaken for a game file) (needs llvm-mc with the ARM target and llvm-objcopy).
set -euo pipefail
cd "$(dirname "$0")"
llvm-mc -triple=armv4t-none-eabi -filetype=obj test_rom.s -o test_rom.o
${OBJCOPY:-llvm-objcopy} -O binary test_rom.o test_rom.bin
rm test_rom.o
ls -la test_rom.bin
