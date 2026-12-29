"""Entry point used by PyInstaller to build FaceHelper.exe."""

import sys

from face_helper.__main__ import main

if __name__ == "__main__":
    sys.exit(main())
