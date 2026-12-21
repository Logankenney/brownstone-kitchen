"""Tests for the Brownstone Kitchen desktop app. Run: python -m unittest discover -s tests (from apps/desktop)."""
from __future__ import annotations

import datetime as dt
import base64
import json
import os
import sys
import tempfile
import unittest
import urllib.parse
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
_TMP = tempfile.mkdtemp(prefix="bk-test-")
os.environ["BROWNSTONE_HOME"] = _TMP

from brownstone import report, sync  # noqa: E402
from brownstone.demo import seed  # noqa: E402
from brownstone.kitchen import Kitchen  # noqa: E402
from brownstone.server import App, serve_in_background  # noqa: E402
from brownstone.store import Store, StoreError, now  # noqa: E402
from brownstone.trace import Trace  # noqa: E402
from brownstone import tracereport  # noqa: E402


def fresh(name: str) -> tuple[Store, Kitchen, str]:
    s = Store(Path(tempfile.mkdtemp(dir=_TMP)) / f"{name}.db")
    r = seed(s)
    return s, Kitchen(s, "test"), r["release"]


class KitchenRules(unittest.TestCase):
    def setUp(self):
        self.s, self.k, self.rel = fresh("rules")
        self.b = self.k.board(self.rel)

    def item(self, name):
        return next(i for i in self.k.board(self.rel)["items"] if i["name"] == name)

    def test_board_counts(self):
        t = self.b["totals"]
        self.assertEqual(t["units_total"], 72)
        self.assertEqual(t["units_reserved"], 4)
        self.assertEqual(len(self.b["slots"]), 4)

    def test_licensed_kitchen_items_wait(self):
        pasta = next(p for p in self.k.products() if p["category"] == "pasta")
        self.assertEqual(self.k.phase(), "shared")          # the commercial kitchen is the default: nothing is held back
        self.k.set_item(self.rel, pasta["id"], 10)
        self.k.set_phase("apartment")                       # only Logan's own switch holds pasta and pickles back
        with self.assertRaisesRegex(StoreError, "licensed kitchen"):
            self.k.set_item(self.rel, pasta["id"], 12)

    def test_cannot_oversell(self):
        it = self.item("Seeded whole-grain")
        with self.assertRaises(StoreError):
            self.k.walk_in(self.rel, "A", [{"release_item_id": it["id"], "qty": it["left"] + 1}])

    def test_no_per_order_limit(self):
        it = self.item("Country sourdough")
        o = self.k.walk_in(self.rel, "A", [{"release_item_id": it["id"], "qty": 7}])
        self.assertEqual(o["status"], "confirmed")

    def test_full_slot(self):
        slot = self.b["slots"][3]
        self.k.save_slot({"id": slot["id"], "capacity": 1})
        it = self.item("Country sourdough")
        self.k.walk_in(self.rel, "A", [{"release_item_id": it["id"], "qty": 1}], slot["id"])
        with self.assertRaisesRegex(StoreError, "full"):
            self.k.walk_in(self.rel, "B", [{"release_item_id": it["id"], "qty": 1}], slot["id"])

    def test_stock_never_below_reserved(self):
        it = self.item("Country sourdough")
        with self.assertRaises(StoreError):
            self.k.set_item(self.rel, it["product_id"], it["reserved"] - 1)
        self.k.set_item(self.rel, it["product_id"], it["reserved"])
        self.assertEqual(self.item("Country sourdough")["left"], 0)

    def test_cancel_frees_stock_and_stays_cancelled(self):
        it = self.item("Seeded whole-grain")
        o = self.k.walk_in(self.rel, "A", [{"release_item_id": it["id"], "qty": 2}])
        before = self.item("Seeded whole-grain")["left"]
        self.k.set_status(o["id"], "cancelled")
        self.assertEqual(self.item("Seeded whole-grain")["left"], before + 2)
        with self.assertRaises(StoreError):
            self.k.set_status(o["id"], "ready")

    def test_payments_and_refunds(self):
        it = self.item("Seeded whole-grain")
        o = self.k.walk_in(self.rel, "A", [{"release_item_id": it["id"], "qty": 1}])
        o = self.k.record_payment(o["id"], method="cash")
        self.assertEqual(o["payment_status"], "paid")
        self.assertEqual(o["due_cents"], 0)
        with self.assertRaises(StoreError):
            self.k.record_payment(o["id"], amount="50", kind="refund")
        o = self.k.record_payment(o["id"], amount="5", kind="refund")
        self.assertEqual(o["payment_status"], "part_refunded")
        with self.assertRaisesRegex(StoreError, "card number"):
            self.k.record_payment(o["id"], amount="1", provider_ref="4111 1111 1111 1111")

    def test_release_needs_items_to_open(self):
        r = self.k.new_release(str(dt.date.today() + dt.timedelta(days=21)))
        with self.assertRaises(StoreError):
            self.k.save_release({"id": r["id"], "status": "open"})

    def test_one_live_release_a_week(self):
        wk = self.s.get("releases", self.rel)["week_of"]
        with self.assertRaises(StoreError):
            self.k.new_release(wk)

    def test_customers_cannot_be_made_here(self):
        with self.assertRaises(StoreError):
            self.k.save_customer({"id": "nope", "full_name": "X"})

    def test_log_chain(self):
        self.assertTrue(self.s.log_intact())
        with self.s.lock:
            self.s.db.execute("update log set action = 'tampered' where seq = (select min(seq) from log)")
        self.assertFalse(self.s.log_intact())


