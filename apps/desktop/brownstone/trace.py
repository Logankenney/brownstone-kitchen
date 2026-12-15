"""Lot tracing for every item the kitchen uses (Logan 2026-12-15: "Build a lot tracing system for every item we use").

Lot       one delivery or harvest of one item: an ingredient, packaging, labels, home-grown herbs. It gets our own lot
          code for the bin; the supplier's lot or date code is kept beside it.
Batch     one bake of one product, with its own code for the label, the lots that went into it and what came out.
          A batch starts on hold. It is released when every check is ticked and none of its lots is rejected or
          recalled. An order with a held, rejected or recalled batch in it cannot be marked ready or picked up.
Trace     from a batch: back to every lot and supplier, forward to every order and customer, and the count
          (made = picked up + still to collect + wasted + donated + unaccounted). From a lot: every batch it went into,
          then the same forward trace for all of them.
Recall    marks the lot or batch recalled and gives the contact list. The app phones nobody and sends nothing.
Incident  a complaint against a batch. One that reports illness puts the batch on hold at once.

An order line belongs to a batch when it is the same product in the same release. With two batches of one product in a
week both are named: the wider answer is the safe one.
"""
from __future__ import annotations

import datetime as dt
import re

from .store import BATCH_CHECKS, BATCH_STATUS, LOT_KINDS, LOT_STATUS, Store, StoreError, now

BLOCKING = ("hold", "rejected", "recalled")


def _tag(text: str, n: int = 10) -> str:
    return re.sub(r"[^A-Z0-9]+", "", str(text).upper())[:n] or "ITEM"


def _day(d: str | None) -> str:
    try:
        return dt.date.fromisoformat(str(d)[:10]).strftime("%y%m%d")
    except (TypeError, ValueError):
        return dt.date.today().strftime("%y%m%d")


def _num(v, name: str, lo: float = 0, hi: float = 1_000_000) -> float:
    try:
        n = float(v)
    except (TypeError, ValueError):
        raise StoreError(f"{name} must be a number") from None
    if not lo <= n <= hi:
        raise StoreError(f"{name} must be between {lo:g} and {hi:g}")
    return n


