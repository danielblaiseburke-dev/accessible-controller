"""App version. CI writes _build.py with the build number, so every pushed build is newer."""

VERSION = "1.0.0"
REPO = "danielblaiseburke-dev/accessible-controller"

try:
    from ._build import BUILD  # type: ignore
except ImportError:  # running from source
    BUILD = 0


def tag() -> str:
    return f"app-v{VERSION}-b{BUILD}"


def label() -> str:
    return f"{VERSION} (build {BUILD})" if BUILD else f"{VERSION} (from source)"