class Report(unittest.TestCase):
    def test_week_report_has_no_customer_details(self):
        s, k, rel = fresh("report")
        md, rows, title = report.week(k, rel)
        self.assertIn("Sell-through", md)
        blob = md + json.dumps(rows)
        for p in s.all("profiles"):
            self.assertNotIn(p["email"], blob)
            self.assertNotIn(p["full_name"], blob)
        self.assertTrue(any(r.get("kind") == "brownstone_week" for r in rows))


class LotTracing(unittest.TestCase):
    """Every item used is a lot; every bake is a batch; a held batch stops its orders; a trace names everyone."""

    def setUp(self):
        self.s, self.k, self.rel = fresh("lots")
        self.t = Trace(self.s, "test")
        self.loaf = next(i for i in self.k.board(self.rel)["items"] if i["name"] == "Country sourdough")
        self.order = self.k.walk_in(self.rel, "Dana Walk-in", [{"release_item_id": self.loaf["id"], "qty": 2}])
        self.flour = self.t.receive({"item": "Bread flour", "supplier": "Mill & Co", "supplier_lot": "MC-4471", "qty": 25, "unit": "kg", "allergens": ["wheat"]})
        self.bag = self.t.receive({"item": "Kraft bread bag", "kind": "packaging", "supplier": "PackCo", "supplier_lot": "PK-88", "qty": 200, "unit": "each"})
        self.herb = self.t.receive({"item": "Rosemary", "kind": "grown", "qty": 0.2, "unit": "kg"})
        self.b = self.t.start_batch({"product_id": self.loaf["product_id"], "release_id": self.rel, "qty_made": 16})

    def test_codes_and_kinds(self):
        self.assertRegex(self.flour["code"], r"^L-\d{6}-BREADFLOUR-01$")
        self.assertRegex(self.b["code"], r"^B-\d{6}-[A-Z0-9]+-1$")
        self.assertEqual(self.herb["supplier"], "Brownstone Kitchen")       # home-grown: we are the supplier
        self.assertEqual(self.t.receive({"item": "Bread flour", "supplier": "Mill & Co", "qty": 25})["code"][-2:], "02")
        with self.assertRaisesRegex(StoreError, "who supplied"):
            self.t.receive({"item": "Sea salt"})

    def test_quarantined_lot_cannot_be_used(self):
        bad = self.t.receive({"item": "Olive oil", "supplier": "Oil Co", "qty": 5, "unit": "l", "condition_ok": False})
        self.assertEqual(bad["status"], "quarantine")
        with self.assertRaisesRegex(StoreError, "only an accepted lot"):
            self.t.use_lot(self.b["id"], bad["id"], 1)

    def test_held_batch_stops_pickup_until_released(self):
        with self.assertRaisesRegex(StoreError, "cannot go out yet"):
            self.k.set_status(self.order["id"], "picked_up")
        with self.assertRaisesRegex(StoreError, "record the lots"):
            self.t.release(self.b["id"])
        self.t.use_lot(self.b["id"], self.flour["id"], 7.5)
        self.t.use_lot(self.b["id"], self.bag["id"], 16)
        with self.assertRaisesRegex(StoreError, "still to check"):
            self.t.release(self.b["id"])
        self.t.update_batch({"id": self.b["id"], "checks": {"lots": True, "label": True, "allergens": True, "records": True}})
        self.assertEqual(self.t.release(self.b["id"], "Logan")["status"], "released")
        self.assertEqual(self.k.set_status(self.order["id"], "picked_up")["status"], "picked_up")

    def test_undeclared_allergen_blocks_release(self):
        sesame = self.t.receive({"item": "Sesame seeds", "supplier": "Seed Co", "qty": 2, "allergens": ["sesame"]})
        self.t.use_lot(self.b["id"], sesame["id"], 0.1)
        self.t.update_batch({"id": self.b["id"], "checks": {"lots": True, "label": True, "allergens": True, "records": True}})
        with self.assertRaisesRegex(StoreError, "sesame"):
            self.t.release(self.b["id"])

    def test_trace_forward_back_and_count(self):
        self.t.use_lot(self.b["id"], self.flour["id"], 7.5)
        self.t.update_batch({"id": self.b["id"], "qty_wasted": 1, "qty_donated": 2})
        tr = self.t.trace_batch(self.b["id"])
        self.assertEqual([x["supplier_lot"] for x in tr["back"]], ["MC-4471"])
        self.assertIn(self.order["code"], [o["code"] for o in tr["forward"]])
        c = tr["count"]
        self.assertEqual(c["made"], c["picked_up"] + c["to_collect"] + c["not_collected"] + c["wasted"] + c["donated"] + c["unaccounted"])
        by_supplier_code = self.t.find("mc-4471")                          # the code on the supplier's bag finds it too
        self.assertEqual(by_supplier_code["kind"], "lot")
        self.assertIn("Dana Walk-in", [p["customer"] for p in by_supplier_code["contacts"]])
        back = self.t.find(self.order["code"])
        self.assertEqual(back["lines"][0]["batches"][0]["lots"][0]["code"], self.flour["code"])

    def test_recall_and_illness(self):
        self.t.use_lot(self.b["id"], self.flour["id"], 7.5)
        self.t.update_batch({"id": self.b["id"], "checks": {"lots": True, "label": True, "allergens": True, "records": True}})
        self.t.release(self.b["id"])
        inc = self.t.report_incident({"batch_id": self.b["id"], "order_id": self.order["id"], "description": "Felt unwell after eating", "illness": True})
        self.assertRegex(inc["code"], r"^C-\d{6}-01$")
        self.assertEqual(self.t.batch(self.b["id"])["status"], "hold")      # illness reported: the batch stops
        r = self.t.recall("lot", self.flour["id"], "supplier recall notice")
        self.assertEqual(self.t.batch(self.b["id"])["status"], "recalled")
        self.assertIn("Dana Walk-in", [p["customer"] for p in r["contacts"]])   # with the sample week's other buyers
        with self.assertRaisesRegex(StoreError, "cannot go out yet"):
            self.k.set_status(self.order["id"], "ready")
        with self.assertRaisesRegex(StoreError, "stays recalled"):
            self.t.set_lot_status(self.flour["id"], "accepted")
        md = tracereport.markdown(self.t, r, "supplier recall notice")
        for want in ("MC-4471", "Dana Walk-in", self.order["code"], self.b["code"], "Mill & Co", "Count", "What to do now"):
            self.assertIn(want, md)
        self.assertTrue(self.s.log_intact())
        week_md, ml_rows, _ = report.week(self.k, self.rel)          # Jarvis gets the totals, never who received what
        self.assertIn(self.b["code"], week_md)
        self.assertNotIn("Dana", week_md)
        self.assertTrue(any(r["kind"] == "brownstone_batch_week" and r["status"] == "recalled" for r in ml_rows))
        self.assertTrue(any(r["kind"] == "brownstone_lot" and r["lot"] == self.flour["code"] for r in ml_rows))
        self.assertNotIn("Dana", json.dumps(ml_rows))


