#!/usr/bin/env bash
# Rebuilds test/testwii.dol, and test/testdisc.wbfs.gz: a Wii disc with only textures.c and our own loader on it.
# Needs devkitPPC and libogc (the devkitpro/devkitppc container has both), and wit for the disc.
set -euo pipefail
cd "$(dirname "$0")"
: "${DEVKITPRO:=/opt/devkitpro}"; export PATH="$DEVKITPRO/devkitPPC/bin:$DEVKITPRO/tools/bin:$PATH"; t="$(mktemp -d)"
program() {
  powerpc-eabi-gcc -DGEKKO -mrvl -mcpu=750 -meabi -mhard-float -O2 -I"$DEVKITPRO/libogc/include" "$1" -L"$DEVKITPRO/libogc/lib/wii" -lwiiuse -lbte -logc -lm -Wl,--gc-sections -s -o "$t/a.elf"
  elf2dol "$t/a.elf" "$2"
}
program main.c ../../test/testwii.dol
mkdir -p "$t/disc/sys" "$t/disc/files"; program textures.c "$t/disc/sys/main.dol"; echo ours > "$t/disc/files/a.txt"
powerpc-eabi-gcc -Os -mcpu=750 -meabi -msoft-float -ffreestanding -nostdlib -fno-builtin -msdata=none -Wl,-e,entry,--section-start=.first=0x81200000,-Ttext=0x81200040 loader.c -o "$t/l.elf"
powerpc-eabi-objcopy -O binary "$t/l.elf" "$t/l.bin"
python3 - "$t" <<'PY'
import struct, sys
from pathlib import Path
t = Path(sys.argv[1]); code = (t / "l.bin").read_bytes(); code += bytes(-len(code) % 32)
(t / "disc/sys/apploader.img").write_bytes(b"2027/01/01".ljust(16, b"\0") + struct.pack(">4I", 0x81200000, len(code), 0, 0) + code)
boot = bytearray(0x440); boot[:6] = b"EVTE01"; boot[0x20:0x2D] = b"Everplay disc"; struct.pack_into(">I", boot, 0x18, 0x5D1C9EA3); (t / "disc/sys/boot.bin").write_bytes(boot)
more = bytearray(0x2000); struct.pack_into(">I", more, 0x18, 1); (t / "disc/sys/bi2.bin").write_bytes(more)
PY
wit -q copy "$t/disc" --dest "$t/d.wbfs" --wbfs --id EVTE01; gzip -9nc "$t/d.wbfs" > ../../test/testdisc.wbfs.gz
rm -r "$t"; ls -l ../../test/testwii.dol ../../test/testdisc.wbfs.gz
