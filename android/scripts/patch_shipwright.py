"""Our changes to the Android version of Ship of Harkinian, so it can live inside Everplay.

- Its files go in the app's own folder: no "access all files" permission needed.
- The first start prepares the game from the player's own file without asking questions,
  because the player may not be able to touch the screen.
Every change must match exactly once, so a new upstream version can't slip through half changed.
"""
import sys
from pathlib import Path

root = Path(sys.argv[1])


def change(path, *edits):
    f = root / path
    text = f.read_text(encoding="utf-8")
    for old, new, times in edits:
        if text.count(old) != times:
            sys.exit(f"{path}: expected {times} of {old!r}, found {text.count(old)}")
        text = text.replace(old, new)
    f.write_text(text, encoding="utf-8")


change("libultraship/src/Context.cpp",
       ('"/storage/emulated/0/SOH";//SDL_AndroidGetExternalStoragePath();', "SDL_AndroidGetExternalStoragePath();", 2))
change("soh/soh/Extractor/Extract.cpp",
       ("int Extractor::ShowRomPickBox(uint32_t verCrc) const {",
        "int Extractor::ShowRomPickBox(uint32_t verCrc) const {\n    return (int)ButtonId::YES; // Everplay: only the player's chosen file is here", 1))
change("soh/soh/OTRGlobals.cpp",
       ('if (Extractor::ShowYesNoBox("No OTR Files", "No OTR files found. Generate one now?") == IDYES)', "if (true)", 1),
       ('if (Extractor::ShowYesNoBox("Extraction Complete", "ROM Extracted. Extract another?") == IDYES)', "if (false)", 1))
change("Android/app/src/main/java/com/dishii/soh/MainActivity.java",
       ("            return Environment.isExternalStorageManager();", "            return true;", 1),
       ('new File(Environment.getExternalStorageDirectory(), "SOH")', "getExternalFilesDir(null)", 3),
       ("if (sourceOldRoot != null && sourceSavesDir.isDirectory())", "if (false)", 1))
