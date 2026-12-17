"""Entry point used by PyInstaller to build VoiceHelper.exe."""

import sys

from voice_helper.__main__ import main

if __name__ == "__main__":
    sys.exit(main())
