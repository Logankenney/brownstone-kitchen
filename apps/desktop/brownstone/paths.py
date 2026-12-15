"""Where the app keeps its files: %LOCALAPPDATA%\\BrownstoneKitchen on Windows (never a synced folder)."""
import os
import sys
from pathlib import Path


def data_root() -> Path:
    if sys.platform == "win32":
        return Path(os.environ.get("LOCALAPPDATA") or Path.home() / "AppData" / "Local")
    if sys.platform == "darwin":
        return Path.home() / "Library" / "Application Support"
    return Path(os.environ.get("XDG_DATA_HOME") or Path.home() / ".local" / "share")


def home() -> Path:
    p = Path(os.environ.get("BROWNSTONE_HOME") or data_root() / "BrownstoneKitchen")
    p.mkdir(parents=True, exist_ok=True)
    return p


def jarvis_token_file() -> Path:
    """Jarvis Start's copy of the dashboard token (%LOCALAPPDATA%\\JarvisMain\\ui.token), as the Jarvis CRM app reads it."""
    return Path(os.environ.get("JARVIS_TOKEN_FILE") or data_root() / "JarvisMain" / "ui.token")
