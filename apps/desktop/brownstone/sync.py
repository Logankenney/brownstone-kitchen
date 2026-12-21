"""Two links, both kept by one background syncer:

1. The website's store (Supabase): the kitchen signs in as a staff account (no service key on the laptop; the store's
   row-level security decides what it may do). The outbox goes up first, then every table's changes come down.
   The store is the master: when it changed a row after the app did, the store's version is kept here and the app's
   is listed under Conflicts.
2. Jarvis (through the laptop's tunnel, the token file Jarvis Start keeps, as the Jarvis CRM app does):
   customers -> CRM contacts, products -> CRM products, picked-up orders -> CRM deals (won), all in the
   "Brownstone Kitchen" CRM project; each closed week's report -> Document Control (Pending) in
   Projects > Brownstone Kitchen > Releases, with its Jarvis ML rows beside it. No customer's name, e-mail or phone
   goes into the ML rows.
Nothing here sends a message, charges a card or publishes anything.
"""
from __future__ import annotations

import base64
import hashlib
import json
import re
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

from . import paths, report
from .kitchen import Kitchen, slugify
from .store import TABLES, Store, newer, now

PULL_ORDER = ["products", "releases", "release_items", "pickup_slots", "profiles", "orders", "transactions", "content",
              "lots", "batches", "batch_lots", "incidents"]
PRODUCT_PUBLIC = ("id,slug,name,category,description,ingredients,allergens,unit,price_cents,image_path,"
                  "needs_licensed_kitchen,active,sort,created_at,updated_at")
PROFILE_EDITABLE = ("full_name", "phone", "role", "allergy_note")


class LinkError(RuntimeError):
    pass


