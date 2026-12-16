"""The app's local server: the window's pages and a JSON API, on 127.0.0.1 only, behind a key made at each start."""
from __future__ import annotations

import json
import secrets
import threading
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from importlib import resources
from pathlib import Path

from . import APP_NAME, __version__, config, report
from .trace import Trace
from .kitchen import Kitchen
from .store import Store, StoreError
from .sync import LinkError, Syncer

UI = {"/": ("index.html", "text/html; charset=utf-8"), "/app.js": ("app.js", "text/javascript; charset=utf-8"),
      "/app.css": ("app.css", "text/css; charset=utf-8"), "/favicon.svg": ("favicon.svg", "image/svg+xml")}


def _ui(name: str) -> bytes:
    try:
        return (resources.files("brownstone") / "ui" / name).read_bytes()
    except (FileNotFoundError, ModuleNotFoundError, TypeError):
        return (Path(__file__).parent / "ui" / name).read_bytes()


class App:
    def __init__(self, store: Store, syncer: Syncer):
        self.s, self.sync = store, syncer
        self.k = Kitchen(store, "kitchen")
        self.t = Trace(store, "kitchen")
        self.key = secrets.token_urlsafe(24)

    def route(self, method: str, path: str, q: dict, body: dict):  # noqa: C901  one flat table of routes
        k, g = self.k, (lambda n, d=None: (q.get(n) or [d])[0])
        if method == "GET":
            if path == "/api/state":
                rel = k.current_release()
                cfg = config.load()
                return {"app": APP_NAME, "version": __version__, "release": rel, "releases": k.releases(),
                        "sync": self.sync.status(), "demo": self.s.meta("demo") == "1", "phase": k.phase(),
                        "settings": {x: cfg.get(x) for x in ("supabase_url", "staff_email", "jarvis_url", "jarvis_project",
                                                             "sync_minutes", "file_week_report")},
                        "store_key_set": bool(cfg.get("supabase_anon_key"))}
            if path == "/api/board":
                return k.board(g("release"))
            if path == "/api/products":
                return {"products": k.products()}
            if path == "/api/pickup":
                return {"slots": k.pickup(g("release"))}
            if path == "/api/orders":
                return {"orders": k.orders(g("release"), g("status"))}
            if path == "/api/order":
                return k.order(g("id")) or {}
            if path == "/api/customers":
                return {"customers": k.customers(g("q", ""))}
            if path == "/api/customer":
                return k.customer(g("id")) or {}
            if path == "/api/money":
                return k.money_week(g("release"))
            if path == "/api/content":
                return {"content": k.content()}
            if path == "/api/sync":
                return self.sync.status()
            if path == "/api/conflicts":
                return {"conflicts": self.s.conflicts()}
            if path == "/api/log":
                return {"log": self.s.log_rows(int(g("limit", "200"))), "intact": self.s.log_intact()}
            if path == "/api/lots":
                return {"lots": self.t.lots(g("q", ""), g("status", ""))}
            if path == "/api/batches":
                return {"batches": self.t.batches(g("release"))}
            if path == "/api/trace":
                return self.t.find(g("code", ""))
            if path == "/api/trace/report":
                from . import tracereport
                t = self.t.find(g("code", ""))
                return {"kind": t["kind"], "markdown": tracereport.markdown(self.t, t, g("reason", ""))}
            if path == "/api/trace/batch":
                return self.t.trace_batch(g("id"))
            if path == "/api/trace/lot":
                return self.t.trace_lot(g("id"))
            if path == "/api/incidents":
                return {"incidents": self.t.incidents(g("status", ""))}
            if path == "/api/report":
                md, rows, title = report.week(k, g("release"))
                return {"title": title, "markdown": md, "ml_rows": len(rows)}
        if method == "POST":
            if path == "/api/product":
                return k.save_product(body)
            if path == "/api/release/new":
                return k.new_release(body.get("week_of"), body.get("title"), body.get("copy_from"))
            if path == "/api/release":
                return k.save_release(body)
            if path == "/api/release/item":
                return k.set_item(body["release_id"], body["product_id"], body.get("qty_total"),
                                  body.get("per_customer_limit"), body.get("price"))
            if path == "/api/slot":
                return k.save_slot(body)
            if path == "/api/order/status":
                return k.set_status(body["id"], body["status"])
            if path == "/api/order/pay":
                return k.record_payment(body["id"], body.get("amount"), body.get("method", "cash"),
                                        body.get("kind", "payment"), body.get("note", ""), body.get("provider_ref"))
            if path == "/api/order/comp":
                return k.comp(body["id"], body.get("note", ""))
            if path == "/api/order/walkin":
                return k.walk_in(body["release_id"], body.get("name", ""), body.get("items") or [], body.get("slot_id"),
                                 body.get("note", ""), body.get("source", "desktop"))
            if path == "/api/lot":
                return self.t.receive(body)
            if path == "/api/lot/status":
                return self.t.set_lot_status(body["id"], body.get("status", ""))
            if path == "/api/batch":
                return self.t.update_batch(body) if body.get("id") else self.t.start_batch(body)
            if path == "/api/batch/lot":
                return self.t.use_lot(body["batch_id"], body["lot_id"], body.get("qty_used", 0), body.get("unit", ""))
            if path == "/api/batch/release":
                return self.t.release(body["id"], body.get("by", ""))
            if path == "/api/batch/hold":
                return self.t.hold(body["id"], body.get("reason", ""), body.get("status", "hold"))
            if path == "/api/recall":
                return self.t.recall(body.get("kind", ""), body.get("id", ""), body.get("reason", ""))
            if path == "/api/incident":
                return self.t.report_incident(body)
            if path == "/api/customer":
                return k.save_customer(body)
            if path == "/api/content":
                return k.save_content(body.get("key", ""), body.get("body"))
            if path == "/api/phase":
                return k.set_phase(body.get("phase", ""))
            if path == "/api/sync/run":
                return self.sync.run_once()
            if path == "/api/conflicts/seen":
                self.s.conflict_seen(int(body["seq"]))
                return {"ok": True}
            if path == "/api/settings":
                cfg = config.save({x: body[x] for x in body if x != "password"})
                self.sync.cfg = cfg
                self.sync.sb.url, self.sync.sb.key = cfg["supabase_url"].rstrip("/"), cfg["supabase_anon_key"]
                self.sync.jv.url = cfg["jarvis_url"].rstrip("/")
                return {"ok": True}
            if path == "/api/signin":
                who = self.sync.sb.sign_in(body.get("email", ""), body.get("password", ""), body.get("code", ""))
                me = self.sync.sb.whoami()
                if me.get("role") not in ("staff", "owner"):
                    self.sync.sb.sign_out()
                    raise StoreError("this account is a customer account; the owner makes it staff first")
                self.s.log(who.get("email") or "staff", "store.signin", "profiles", me["id"], {"role": me["role"]})
                return {"ok": True, "role": me["role"], "name": me.get("full_name")}
            if path == "/api/signout":
                self.sync.sb.sign_out()
                return {"ok": True}
            if path == "/api/report/file":
                return self.sync.file_week(body["release_id"])
        raise KeyError(path)


