"""python -m brownstone [run|demo|selftest|sync|serve]"""
from __future__ import annotations

import argparse
import json
import sys
import tempfile


def selftest() -> int:
    """Builds a throwaway store with the sample data and checks the kitchen's rules, the log and the report."""
    import os
    from pathlib import Path
    with tempfile.TemporaryDirectory() as d:
        os.environ["BROWNSTONE_HOME"] = d
        from .demo import seed
        from .kitchen import Kitchen
        from .report import week
        from .store import Store, StoreError
        s = Store(Path(d) / "t.db")
        try:
            r = seed(s)
            k = Kitchen(s, "selftest")
            b = k.board(r["release"])
            checks = {"items": len(b["items"]) == 4, "slots": len(b["slots"]) == 4,
                      "reserved": b["totals"]["units_reserved"] == 4}
            it = b["items"][0]
            try:
                k.walk_in(r["release"], "x", [{"release_item_id": it["id"], "qty": it["left"] + 1}])
                checks["oversell refused"] = False
            except StoreError:
                checks["oversell refused"] = True
            md, rows, _ = week(k, r["release"])
            checks["report"] = "Sell-through" in md and all("email" not in json.dumps(x) for x in rows)
            checks["log intact"] = s.log_intact()
            ok = all(checks.values())
        finally:
            s.db.close()   # Windows cannot remove the folder while the database file is open
        print(json.dumps({"ok": ok, "checks": checks}, indent=2))
        return 0 if ok else 1


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(prog="brownstone", description="Brownstone Kitchen desktop")
    ap.add_argument("command", nargs="?", default="run", choices=["run", "demo", "selftest", "sync", "serve"])
    ap.add_argument("--port", type=int, default=0)
    a = ap.parse_args(argv)
    if a.command == "selftest":
        return selftest()
    if a.command == "sync":
        from .app import build
        app = build()
        print(json.dumps(app.sync.run_once(), indent=2, default=str))
        return 0
    from .app import run
    run(demo=a.command == "demo", port=a.port, no_window=a.command == "serve")
    return 0


if __name__ == "__main__":
    sys.exit(main())