def _http(method: str, url: str, headers: dict, body=None, timeout: float = 30) -> tuple[int, object, dict]:
    data = None if body is None else (body if isinstance(body, bytes) else json.dumps(body, default=str).encode())
    req = urllib.request.Request(url, data=data, method=method, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            raw = r.read()
            return r.status, (json.loads(raw) if raw else None), dict(r.headers)
    except urllib.error.HTTPError as e:
        raw = e.read()
        try:
            payload = json.loads(raw) if raw else None
        except ValueError:
            payload = raw.decode("utf-8", "replace")[:300]
        return e.code, payload, dict(e.headers or {})
    except (urllib.error.URLError, OSError, TimeoutError) as e:
        raise LinkError(f"{urllib.parse.urlsplit(url).netloc} is not answering ({getattr(e, 'reason', e)})")


# ── the website's store ──────────────────────────────────────────────────────
class Supabase:
    def __init__(self, url: str, anon_key: str, session_file: Path | None = None):
        self.url, self.key = url.rstrip("/"), anon_key
        self.session_file = session_file or paths.home() / "session.json"
        self.access, self.expires, self.user = "", 0.0, None
        self._lock = threading.Lock()

    @property
    def configured(self) -> bool:
        return bool(self.url and self.key)

    @staticmethod
    def _refused(code: int, d) -> LinkError:
        msg = ((d or {}).get("error_description") or (d or {}).get("msg")) if isinstance(d, dict) else None
        return LinkError(msg or f"sign-in refused ({code})")

    def _keep(self, d: dict) -> dict:
        self.access, self.expires, self.user = d["access_token"], time.time() + int(d.get("expires_in", 3600)) - 60, d.get("user")
        self.session_file.write_text(json.dumps({"refresh_token": d.get("refresh_token"), "user": self.user}), encoding="utf-8")
        return d

    def _auth(self, grant: str, body: dict, keep: bool = True) -> dict:
        code, d, _ = _http("POST", f"{self.url}/auth/v1/token?grant_type={grant}",
                           {"apikey": self.key, "Content-Type": "application/json"}, body)
        if code != 200 or not isinstance(d, dict) or not d.get("access_token"):
            raise self._refused(code, d)
        return self._keep(d) if keep else d

    def sign_in(self, email: str, password: str, mfa_code: str = "") -> dict:
        """The password is sent once to the store and never kept. Kitchen accounts also need the 6-digit code from
        their authenticator app: the store gives kitchen powers only to a session verified with it (aal2). The
        password-only session is never saved; only the verified one is."""
        d = self._auth("password", {"email": email, "password": password}, keep=False)
        factors = [f for f in ((d.get("user") or {}).get("factors") or []) if f.get("factor_type") == "totp" and f.get("status") == "verified"]
        if factors:
            mfa_code = "".join(ch for ch in (mfa_code or "") if ch.isdigit())
            if len(mfa_code) < 6:
                raise LinkError("enter the 6-digit code from your authenticator app as well")
            h = {"apikey": self.key, "Authorization": f"Bearer {d['access_token']}", "Content-Type": "application/json"}
            fid = factors[0]["id"]
            code, ch, _ = _http("POST", f"{self.url}/auth/v1/factors/{fid}/challenge", h, {})
            if code != 200 or not isinstance(ch, dict) or not ch.get("id"):
                raise self._refused(code, ch)
            code, v, _ = _http("POST", f"{self.url}/auth/v1/factors/{fid}/verify", h, {"challenge_id": ch["id"], "code": mfa_code})
            if code != 200 or not isinstance(v, dict) or not v.get("access_token"):
                raise LinkError("that code did not match; wait for the next one and try again")
            d = v
        self._keep(d)
        return {"email": (d.get("user") or {}).get("email"), "id": (d.get("user") or {}).get("id"), "mfa": bool(factors)}

    def sign_out(self) -> None:
        self.access, self.expires, self.user = "", 0.0, None
        try:
            self.session_file.unlink()
        except OSError:
            pass

    def signed_in(self) -> bool:
        return self.session_file.exists()

    def token(self) -> str:
        with self._lock:
            if self.access and time.time() < self.expires:
                return self.access
            try:
                saved = json.loads(self.session_file.read_text(encoding="utf-8"))
            except (OSError, ValueError):
                raise LinkError("sign in to the store first (Settings)")
            self._auth("refresh_token", {"refresh_token": saved.get("refresh_token")})
            return self.access

    def rest(self, method: str, path: str, body=None, prefer: str = "") -> tuple[int, object]:
        h = {"apikey": self.key, "Authorization": f"Bearer {self.token()}", "Content-Type": "application/json"}
        if prefer:
            h["Prefer"] = prefer
        code, d, _ = _http(method, f"{self.url}/rest/v1/{path}", h, body)
        return code, d

    def whoami(self) -> dict:
        uid = (self.user or {}).get("id")
        if not uid:
            self.token()
            uid = (self.user or {}).get("id")
        code, d = self.rest("GET", f"bk_profiles?select=id,full_name,email,role&id=eq.{uid}")
        if code != 200 or not d:
            raise LinkError("this account has no profile in the store")
        return d[0]


# ── Jarvis ───────────────────────────────────────────────────────────────────
class Jarvis:
    def __init__(self, url: str = "http://127.0.0.1:8765", token_path: Path | None = None):
        self.url, self.token_path = url.rstrip("/"), token_path or paths.jarvis_token_file()

    def _token(self) -> str:
        try:
            return self.token_path.read_text(encoding="utf-8").strip()
        except OSError:
            return ""

    def available(self) -> bool:
        return bool(self._token())

    def call(self, method: str, path: str, body=None, timeout: float = 30) -> tuple[int, object]:
        if not self.available():
            raise LinkError("no Jarvis token on this computer (Jarvis Start writes it)")
        code, d, _ = _http(method, f"{self.url}{path}", {"X-Jarvis-Token": self._token(), "X-Requested-With": "jarvis",
                                                         "Content-Type": "application/json"}, body, timeout)
        return code, d

    def reachable(self) -> bool:
        try:
            return self.call("GET", "/api/crm/projects", timeout=4)[0] == 200
        except LinkError:
            return False

    def file_document(self, title: str, files: dict[str, bytes], folder: str, source: str) -> dict:
        code, d = self.call("POST", "/api/records/file-document", {
            "title": title, "source": source, "folder": folder,
            "files": [{"name": n, "base64": base64.b64encode(b).decode()} for n, b in files.items()]}, timeout=120)
        if code != 200:
            raise LinkError(f"Document Control refused the filing ({code}): {(d or {}).get('error') if isinstance(d, dict) else d}")
        return d


def _digest(d: dict) -> str:
    return hashlib.sha256(json.dumps(d, sort_keys=True, default=str).encode()).hexdigest()[:16]


class Syncer:
    def __init__(self, store: Store, cfg: dict, supabase: Supabase | None = None, jarvis: Jarvis | None = None):
        self.s, self.cfg = store, cfg
        self.k = Kitchen(store, "sync")
        self.sb = supabase or Supabase(cfg.get("supabase_url", ""), cfg.get("supabase_anon_key", ""))
        self.jv = jarvis or Jarvis(cfg.get("jarvis_url", "http://127.0.0.1:8765"))
        self.pid = slugify(cfg.get("jarvis_project") or "Brownstone Kitchen")
        self.state = {"store": {"ok": None, "at": None, "msg": "not synced yet"},
                      "jarvis": {"ok": None, "at": None, "msg": "not synced yet"}}
        self._stop = threading.Event()
        self._run = threading.Lock()
        self._thread: threading.Thread | None = None

    # ── store: push then pull ───────────────────────────────────────────────
    def push(self) -> dict:
        sent = failed = clashed = 0
        for ob in self.s.outbox():
            name, spec = ob["tbl"], TABLES[ob["tbl"]]
            pk = spec.get("pk", "id")
            remote, body, rid = spec["remote"], dict(ob["payload"]), ob["row_id"]
            try:
                if ob["op"] == "update" and spec["stamp"] == "updated_at":
                    code, cur = self.sb.rest("GET", f"{remote}?select={pk},updated_at&{pk}=eq.{urllib.parse.quote(rid)}")
                    known = self.s.seen_stamp(name, rid)
                    if code == 200 and cur and known and newer(cur[0]["updated_at"], known):
                        full = self._fetch_one(name, rid)
                        self.s.apply_remote(name, [full])          # the store wins; ours goes to Conflicts
                        clashed += 1
                        continue
                body.pop("updated_at", None)                   # the store stamps its own time
                if name == "profiles":
                    body = {k: v for k, v in body.items() if k in PROFILE_EDITABLE}
                if ob["op"] == "insert" and not spec.get("append_only"):
                    q = f"{remote}?on_conflict={pk}"
                    code, d = self.sb.rest("POST", q, body, "resolution=merge-duplicates,return=representation")
                elif ob["op"] == "insert":
                    code, d = self.sb.rest("POST", remote, body, "return=minimal")
                    if code == 409:
                        code = 201                            # already there from an earlier, interrupted send
                else:
                    body.pop(pk, None)
                    code, d = self.sb.rest("PATCH", f"{remote}?{pk}=eq.{urllib.parse.quote(rid)}", body, "return=representation")
                if code in (200, 201, 204):
                    if isinstance(d, list) and d and spec["stamp"]:
                        self.s.mark_seen(name, rid, d[0].get(spec["stamp"]))    # our own change, as the store stamped it
                    self.s.outbox_done(ob["seq"])
                    sent += 1
                else:
                    msg = (d or {}).get("message") if isinstance(d, dict) else str(d)
                    self.s.outbox_failed(ob["seq"], f"{code}: {msg}")
                    failed += 1
                    if code in (401, 403):
                        break
            except LinkError as e:
                self.s.outbox_failed(ob["seq"], str(e))
                failed += 1
                break
        return {"sent": sent, "failed": failed, "conflicts": clashed}

    def _fetch_one(self, name: str, rid: str) -> dict:
        spec = TABLES[name]
        pk = spec.get("pk", "id")
        sel = PRODUCT_PUBLIC if name == "products" else "*"
        code, d = self.sb.rest("GET", f"{spec['remote']}?select={sel}&{pk}=eq.{urllib.parse.quote(rid)}")
        if code != 200 or not d:
            raise LinkError(f"{name} {rid} is not in the store")
        return d[0]

    def pull(self) -> dict:
        got = {}
        for name in PULL_ORDER:
            spec = TABLES[name]
            stamp, cur_key = spec["stamp"], f"cursor.{name}"
            cursor = self.s.meta(cur_key, "1970-01-01T00:00:00+00:00")
            sel = PRODUCT_PUBLIC if name == "products" else "*"
            rows, page = [], 0
            while True:
                q = (f"{spec['remote']}?select={sel}&{stamp}=gt.{urllib.parse.quote(cursor)}&order={stamp}.asc"
                     f"&limit=1000&offset={page * 1000}")
                code, d = self.sb.rest("GET", q)
                if code == 404 and name in ("lots", "batches", "batch_lots", "incidents"):
                    d = []          # a store that has not had the lot tracing migration yet: the rest still syncs
                    break
                if code != 200:
                    raise LinkError(f"reading {spec['remote']} failed ({code}): {(d or {}).get('message') if isinstance(d, dict) else d}")
                rows += d
                if len(d) < 1000:
                    break
                page += 1
            if rows:
                self.s.apply_remote(name, rows)
                self.s.set_meta(cur_key, rows[-1][stamp])
                if name == "orders":            # an order's lines come with it
                    ids = [r["id"] for r in rows]
                    for i in range(0, len(ids), 80):
                        code, items = self.sb.rest("GET", f"bk_order_items?select=*&order_id=in.({','.join(ids[i:i + 80])})")
                        if code == 200 and items:
                            self.s.apply_remote("order_items", items)
            got[name] = len(rows)
        code, costs = self.sb.rest("GET", "bk_product_costs?select=id,cost_cents")
        if code == 200 and costs:
            with self.s.lock:
                for c in costs:
                    pending = self.s.db.execute("select 1 from outbox where tbl='products' and row_id=? "
                                                "and payload like '%cost_cents%'", (c["id"],)).fetchone()
                    if not pending:
                        self.s.db.execute("update products set cost_cents = ? where id = ?", (c["cost_cents"], c["id"]))
        return got

    def sync_store(self) -> dict:
        if not self.sb.configured:
            self.state["store"] = {"ok": None, "at": now(), "msg": "no store set up yet: add its address and key in Settings"}
            return self.state["store"]
        try:
            pushed = self.push()
            pulled = self.pull()
            n = sum(pulled.values())
            msg = f"sent {pushed['sent']}, received {n}" + (f", {pushed['failed']} waiting" if pushed["failed"] else "") + \
                  (f", {pushed['conflicts']} conflict(s) to look at" if pushed["conflicts"] else "")
            self.state["store"] = {"ok": pushed["failed"] == 0, "at": now(), "msg": msg, "pushed": pushed, "pulled": pulled}
        except LinkError as e:
            self.state["store"] = {"ok": False, "at": now(), "msg": str(e)}
        self.s.log("sync", "sync.store", "store", "", {"msg": self.state["store"]["msg"]})
        return self.state["store"]

    # ── Jarvis: CRM, Document Control, ML ───────────────────────────────────
    def _crm_upsert(self, kind: str, entity: str, local_id: str, record: dict) -> str | None:
        jid, h = self.s.jarvis_id(kind, local_id)
        dig = _digest(record)
        if jid and h == dig:
            return jid
        path = f"/api/crm/p/{self.pid}/r/{entity}" + (f"/{jid}" if jid else "")
        code, d = self.jv.call("POST", path, record)
        if code != 200 or not isinstance(d, dict):
            raise LinkError(f"the CRM refused {entity} {local_id[:8]} ({code}): "
                            f"{(d or {}).get('error') if isinstance(d, dict) else d}")
        jid = d.get("id") or jid
        self.s.set_jarvis_id(kind, local_id, jid, dig)
        return jid

    def sync_jarvis(self) -> dict:
        try:
            if not self.jv.available():
                raise LinkError("Jarvis isn't set up on this computer yet (no token file from Jarvis Start)")
            code, projects = self.jv.call("GET", "/api/crm/projects", timeout=6)
            if code != 200:
                raise LinkError(f"Jarvis answered {code}")
            plist = projects.get("projects", projects) if isinstance(projects, dict) else projects
            if not any((p.get("id") == self.pid) for p in plist or []):
                raise LinkError("Jarvis has no Brownstone Kitchen CRM project yet; it appears at the next Jarvis start "
                                "after the Jarvis pull request merges")
            counts = {"products": 0, "contacts": 0, "deals": 0, "filed": 0}
            for p in self.k.products():
                self._crm_upsert("product", "product", p["id"], {
                    "name": p["name"], "sku": p["slug"], "kind": "product", "unit": "each",
                    "unit_price": (p["price_cents"] or 0) / 100, "unit_cost": (p["cost_cents"] or 0) / 100 if p["cost_cents"] is not None else None,
                    "active": bool(p["active"]), "description": p.get("description") or ""})
                counts["products"] += 1
            contacts = {}
            for c in self.k.customers():
                if c.get("role") != "customer":
                    continue
                first, _, last = (c.get("full_name") or c.get("email") or "Customer").partition(" ")
                rec = {"first_name": first[:80], "last_name": last[:80], "email": c.get("email") or "",
                       "phone": c.get("phone") or "", "lifecycle_stage": "customer" if c["orders"] else "subscriber",
                       "status": "active", "source": "website", "email_opt_in": bool(c.get("email_opt_in")),
                       "sms_opt_in": bool(c.get("sms_opt_in")), "lawful_basis": "contract" if c["orders"] else "consent",
                       "consent_source": "brownstone kitchen site sign-up", "consent_date": (c.get("consent_at") or "")[:10]}
                contacts[c["id"]] = self._crm_upsert("contact", "contact", c["id"], rec)
                counts["contacts"] += 1
            for o in self.s.all("orders", "status = 'picked_up'"):
                rel = self.s.get("releases", o["release_id"]) or {}
                rec = {"name": f"{o['code']} pickup, {rel.get('title', '')}".strip(", ")[:120], "pipeline": "new_business",
                       "stage": "won", "amount": (o["total_cents"] or 0) / 100, "currency": "USD", "probability": 100,
                       "actual_close": (o.get("picked_up_at") or o["updated_at"] or "")[:10], "forecast_category": "closed",
                       "source": "website" if o["source"] == "site" else "other",
                       "description": f"{len(self.s.all('order_items', 'order_id = ?', (o['id'],)))} line(s); "
                                      f"payment {o['payment_status']}"}
                if o.get("profile_id") and contacts.get(o["profile_id"]):
                    rec["primary_contact"] = contacts[o["profile_id"]]
                self._crm_upsert("deal", "deal", o["id"], rec)
                counts["deals"] += 1
            if self.cfg.get("file_week_report", True):
                for rel in self.s.all("releases", "status = 'closed'"):
                    if self.s.meta(f"filed.{rel['id']}"):
                        continue
                    open_orders = self.s.all("orders", "release_id = ? and status in ('confirmed','ready')", (rel["id"],))
                    if open_orders:
                        continue                         # filed once every order is picked up, a no-show or cancelled
                    self.file_week(rel["id"])
                    counts["filed"] += 1
            pre = self.file_preorders()
            msg = f"CRM: {counts['contacts']} customers, {counts['products']} products, {counts['deals']} sales" + \
                  (f"; filed {counts['filed']} week report(s)" if counts["filed"] else "") + (f"; {pre}" if pre else "")
            self.state["jarvis"] = {"ok": True, "at": now(), "msg": msg, "counts": counts}
        except LinkError as e:
            self.state["jarvis"] = {"ok": False, "at": now(), "msg": str(e)}
        self.s.log("sync", "sync.jarvis", "jarvis", "", {"msg": self.state["jarvis"]["msg"]})
        return self.state["jarvis"]

    def file_week(self, release_id: str) -> dict:
        """The week's report to Document Control, with its ML rows (no customer names, e-mails or phones)."""
        md, rows, title = report.week(self.k, release_id)
        rel = self.s.get("releases", release_id)
        files = {f"Brownstone_Week_{rel['week_of']}.md": md.encode(),
                 f"Brownstone_Week_{rel['week_of']}.jsonl": "\n".join(json.dumps(r, sort_keys=True) for r in rows).encode()}
        d = self.jv.file_document(title, files, folder=f"projects/{self.cfg.get('jarvis_project', 'Brownstone Kitchen')}/Releases",
                                  source="Brownstone Kitchen desktop app")
        self.s.set_meta(f"filed.{release_id}", d.get("doc_no", "filed"))
        self.s.log("sync", "jarvis.filed", "releases", release_id, {"doc_no": d.get("doc_no")})
        return d

    def file_preorders(self, today: str | None = None) -> str:
        """Pre-order history to Jarvis Document Control (Logan 2026-12-21: "it should be publishing to a jarvis database
        and make an admin page button within the existing admin waitlist page"). Files when the Waiting list page's
        "Send to Jarvis" asked for it, or once a day when there are new changes. Members are short codes, never names,
        emails or phones (P143). Returns a short line for the sync status, "" when nothing was due. Never stops the CRM sync."""
        try:
            code, reqs = self.sb.rest("POST", "rpc/bk_jarvis_requests_list", {"p_limit": 20})
            if code == 404:
                return ""                                  # the store doesn't have the history migration yet
            if code != 200:
                return f"pre-order history not read ({code})"
            pending = [r for r in reqs or [] if r.get("status") == "pending"]
            last = int(self.s.meta("preorders.last_id") or 0)
            code, rows = self.sb.rest("POST", "rpc/bk_preorder_export", {"p_after": last})
            if code != 200:
                return f"pre-order history not read ({code})"
            rows = rows or []
            day = today or now()[:10]
            daily = self.cfg.get("file_preorders_daily", True) and rows and self.s.meta("preorders.filed_day") != day
            if not pending and not daily:
                return ""
            code, totals = self.sb.rest("POST", "rpc/bk_waitlist_report_json", {})
            totals = totals if code == 200 and isinstance(totals, dict) else None
            md, jsonl = report.preorders(rows, totals, day, asked=bool(pending))
            proj = self.cfg.get("jarvis_project", "Brownstone Kitchen")
            d = self.jv.file_document(f"Brownstone Kitchen pre-order history, {day}",
                                      {f"Brownstone_Preorders_{day}.md": md.encode(), f"Brownstone_Preorders_{day}.jsonl": jsonl.encode()},
                                      folder=f"projects/{proj}/Pre-orders", source="Brownstone Kitchen desktop app")
            ref = str(d.get("doc_no") or "filed")
            if pending:
                self.sb.rest("POST", "rpc/bk_jarvis_mark", {"p_status": "filed", "p_ref": ref,
                                                             "p_note": f"{len(rows)} change(s) since the last filing"})
            if rows:
                self.s.set_meta("preorders.last_id", str(max(int(r["id"]) for r in rows)))
            self.s.set_meta("preorders.filed_day", day)
            self.s.log("sync", "jarvis.preorders", "preorders", ref, {"changes": len(rows), "asked": bool(pending)})
            return f"filed {len(rows)} pre-order change(s) as {ref}"
        except LinkError as e:
            try:
                if pending:
                    self.sb.rest("POST", "rpc/bk_jarvis_mark", {"p_status": "failed", "p_note": str(e)[:300]})
            except LinkError:
                pass
            return f"pre-order history not filed: {e}"

    # ── the loop ────────────────────────────────────────────────────────────
    def run_once(self) -> dict:
        with self._run:
            self.sync_store()
            self.sync_jarvis()
        return self.status()

    def status(self) -> dict:
        return {**self.state, "pending": self.s.pending(), "conflicts": len(self.s.conflicts()),
                "signed_in": self.sb.signed_in(), "store_configured": self.sb.configured,
                "jarvis_token": self.jv.available(), "log_intact": self.s.log_intact()}

    def start(self) -> "Syncer":
        def loop():
            while not self._stop.is_set():
                try:
                    self.run_once()
                except Exception as e:  # noqa: BLE001  one bad run never stops the next
                    self.state["store"] = {"ok": False, "at": now(), "msg": f"sync stopped: {e}"}
                self._stop.wait(60 * float(self.cfg.get("sync_minutes", 3)))
        self._thread = threading.Thread(target=loop, name="brownstone-sync", daemon=True)
        self._thread.start()
        return self

    def stop(self) -> None:
        self._stop.set()