def make_server(app: App, port: int = 0) -> ThreadingHTTPServer:
    class H(BaseHTTPRequestHandler):
        server_version = "BrownstoneKitchen"

        def log_message(self, *a):
            pass

        def _send(self, code: int, data: bytes, ctype: str):
            self.send_response(code)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Content-Security-Policy", "default-src 'self'; img-src 'self' data: https:; "
                                                        "style-src 'self'; script-src 'self'; connect-src 'self'")
            self.end_headers()
            self.wfile.write(data)

        def _json(self, code: int, obj):
            self._send(code, json.dumps(obj, default=str).encode(), "application/json")

        def _host_ok(self) -> bool:
            host = (self.headers.get("Host") or "").split(":")[0]
            return host in ("127.0.0.1", "localhost")

        def _handle(self, method: str):
            if not self._host_ok():
                return self._json(403, {"error": "local only"})
            u = urllib.parse.urlsplit(self.path)
            if method == "GET" and u.path in UI:
                name, ctype = UI[u.path]
                data = _ui(name)
                if name == "index.html":
                    data = data.replace(b"__BK_KEY__", app.key.encode())
                return self._send(200, data, ctype)
            if not u.path.startswith("/api/"):
                return self._json(404, {"error": "not found"})
            if self.headers.get("X-BK-Key") != app.key:
                return self._json(403, {"error": "this page isn't the app's window"})
            body = {}
            if method == "POST":
                n = int(self.headers.get("Content-Length") or 0)
                if n > 2_000_000:
                    return self._json(413, {"error": "too large"})
                try:
                    body = json.loads(self.rfile.read(n) or b"{}")
                except ValueError:
                    return self._json(400, {"error": "that wasn't JSON"})
            try:
                return self._json(200, app.route(method, u.path, urllib.parse.parse_qs(u.query), body))
            except StoreError as e:
                return self._json(400, {"error": str(e)})
            except LinkError as e:
                return self._json(502, {"error": str(e)})
            except KeyError as e:
                return self._json(404, {"error": f"not found: {e}"})
            except Exception as e:  # noqa: BLE001
                app.s.log("app", "error", "server", u.path, {"error": repr(e)[:300]})
                return self._json(500, {"error": "something went wrong; it's in the log"})

        def do_GET(self):
            self._handle("GET")

        def do_POST(self):
            self._handle("POST")

    return ThreadingHTTPServer(("127.0.0.1", port), H)


def serve_in_background(app: App, port: int = 0) -> tuple[ThreadingHTTPServer, str]:
    srv = make_server(app, port)
    threading.Thread(target=srv.serve_forever, name="brownstone-ui", daemon=True).start()
    return srv, f"http://127.0.0.1:{srv.server_address[1]}/"