class FakeCloud:
    """A small stand-in for the store's REST API and for Jarvis, enough to check what the syncer sends."""

    def __init__(self):
        self.tables = {t: [] for t in ("bk_products", "bk_releases", "bk_release_items", "bk_pickup_slots", "bk_profiles",
                                       "bk_orders", "bk_order_items", "bk_transactions", "bk_content",
                                       "bk_lots", "bk_batches", "bk_batch_lots", "bk_incidents")}
        self.crm, self.filed, self.calls = [], [], []
        self.uid = "11111111-1111-1111-1111-111111111111"
        self.tables["bk_profiles"].append({"id": self.uid, "full_name": "Owner", "email": "o@example.test", "role": "owner",
                                           "created_at": now(), "updated_at": now()})

    def __call__(self, method, url, headers, body=None, timeout=30):
        u = urllib.parse.urlsplit(url)
        self.calls.append((method, u.path))
        if u.path.endswith("/auth/v1/token"):
            return 200, {"access_token": "t", "refresh_token": "r", "expires_in": 3600,
                         "user": {"id": self.uid, "email": "o@example.test"}}, {}
        if u.path.startswith("/rest/v1/"):
            return self.rest(method, u.path[9:], urllib.parse.parse_qs(u.query), body)
        if u.path == "/api/crm/projects":
            return 200, {"projects": [{"id": "brownstone-kitchen"}]}, {}
        if u.path.startswith("/api/crm/p/brownstone-kitchen/r/"):
            parts = u.path.split("/")
            ent = parts[6]
            jid = parts[7] if len(parts) > 7 else f"{ent[:3].upper()}-{len(self.crm) + 1}"
            self.crm.append((ent, jid, body))
            return 200, {"id": jid}, {}
        if u.path == "/api/records/file-document":
            self.filed.append(body)
            return 200, {"doc_no": "JRV-TEST-0001"}, {}
        return 404, {"error": "no"}, {}

    def rest(self, method, table, q, body):
        if table.startswith("rpc/"):
            fn = getattr(self, "rpc_" + table[4:], None)
            return (200, fn(body or {}), {}) if fn else (404, {"message": "no such function"}, {})
        if table == "bk_product_costs":
            return 200, [{"id": p["id"], "cost_cents": p.get("cost_cents")} for p in self.tables["bk_products"]], {}
        rows = self.tables[table]
        if method == "GET":
            out = rows
            for k, v in q.items():
                v = v[0]
                if v.startswith("eq."):
                    out = [r for r in out if str(r.get(k)) == v[3:]]
                elif v.startswith("gt."):
                    out = [r for r in out if (r.get(k) or "") > v[3:]]
                elif v.startswith("in.("):
                    ids = v[4:-1].split(",")
                    out = [r for r in out if r.get(k) in ids]
            return 200, sorted(out, key=lambda r: r.get("updated_at") or r.get("created_at") or ""), {}
        if method == "POST":
            pk = (q.get("on_conflict") or ["id"])[0]
            row = dict(body)
            row.setdefault("updated_at", now())
            row.setdefault("created_at", now())
            if table == "bk_orders" and not row.get("code"):
                row["code"] = f"BK-2612-{len(rows) + 1:04d}"
            old = next((r for r in rows if r.get(pk) == row.get(pk)), None)
            if old:
                old.update(row)
                row = old
            else:
                rows.append(row)
            return 201, [dict(row)], {}
        if method == "PATCH":
            k, v = next(iter(q.items()))
            hit = []
            for r in rows:
                if str(r.get(k)) == v[0][3:]:
                    r.update(body)
                    r["updated_at"] = now()
                    hit.append(dict(r))
            return 200, hit, {}
        return 405, None, {}