class Trace:
    def __init__(self, store: Store, actor: str = "kitchen"):
        self.s, self.actor = store, actor

    def _code(self, table: str, prefix: str) -> str:
        n = 1
        while self.s.all(table, "code = ?", (f"{prefix}-{n:02d}" if table != "batches" else f"{prefix}-{n}",)):
            n += 1
        return f"{prefix}-{n:02d}" if table != "batches" else f"{prefix}-{n}"

    # ── lots ────────────────────────────────────────────────────────────────
    def lots(self, q: str = "", status: str = "") -> list[dict]:
        rows = self.s.all("lots", order="received_on desc, code desc")
        ql = q.lower().strip()
        out = []
        for r in rows:
            if status and r["status"] != status:
                continue
            if ql and ql not in f"{r['code']} {r['item']} {r['supplier']} {r['supplier_lot']}".lower():
                continue
            used = self.s.db.execute("select coalesce(sum(qty_used), 0) u, count(*) n from batch_lots where lot_id = ?", (r["id"],)).fetchone()
            out.append({**r, "qty_used": round(used["u"] or 0, 3), "qty_left": round((r["qty"] or 0) - (used["u"] or 0), 3),
                        "batches": used["n"]})
        return out

    def receive(self, d: dict) -> dict:
        """A delivery or a harvest. Anything not in good condition starts in quarantine and cannot go into a batch."""
        item = str(d.get("item") or "").strip()
        if not item:
            raise StoreError("name the item")
        kind = d.get("kind") or "ingredient"
        if kind not in LOT_KINDS:
            raise StoreError("kind is " + ", ".join(LOT_KINDS))
        row = {"item": item[:80], "kind": kind, "supplier": str(d.get("supplier") or ("Brownstone Kitchen" if kind == "grown" else "")).strip()[:80],
               "supplier_lot": str(d.get("supplier_lot") or "").strip()[:60], "received_on": str(d.get("received_on") or dt.date.today().isoformat())[:10],
               "best_by": (str(d["best_by"])[:10] if d.get("best_by") else None), "qty": _num(d.get("qty", 0), "quantity"),
               "unit": str(d.get("unit") or "kg")[:12], "allergens": [str(a).lower() for a in (d.get("allergens") or [])][:12],
               "condition_ok": bool(d.get("condition_ok", True)), "note": str(d.get("note") or "")[:300]}
        if d.get("id"):
            row["id"] = d["id"]
            if d.get("status"):
                return self.set_lot_status(d["id"], d["status"], row)
            return self.s.save("lots", row, self.actor, "lot.edit")
        if kind != "grown" and not row["supplier"]:
            raise StoreError("say who supplied it")
        row["status"] = "accepted" if row["condition_ok"] else "quarantine"
        row["code"] = self._code("lots", f"L-{_day(row['received_on'])}-{_tag(item)}")
        return self.s.save("lots", row, self.actor, "lot.receive")

    def set_lot_status(self, lot_id: str, status: str, extra: dict | None = None) -> dict:
        lot = self.s.get("lots", lot_id)
        if not lot:
            raise StoreError("no such lot")
        if status not in LOT_STATUS:
            raise StoreError("status is " + ", ".join(LOT_STATUS))
        if lot["status"] == "recalled" and status != "recalled":
            raise StoreError("a recalled lot stays recalled")
        out = self.s.save("lots", {**(extra or {}), "id": lot_id, "status": status}, self.actor, f"lot.{status}")
        if status in ("rejected", "recalled"):      # every batch it went into stops until Logan decides
            for b in self.batches_of_lot(lot_id):
                if b["status"] in ("hold", "released"):
                    self.s.save("batches", {"id": b["id"], "status": "hold" if status == "rejected" else "recalled",
                                            "hold_reason": f"lot {lot['code']} {status}"}, self.actor, f"batch.{'hold' if status == 'rejected' else 'recalled'}")
        return out

    # ── batches ─────────────────────────────────────────────────────────────
    def _batch(self, b: dict) -> dict:
        p = self.s.get("products", b["product_id"]) or {}
        used = []
        for bl in self.s.all("batch_lots", "batch_id = ?", (b["id"],)):
            lot = self.s.get("lots", bl["lot_id"]) or {}
            used.append({"id": bl["id"], "lot_id": bl["lot_id"], "code": lot.get("code"), "item": lot.get("item"), "kind": lot.get("kind"),
                         "supplier": lot.get("supplier"), "supplier_lot": lot.get("supplier_lot"), "status": lot.get("status"),
                         "allergens": lot.get("allergens") or [], "qty_used": bl["qty_used"], "unit": bl["unit"]})
        checks = b.get("checks") or {}
        missing = [c for c in BATCH_CHECKS if not checks.get(c)]
        bad = [u["code"] for u in used if u["status"] in ("quarantine", "rejected", "recalled")]
        allergens = sorted({a for u in used for a in u["allergens"]})
        declared = {str(a).lower().replace("egg", "eggs") if a == "egg" else str(a).lower() for a in (p.get("allergens") or [])}
        undeclared = [a for a in allergens if a not in declared and a.rstrip("s") not in {x.rstrip("s") for x in declared}]
        return {**b, "product": p.get("name", ""), "lots": used, "checks_missing": missing, "bad_lots": bad,
                "lot_allergens": allergens, "undeclared_allergens": undeclared,
                "can_release": b["status"] == "hold" and not missing and not bad and bool(used) and not undeclared}

    def batches(self, release_id: str | None = None) -> list[dict]:
        rows = self.s.all("batches", "release_id = ?", (release_id,), "made_on desc, code") if release_id else \
            self.s.all("batches", order="made_on desc, code")
        return [self._batch(b) for b in rows]

    def batch(self, bid: str) -> dict:
        b = self.s.get("batches", bid)
        if not b:
            raise StoreError("no such batch")
        return self._batch(b)

    def batches_of_lot(self, lot_id: str) -> list[dict]:
        ids = [r["batch_id"] for r in self.s.all("batch_lots", "lot_id = ?", (lot_id,))]
        return [b for b in (self.s.get("batches", i) for i in ids) if b]

    def start_batch(self, d: dict) -> dict:
        p = self.s.get("products", d.get("product_id") or "")
        if not p:
            raise StoreError("choose the product")
        made_on = str(d.get("made_on") or dt.date.today().isoformat())[:10]
        row = {"product_id": p["id"], "release_id": d.get("release_id") or None, "made_on": made_on, "site": str(d.get("site") or "")[:80],
               "qty_made": int(_num(d.get("qty_made", 0), "quantity made", 0, 5000)), "qty_wasted": 0, "qty_donated": 0,
               "status": "hold", "checks": {}, "hold_reason": "new batch: checks not done", "note": str(d.get("note") or "")[:300],
               "released_by": "", "code": self._code("batches", f"B-{_day(made_on)}-{_tag(p.get('slug') or p['name'], 8)}")}
        return self._batch(self.s.save("batches", row, self.actor, "batch.start"))

    def update_batch(self, d: dict) -> dict:
        b = self.batch(d.get("id") or "")
        if b["status"] == "recalled":
            raise StoreError("a recalled batch is not edited")
        row = {"id": b["id"]}
        for k in ("qty_made", "qty_wasted", "qty_donated"):
            if k in d:
                row[k] = int(_num(d[k], k.replace("_", " "), 0, 5000))
        if "note" in d:
            row["note"] = str(d["note"])[:300]
        if "site" in d:
            row["site"] = str(d["site"])[:80]
        if "checks" in d:
            row["checks"] = {c: bool((d["checks"] or {}).get(c)) for c in BATCH_CHECKS}
        return self._batch(self.s.save("batches", row, self.actor, "batch.edit"))

    def use_lot(self, batch_id: str, lot_id: str, qty_used, unit: str = "") -> dict:
        b, lot = self.batch(batch_id), self.s.get("lots", lot_id)
        if not lot:
            raise StoreError("no such lot")
        if b["status"] in ("rejected", "recalled"):
            raise StoreError(f"batch {b['code']} is {b['status']}")
        if lot["status"] != "accepted":
            raise StoreError(f"lot {lot['code']} is {lot['status']}: only an accepted lot goes into a batch")
        if lot.get("best_by") and lot["best_by"] < b["made_on"]:
            raise StoreError(f"lot {lot['code']} was best by {lot['best_by']}, before this batch was made")
        have = next((u for u in b["lots"] if u["lot_id"] == lot_id), None)
        row = {"batch_id": batch_id, "lot_id": lot_id, "qty_used": _num(qty_used, "quantity used"), "unit": (unit or lot["unit"])[:12]}
        if have:
            row["id"] = have["id"]
        self.s.save("batch_lots", row, self.actor, "batch.use_lot")
        if b["status"] == "released":               # what went into it changed after release: it is checked again
            self.s.save("batches", {"id": batch_id, "status": "hold", "hold_reason": f"lot {lot['code']} added after release"}, self.actor, "batch.hold")
        return self.batch(batch_id)

    def release(self, batch_id: str, by: str = "") -> dict:
        b = self.batch(batch_id)
        if b["status"] != "hold":
            raise StoreError(f"batch {b['code']} is {b['status']}")
        if not b["lots"]:
            raise StoreError("record the lots that went into this batch first")
        if b["bad_lots"]:
            raise StoreError("these lots are not accepted: " + ", ".join(b["bad_lots"]))
        if b["undeclared_allergens"]:
            raise StoreError(f"a lot carries {', '.join(b['undeclared_allergens'])}, which {b['product']} does not declare: fix the product's allergens or the lots")
        if b["checks_missing"]:
            raise StoreError("still to check: " + ", ".join(b["checks_missing"]))
        self.s.save("batches", {"id": batch_id, "status": "released", "released_at": now(), "released_by": (by or self.actor)[:60],
                                "hold_reason": ""}, self.actor, "batch.release")
        return self.batch(batch_id)

    def hold(self, batch_id: str, reason: str, status: str = "hold") -> dict:
        b = self.batch(batch_id)
        if status not in ("hold", "rejected"):
            raise StoreError("hold or rejected")
        if b["status"] == "recalled":
            raise StoreError("a recalled batch stays recalled")
        if not str(reason).strip():
            raise StoreError("say why")
        self.s.save("batches", {"id": batch_id, "status": status, "hold_reason": str(reason)[:200]}, self.actor, f"batch.{status}")
        return self.batch(batch_id)

    def blocking(self, order: dict) -> list[str]:
        """Why this order cannot be handed over: a batch of one of its products is on hold, rejected or recalled.
        A product with no batch recorded does not block (the batch record is then the thing to catch up on)."""
        out = []
        for line in order.get("items") or []:
            for b in self.s.all("batches", "release_id = ? and product_id = ?", (order.get("release_id"), line.get("product_id"))):
                if b["status"] in BLOCKING:
                    out.append(f"{line.get('name')}: batch {b['code']} is {b['status']}" + (f" ({b['hold_reason']})" if b.get("hold_reason") else ""))
        return out

    # ── trace ───────────────────────────────────────────────────────────────
    def _orders_of(self, b: dict) -> list[dict]:
        rows = self.s.db.execute(
            "select o.id, o.code, o.status, o.walk_in_name, o.profile_id, o.picked_up_at, oi.qty from order_items oi "
            "join orders o on o.id = oi.order_id where oi.product_id = ? and o.release_id is ? and o.status <> 'cancelled' "
            "order by o.code", (b["product_id"], b["release_id"])).fetchall()
        out = []
        for r in rows:
            p = self.s.get("profiles", r["profile_id"]) if r["profile_id"] else None
            out.append({"order_id": r["id"], "code": r["code"], "status": r["status"], "qty": r["qty"], "picked_up_at": r["picked_up_at"],
                        "customer": (p or {}).get("full_name") or r["walk_in_name"] or "", "phone": (p or {}).get("phone") or "",
                        "email": (p or {}).get("email") or "", "batch": b["code"]})
        return out

    def trace_batch(self, batch_id: str) -> dict:
        b = self.batch(batch_id)
        orders = self._orders_of(b)
        out_units = sum(o["qty"] for o in orders if o["status"] == "picked_up")
        waiting = sum(o["qty"] for o in orders if o["status"] in ("confirmed", "ready"))
        other = sum(o["qty"] for o in orders if o["status"] == "no_show")
        siblings = [x["code"] for x in self.s.all("batches", "release_id is ? and product_id = ? and id <> ?",
                                                  (b["release_id"], b["product_id"], b["id"]))]
        return {"batch": b, "back": b["lots"], "forward": orders,
                "count": {"made": b["qty_made"], "picked_up": out_units, "to_collect": waiting, "not_collected": other,
                          "wasted": b["qty_wasted"], "donated": b["qty_donated"],
                          "unaccounted": b["qty_made"] - out_units - waiting - other - b["qty_wasted"] - b["qty_donated"]},
                "shared_with": siblings,
                "incidents": self.s.all("incidents", "batch_id = ?", (b["id"],), "received_at desc")}

    def trace_lot(self, lot_id: str) -> dict:
        lot = self.s.get("lots", lot_id)
        if not lot:
            raise StoreError("no such lot")
        batches = [self._batch(b) for b in self.batches_of_lot(lot_id)]
        forward, seen = [], set()
        for b in batches:
            for o in self._orders_of(b):
                if (o["order_id"], o["batch"]) not in seen:
                    seen.add((o["order_id"], o["batch"]))
                    forward.append(o)
        people = {}
        for o in forward:
            key = o["email"] or o["phone"] or o["customer"] or o["code"]
            people.setdefault(key, {"customer": o["customer"], "phone": o["phone"], "email": o["email"], "orders": []})["orders"].append(o["code"])
        return {"lot": lot, "batches": batches, "forward": forward, "contacts": list(people.values()),
                "units_out": sum(o["qty"] for o in forward if o["status"] == "picked_up")}

    def find(self, code: str) -> dict:
        """Type any code: a lot, a batch, an order or a supplier's lot number."""
        c = str(code).strip()
        if not c:
            raise StoreError("type a lot, batch or order code")
        lot = self.s.all("lots", "code = ? collate nocase or supplier_lot = ? collate nocase", (c, c))
        if lot:
            return {"kind": "lot", **self.trace_lot(lot[0]["id"])}
        b = self.s.all("batches", "code = ? collate nocase", (c,))
        if b:
            return {"kind": "batch", **self.trace_batch(b[0]["id"])}
        o = self.s.all("orders", "code = ? collate nocase", (c,))
        if o:
            return {"kind": "order", **self.trace_order(o[0]["id"])}
        raise StoreError(f"nothing has the code {c}")

    def trace_order(self, order_id: str) -> dict:
        """Back from an order: each line's batch, and the lots and suppliers behind it."""
        o = self.s.get("orders", order_id)
        if not o:
            raise StoreError("no such order")
        lines = []
        for li in self.s.all("order_items", "order_id = ?", (order_id,)):
            bs = [self._batch(b) for b in self.s.all("batches", "release_id is ? and product_id = ?", (o["release_id"], li["product_id"]))]
            lines.append({"name": li["name"], "qty": li["qty"], "batches": [{"id": b["id"], "code": b["code"], "status": b["status"], "lots": b["lots"]} for b in bs]})
        return {"order": {"id": o["id"], "code": o["code"], "status": o["status"]}, "lines": lines}

    def recall(self, kind: str, rid: str, reason: str) -> dict:
        if not str(reason).strip():
            raise StoreError("say why it is recalled")
        if kind == "lot":
            self.set_lot_status(rid, "recalled", {"note": str(reason)[:300]})
            t = self.trace_lot(rid)
        elif kind == "batch":
            self.batch(rid)
            self.s.save("batches", {"id": rid, "status": "recalled", "hold_reason": str(reason)[:200]}, self.actor, "batch.recalled")
            t = self.trace_batch(rid)
            people = {}
            for o in t["forward"]:
                people.setdefault(o["email"] or o["phone"] or o["customer"] or o["code"],
                                  {"customer": o["customer"], "phone": o["phone"], "email": o["email"], "orders": []})["orders"].append(o["code"])
            t["contacts"] = list(people.values())
        else:
            raise StoreError("recall a lot or a batch")
        return t

    # ── incidents ───────────────────────────────────────────────────────────
    def incidents(self, status: str = "") -> list[dict]:
        rows = self.s.all("incidents", "status = ?", (status,), "received_at desc") if status else self.s.all("incidents", order="received_at desc")
        for r in rows:
            r["batch_code"] = (self.s.get("batches", r["batch_id"]) or {}).get("code") if r.get("batch_id") else None
        return rows

    def report_incident(self, d: dict) -> dict:
        text = str(d.get("description") or "").strip()
        if not text:
            raise StoreError("write what the customer said")
        if d.get("id"):
            row = {"id": d["id"], "action": str(d.get("action") or "")[:500]}
            if d.get("status") == "closed":
                if not row["action"].strip():
                    raise StoreError("write what was done before closing")
                row.update(status="closed", closed_at=now())
            return self.s.save("incidents", row, self.actor, "incident.update")
        batch_id = d.get("batch_id") or None
        if not batch_id and d.get("order_id") and d.get("product_id"):
            o = self.s.get("orders", d["order_id"]) or {}
            bs = self.s.all("batches", "release_id is ? and product_id = ?", (o.get("release_id"), d["product_id"]))
            batch_id = bs[0]["id"] if bs else None
        row = {"batch_id": batch_id, "order_id": d.get("order_id") or None, "received_at": now(), "description": text[:1000],
               "illness": bool(d.get("illness")), "status": "open", "action": "",
               "code": self._code("incidents", f"C-{dt.date.today().strftime('%y%m%d')}")}
        out = self.s.save("incidents", row, self.actor, "incident.open")
        if row["illness"] and batch_id:
            b = self.s.get("batches", batch_id)
            if b and b["status"] in ("hold", "released"):
                self.s.save("batches", {"id": batch_id, "status": "hold", "hold_reason": f"illness reported ({row['code']})"}, self.actor, "batch.hold")
        return out
