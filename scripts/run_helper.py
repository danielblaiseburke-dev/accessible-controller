"""Entry point used by PyInstaller to build AccessibleController.exe.

With no options it opens the app window; with options it is the command-line voice helper.
"""

import sys

from voice_helper.__main__ import main

if __name__ == "__main__":
    sys.exit(main())
