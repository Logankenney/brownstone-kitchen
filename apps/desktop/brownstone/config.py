"""The app's settings file (config.json in the app's folder). Holds only public values: the store's address and its
publishable (anon) key, the staff e-mail to sign in with, and the Jarvis address. Passwords are never saved; the
store's sign-in keeps a refresh token in session.json beside it, readable only by this Windows user's profile."""
from __future__ import annotations

import json
import os
from pathlib import Path

from . import paths

DEFAULTS = {
    "supabase_url": "",              # https://<project>.supabase.co
    "supabase_anon_key": "",         # the publishable key; RLS decides what a staff sign-in may do
    "staff_email": "",
    "jarvis_url": "http://127.0.0.1:8765",
    "jarvis_project": "Brownstone Kitchen",
    "sync_minutes": 3,
    "file_week_report": True,        # file each closed release's report to Jarvis Document Control
    "file_preorders_daily": True,    # file the day's pre-order changes to Jarvis Document Control (and on the site's button)
}


def path() -> Path:
    return paths.home() / "config.json"


def load() -> dict:
    cfg = dict(DEFAULTS)
    try:
        cfg.update(json.loads(path().read_text(encoding="utf-8")))
    except (OSError, ValueError):
        pass
    for k in ("supabase_url", "supabase_anon_key", "staff_email", "jarvis_url"):
        env = os.environ.get(f"BROWNSTONE_{k.upper()}")
        if env:
            cfg[k] = env
    return cfg


def save(changes: dict) -> dict:
    cfg = load()
    for k, v in changes.items():
        if k in DEFAULTS:
            cfg[k] = v
    if cfg["supabase_url"] and not str(cfg["supabase_url"]).startswith("https://"):
        raise ValueError("the store address starts with https://")
    if cfg["jarvis_url"] and not str(cfg["jarvis_url"]).startswith(("http://127.0.0.1", "http://localhost", "https://")):
        raise ValueError("Jarvis is reached through the laptop's tunnel (http://127.0.0.1:8765) or https")
    path().write_text(json.dumps(cfg, indent=2), encoding="utf-8")
    return cfg
