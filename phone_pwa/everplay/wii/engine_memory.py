"""Gives Dolphin memory for texture packs: 128 MB. The compiled engine gets none, because Dolphin keeps 2 GB of a computer's memory free and
the browser version says it has 512 MB (Common/MemoryUtil.cpp). In the source, CustomResourceManager::Initialize would read
"m_max_ram_available = 128 * 1024 * 1024;" without its "Not enough system memory" line. Here the same change is made in the compiled file:
python3 -I engine_memory.py dolphin-core-upstream.wasm"""
import sys

OLD = bytes.fromhex("2002420037035020004200370360200020004140" "6b360268410241" "3641f0f40c411a42d2869c80e005" "2000" "41e000" "6a" "10e802")
NEW = bytes.fromhex("2002" "42808080c000" "370350")     # local.get 2, i64.const 128 MB, i64.store offset=80
path = sys.argv[1]
code = open(path, "rb").read()
assert code.count(OLD) == 1, "The Wii engine isn't the version this change is for"
open(path, "wb").write(code.replace(OLD, NEW + b"\x01" * (len(OLD) - len(NEW))))      # 01: do nothing