class Sync(unittest.TestCase):
    def setUp(self):
        self.cloud = FakeCloud()
        self._orig = sync._http
        sync._http = self.cloud
        d = Path(tempfile.mkdtemp(dir=_TMP))
        self.s = Store(d / "sync.db")
        self.k = Kitchen(self.s, "test")
        tok = d / "ui.token"
        tok.write_text("jarvis-token")
        cfg = {"supabase_url": "https://example.supabase.co", "supabase_anon_key": "anon", "jarvis_url": "http://127.0.0.1:8765",
               "jarvis_project": "Brownstone Kitchen", "file_week_report": True}
        self.sy = sync.Syncer(self.s, cfg, sync.Supabase(cfg["supabase_url"], "anon", d / "session.json"),
                              sync.Jarvis(cfg["jarvis_url"], tok))
        self.sy.sb.sign_in("o@example.test", "pw")

    def tearDown(self):
        sync._http = self._orig

    def test_round_trip_and_jarvis(self):
        p = self.k.save_product({"name": "Country sourdough", "category": "sourdough", "unit": "loaf", "price": "12", "cost": "2.90"})
        rel = self.k.new_release(str(dt.date.today()))
        self.k.set_item(rel["id"], p["id"], 10)
        self.k.save_release({"id": rel["id"], "status": "open"})
        ri = self.k.board(rel["id"])["items"][0]
        o = self.k.walk_in(rel["id"], "Counter", [{"release_item_id": ri["id"], "qty": 2}])
        self.k.record_payment(o["id"], method="cash")
        r = self.sy.sync_store()
        self.assertTrue(r["ok"], r)
        self.assertEqual(self.s.pending(), 0)
        self.assertEqual(len(self.cloud.tables["bk_orders"]), 1)
        self.assertNotIn("code", self.cloud.tables["bk_orders"][0].keys() - {"code"})
        self.assertTrue(self.cloud.tables["bk_orders"][0]["code"].startswith("BK-"))   # the store gives the real code
        self.assertEqual(self.cloud.tables["bk_transactions"][0]["amount_cents"], 2400)
        self.assertTrue(self.s.get("orders", o["id"])["code"].startswith("BK-"))      # and it comes back down

        # a customer signs up on the site and orders; it shows up in the app
        cid = "22222222-2222-2222-2222-222222222222"
        self.cloud.tables["bk_profiles"].append({"id": cid, "full_name": "Site Person", "email": "s@example.test", "role": "customer",
                                                 "email_opt_in": True, "created_at": now(), "updated_at": now()})
        self.sy.sync_store()
        self.assertEqual(self.k.customer(cid)["full_name"], "Site Person")

        # the store wins a clash, ours is kept under Conflicts
        self.k.save_customer({"id": cid, "allergy_note": "sesame"})
        self.cloud.tables["bk_profiles"][-1].update({"full_name": "Renamed", "updated_at": "2999-01-01T00:00:00+00:00"})
        r = self.sy.sync_store()
        self.assertEqual(r["pushed"]["conflicts"], 1)
        self.assertEqual(len(self.s.conflicts()), 1)

        # Jarvis: CRM records and the week report once the week is closed and done
        self.k.set_status(o["id"], "picked_up")
        self.k.save_release({"id": rel["id"], "status": "closed"})
        j = self.sy.sync_jarvis()
        self.assertTrue(j["ok"], j)
        kinds = [c[0] for c in self.cloud.crm]
        self.assertIn("product", kinds)
        self.assertIn("contact", kinds)
        self.assertIn("deal", kinds)
        self.assertEqual(len(self.cloud.filed), 1)
        self.assertEqual(self.cloud.filed[0]["folder"], "projects/Brownstone Kitchen/Releases")
        n = len(self.cloud.crm)
        self.sy.sync_jarvis()                          # nothing changed: nothing sent again, nothing filed twice
        self.assertEqual(len(self.cloud.crm), n)
        self.assertEqual(len(self.cloud.filed), 1)


