"""Our changes to the Android version of the cel-shaded Ship of Harkinian, so it can live inside Everplay.

- Its files go in the app's own folder: no "access all files" permission needed.
- The first start prepares the game from the player's own file without asking questions,
  because the player may not be able to touch the screen.
Every change must match exactly, so a new upstream version can't slip through half changed.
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


change("Android/app/src/main/java/com/dishii/soh/MainActivity.java",
       ("            return Environment.isExternalStorageManager();", "            return true;", 1),
       ("return new File(Environment.getExternalStorageDirectory(), DATA_FOLDER_NAME);", "return getExternalFilesDir(null);", 1),
       ("if (decisionMade || !standardRoot.isDirectory() ||", "if (true || decisionMade || !standardRoot.isDirectory() ||", 1))

change("soh/soh/OTRGlobals.cpp",
       # Made by another version of the engine: make it again from the player's file, without a question.
       ("""        SohGui::RegisterPopup("Outdated ROM Archives",
                              "Your oot.o2r or oot-mq.o2r were created with incompatible versions of SoH.\\nYou will "
                              "now be redirected to re-extract them.");
        std::filesystem::remove("oot.o2r");
        std::filesystem::remove("oot-mq.o2r");
""", """        std::filesystem::remove(dataPath + "/oot.o2r");
        std::filesystem::remove(dataPath + "/oot-mq.o2r");
""", 1),
       ("""                            SohGui::RegisterPopup(
                                "No O2R Files", "No O2R files found. Generate one now?", "Yes", "No",
                                [&]() { promptStep = PS_LOCAL; }, [&]() { exit(0); });
""", "                            promptStep = PS_LOCAL;\n", 1),
       ("""#ifdef __ANDROID__
                        // On Android, skip auto-discovery and use file picker instead
                        promptStep = PS_FIRST;
                        continue;
#endif
""", "", 1),
       # Both paths are the same folder here, so looking in one of them is enough.
       ("""                        extract.SetSearchPath(installPath);
                        extract.GetRoms(args);
                        extract.SetSearchPath(dataPath);
""", "                        extract.SetSearchPath(dataPath);\n", 1),
       ("""                            SohGui::RegisterPopup(
                                "ROMs found", "ROMs found in application directory. Would you like to process them?",
                                "Yes", "No", [&]() { extractStep = ES_EXTRACT_ARGS; },
                                [&]() { promptStep = PS_FIRST; });
""", "                            extractStep = ES_EXTRACT_ARGS;\n", 1),
       # No file to use: say so, instead of opening a file picker that needs touch.
       ("""                        // On Android, file picker blocks SDL thread — run on thread pool so render loop stays alive
                        extractionTask""", """                        extractStep = ES_VERIFY;
                        continue;
                        extractionTask""", 1))
