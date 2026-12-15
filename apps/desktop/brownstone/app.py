"""Opens the app's window: pywebview when installed, otherwise Edge in app mode, otherwise the default browser."""
from __future__ import annotations

import os
import shutil
import subprocess
import sys
import time
import webbrowser
from pathlib import Path

from . import APP_NAME, config, paths
from .server import App, serve_in_background
from .store import Store
from .sync import Syncer


def build(demo: bool = False) -> App:
    home = paths.home()
    store = Store(home / ("demo.db" if demo else "kitchen.db"))
    if demo:
        from .demo import seed
        seed(store)
    cfg = config.load()
    if demo:
        cfg = {**cfg, "supabase_url": "", "supabase_anon_key": "", "file_week_report": False}
    return App(store, Syncer(store, cfg))


def _edge() -> str | None:
    for p in (os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)") + r"\Microsoft\Edge\Application\msedge.exe",
              os.environ.get("ProgramFiles", r"C:\Program Files") + r"\Microsoft\Edge\Application\msedge.exe"):
        if Path(p).exists():
            return p
    return shutil.which("msedge") or shutil.which("microsoft-edge")


def run(demo: bool = False, port: int = 0, no_window: bool = False) -> None:
    app = build(demo)
    srv, url = serve_in_background(app, port)
    if not demo:
        app.sync.start()
    if no_window:
        print(url, flush=True)
        try:
            while True:
                time.sleep(3600)
        except KeyboardInterrupt:
            return
    try:
        import webview  # type: ignore
        webview.create_window(APP_NAME + (" (sample data)" if demo else ""), url, width=1360, height=880, min_size=(980, 640))
        webview.start()
        return
    except ImportError:
        pass
    edge = _edge()
    if edge:
        prof = paths.home() / "window"
        proc = subprocess.Popen([edge, f"--app={url}", f"--user-data-dir={prof}", "--window-size=1360,880",
                                 "--no-first-run", "--disable-features=Translate"])
        proc.wait()
        return
    webbrowser.open(url)
    print(f"{APP_NAME} is open at {url}. Close this window to stop.", file=sys.stderr)
    try:
        while True:
            time.sleep(3600)
    except KeyboardInterrupt:
        pass