class PreorderHistory(unittest.TestCase):
    """The pre-order history goes to Jarvis when the Waiting list page asks, or once a day; members are codes."""

    def setUp(self):
        self.cloud = FakeCloud()
        self.cloud.requests = []
        self.cloud.events = [
            {"id": 1, "at": "2026-12-21T15:00:00Z", "day": "2026-12-21", "member": "M-1a2b3c4d", "product_slug": "country-sourdough",
             "product": "Country sourdough", "old_qty": 0, "new_qty": 2, "kind": "add", "via": "site"},
            {"id": 2, "at": "2026-12-21T16:00:00Z", "day": "2026-12-21", "member": "M-1a2b3c4d", "product_slug": "country-sourdough",
             "product": "Country sourdough", "old_qty": 2, "new_qty": 3, "kind": "raise", "via": "site"}]
        self.cloud.rpc_bk_jarvis_requests_list = lambda b: list(self.cloud.requests)
        self.cloud.rpc_bk_preorder_export = lambda b: [e for e in self.cloud.events if e["id"] > b.get("p_after", 0)]
        self.cloud.rpc_bk_waitlist_report_json = lambda b: {"list": {"size_now": 5}, "preorders": {"people": 1, "units": 3, "value_cents": 5400,
                                                             "units_off_list": 0, "by_product": [{"name": "Country sourdough", "people": 1, "units": 3, "value_cents": 5400}]}}
        def mark(b):
            n = 0
            for r in self.cloud.requests:
                if r["status"] == "pending":
                    r.update(status=b["p_status"], record_ref=b.get("p_ref")); n += 1
            return n
        self.cloud.rpc_bk_jarvis_mark = mark
        self._orig = sync._http
        sync._http = self.cloud
        d = Path(tempfile.mkdtemp(dir=_TMP))
        self.s = Store(d / "pre.db")
        tok = d / "ui.token"
        tok.write_text("jarvis-token")
        cfg = {"supabase_url": "https://example.supabase.co", "supabase_anon_key": "anon", "jarvis_project": "Brownstone Kitchen"}
        self.sy = sync.Syncer(self.s, cfg, sync.Supabase(cfg["supabase_url"], "anon", d / "session.json"), sync.Jarvis("http://127.0.0.1:8765", tok))
        self.sy.sb.sign_in("o@example.test", "pw")

    def tearDown(self):
        sync._http = self._orig

    def test_daily_then_button(self):
        msg = self.sy.file_preorders(today="2026-12-21")
        self.assertIn("filed 2 pre-order change(s) as JRV-TEST-0001", msg)
        f = self.cloud.filed[-1]
        self.assertEqual(f["folder"], "projects/Brownstone Kitchen/Pre-orders")
        text = "".join(base64.b64decode(x["base64"]).decode() for x in f["files"])
        self.assertIn("M-1a2b3c4d", text)
        self.assertIn("raised 2 → 3", text)
        self.assertNotIn("@", text)
        self.assertEqual(self.sy.file_preorders(today="2026-12-21"), "")      # nothing new, already filed today
        self.assertEqual(len(self.cloud.filed), 1)
        self.cloud.requests.append({"id": 7, "status": "pending"})            # the page's Send to Jarvis button
        msg = self.sy.file_preorders(today="2026-12-21")
        self.assertIn("filed 0 pre-order change(s)", msg)
        self.assertEqual(self.cloud.requests[0]["status"], "filed")
        self.assertEqual(self.cloud.requests[0]["record_ref"], "JRV-TEST-0001")
        self.assertIn("Send to Jarvis", base64.b64decode(self.cloud.filed[-1]["files"][0]["base64"]).decode())

    def test_store_without_the_migration_is_quiet(self):
        del self.cloud.rpc_bk_jarvis_requests_list
        self.assertEqual(self.sy.file_preorders(today="2026-12-21"), "")
        self.assertEqual(self.cloud.filed, [])


class Server(unittest.TestCase):
    def test_key_and_host_checks(self):
        s, k, rel = fresh("server")
        cfg = {"supabase_url": "", "supabase_anon_key": ""}
        app = App(s, sync.Syncer(s, cfg))
        srv, url = serve_in_background(app)
        try:
            def get(path, key):
                req = urllib.request.Request(url.rstrip("/") + path, headers={"X-BK-Key": key})
                try:
                    with urllib.request.urlopen(req) as r:
                        return r.status
                except urllib.error.HTTPError as e:
                    return e.code
            self.assertEqual(get("/api/board", "wrong"), 403)
            self.assertEqual(get("/api/board", app.key), 200)
            page = urllib.request.urlopen(url).read().decode()
            self.assertIn(app.key, page)
        finally:
            srv.shutdown()


if __name__ == "__main__":
    unittest.main()


class TwoStepSignIn(unittest.TestCase):
    """Kitchen accounts with an authenticator: the code is required, and only the verified session is saved."""
    def setUp(self):
        self.calls, self._orig = [], sync._http
        user = {"id": "u1", "email": "o@example.test", "factors": [{"id": "f1", "factor_type": "totp", "status": "verified"}]}
        def fake(method, url, headers, body=None, timeout=30):
            self.calls.append(url)
            if url.endswith("grant_type=password"):
                return 200, {"access_token": "aal1", "refresh_token": "r1", "expires_in": 3600, "user": user}, {}
            if url.endswith("/factors/f1/challenge"):
                return 200, {"id": "c1"}, {}
            if url.endswith("/factors/f1/verify"):
                ok = body.get("challenge_id") == "c1" and body.get("code") == "123456"
                return (200, {"access_token": "aal2", "refresh_token": "r2", "expires_in": 3600, "user": user}, {}) if ok else (422, {"msg": "invalid"}, {})
            return 404, None, {}
        sync._http = fake
        self.file = Path(tempfile.mkdtemp(dir=_TMP)) / "session.json"
        self.sb = sync.Supabase("https://example.supabase.co", "anon", self.file)

    def tearDown(self):
        sync._http = self._orig

    def test_code_required_and_only_verified_session_saved(self):
        with self.assertRaises(sync.LinkError):
            self.sb.sign_in("o@example.test", "pw")
        self.assertFalse(self.file.exists())
        with self.assertRaises(sync.LinkError):
            self.sb.sign_in("o@example.test", "pw", "000000")
        self.assertFalse(self.file.exists())
        who = self.sb.sign_in("o@example.test", "pw", "123 456")
        self.assertTrue(who["mfa"])
        self.assertEqual(self.sb.access, "aal2")
        self.assertEqual(json.loads(self.file.read_text())["refresh_token"], "r2")
