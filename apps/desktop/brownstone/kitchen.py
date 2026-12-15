"""The kitchen's rules on top of the store: weekly releases, limited stock, pickup slots, orders, payments,
customers and the week's money. Every check here matches the website store's bk_place_order, so an order taken at the
counter follows the same limits as one placed online."""
from __future__ import annotations

import datetime as dt
import json
import re
import uuid
from zoneinfo import ZoneInfo

from .store import (ALLERGENS, CATEGORIES, ORDER_STATUS, PAY_STATUS, RELEASE_STATUS, ROLES, TX_METHOD, UNITS, Store,
                    StoreError, monday, now, parse_ts)

try:
    NY = ZoneInfo("America/New_York")
except Exception:  # noqa: BLE001  a Windows Python without tzdata: fall back to a fixed offset (EST)
    NY = dt.timezone(dt.timedelta(hours=-5))

SLUG = re.compile(r"^[a-z0-9][a-z0-9-]{1,60}$")


def slugify(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")[:60] or "item"


def money(cents: int | None) -> str:
    c = int(cents or 0)
    return f"{'-' if c < 0 else ''}${abs(c) / 100:,.2f}"


def _int(v, name: str, lo: int, hi: int) -> int:
    try:
        n = int(v)
    except (TypeError, ValueError):
        raise StoreError(f"{name} must be a whole number")
    if not lo <= n <= hi:
        raise StoreError(f"{name} must be between {lo} and {hi}")
    return n


def cents(v, name: str = "price") -> int:
    """'12', '12.50', '$12.50' or 1250 (already cents when an int) -> cents."""
    if isinstance(v, int):
        return v
    s = str(v or "").replace("$", "").replace(",", "").strip()
    try:
        return int(round(float(s) * 100))
    except ValueError:
        raise StoreError(f"{name} must be an amount like 12.50")


class Kitchen:
    def __init__(self, store: Store, actor: str = "kitchen"):
        self.s, self.actor = store, actor

    # ── products ────────────────────────────────────────────────────────────
    # ── which kitchen ───────────────────────────────────────────────────────
    def phase(self) -> str:
        """apartment (New York home processor) or shared (the licensed 20-C kitchen). Kept in the site text as
        kitchen.phase, so the website follows it. Shared unless Logan sets apartment; only then are pasta and pickles held back."""
        row = self.s.get("content", "kitchen.phase")
        body = (row or {}).get("body") or {}
        if isinstance(body, str):
            try:
                body = json.loads(body)
            except ValueError:
                body = {}
        return "apartment" if body.get("phase") == "apartment" else "shared"   # the commercial kitchen unless Logan says otherwise

    def set_phase(self, phase: str) -> dict:
        if phase not in ("apartment", "shared"):
            raise StoreError("the kitchen is apartment or shared")
        return self.s.save("content", {"key": "kitchen.phase", "body": {"phase": phase}}, self.actor, "kitchen.phase")

    def _licensed_ok(self, p: dict) -> None:
        if p.get("needs_licensed_kitchen") and self.phase() != "shared":
            raise StoreError(f"{p.get('name')} waits for the licensed kitchen; switch the kitchen to shared in Sync and settings once it's licensed")

    def products(self, include_archived: bool = True) -> list[dict]:
        rows = self.s.all("products", "" if include_archived else "active = 1", order="category, sort, name")
        cost = {r["id"]: r for r in rows}
        for r in rows:
            p, c = r.get("price_cents") or 0, cost[r["id"]].get("cost_cents")
            r["margin_pct"] = round(100 * (p - c) / p, 1) if p and c is not None else None
        return rows

    def save_product(self, d: dict) -> dict:
        row = {k: d[k] for k in ("id", "name", "slug", "category", "description", "ingredients", "allergens", "unit",
                                 "image_path", "needs_licensed_kitchen", "active", "sort") if k in d}
        if "name" in row:
            row["name"] = str(row["name"]).strip()
            if not 2 <= len(row["name"]) <= 80:
                raise StoreError("a product name is 2 to 80 characters")
        if not row.get("id"):
            row.setdefault("slug", slugify(row.get("name", "")))
            row.setdefault("active", True)
            row.setdefault("sort", 100)
            row.setdefault("unit", "each")
            row.setdefault("description", "")
            row.setdefault("ingredients", [])
            row.setdefault("allergens", [])
            row.setdefault("needs_licensed_kitchen", row.get("category") in ("pickles", "pasta"))
            if not row.get("category"):
                raise StoreError("pick a category")
            if "price" not in d and "price_cents" not in d:
                raise StoreError("set a price")
        if "slug" in row and not SLUG.match(row["slug"]):
            raise StoreError("the web address name uses lower-case letters, numbers and dashes")
        if "slug" in row:
            clash = self.s.all("products", "slug = ? and id <> ?", (row["slug"], row.get("id") or ""))
            if clash:
                raise StoreError(f"another product already uses {row['slug']}")
        if "category" in row and row["category"] not in CATEGORIES:
            raise StoreError("category is one of " + ", ".join(CATEGORIES))
        if "unit" in row and row["unit"] not in UNITS:
            raise StoreError("unit is one of " + ", ".join(UNITS))
        if "ingredients" in row:
            if isinstance(row["ingredients"], str):
                row["ingredients"] = [x.strip() for x in row["ingredients"].split(",") if x.strip()]
        if "allergens" in row:
            if isinstance(row["allergens"], str):
                row["allergens"] = [x.strip().lower().replace(" ", "_") for x in row["allergens"].split(",") if x.strip()]
            bad = [a for a in row["allergens"] if a not in ALLERGENS]
            if bad:
                raise StoreError(f"unknown allergen {bad[0]}; use " + ", ".join(ALLERGENS))
        for k in ("price", "cost"):
            if k in d and d[k] not in (None, ""):
                row[f"{k}_cents"] = _int(cents(d[k], k), k, 0, 100000)
        for k in ("price_cents", "cost_cents"):
            if k in d and isinstance(d[k], int):
                row[k] = _int(d[k], k, 0, 100000)
        return self.s.save("products", row, self.actor)

    # ── releases ────────────────────────────────────────────────────────────
    def releases(self) -> list[dict]:
        return self.s.all("releases", order="week_of desc")

    def current_release(self) -> dict | None:
        today = dt.datetime.now(NY).date()
        rows = self.s.all("releases", "week_of >= ? and status <> 'closed'", (str(monday(today)),), order="week_of")
        return rows[0] if rows else (self.releases() or [None])[0]

    def new_release(self, week_of: str | None = None, title: str | None = None, copy_from: str | None = None) -> dict:
        """A draft release for a week (week_of is its Monday), set up the way the business plan runs a drop: orders open
        Sunday 7 PM (the evening before) and close Tuesday 10 PM New York time; pickup Friday 4 to 7 PM and Saturday
        10 AM to 1 PM, in 90-minute windows of 10 orders. copy_from brings the items and quantities of an earlier release."""
        wk = dt.date.fromisoformat(week_of) if week_of else monday(dt.datetime.now(NY).date() + dt.timedelta(days=7))
        wk = monday(wk)
        if self.s.all("releases", "week_of = ? and status <> 'draft'", (str(wk),)):
            raise StoreError(f"the week of {wk:%b} {wk.day} already has a release")
        at = lambda d, h, m=0: dt.datetime.combine(wk + dt.timedelta(days=d), dt.time(h, m), NY).astimezone(dt.timezone.utc).isoformat()
        rel = self.s.save("releases", {"week_of": str(wk), "title": title or f"Week of {wk:%B} {wk.day}",
                                       "story": "", "status": "draft", "opens_at": at(-1, 19), "closes_at": at(1, 22),
                                       "per_order_limit": 6}, self.actor, "release.create")
        for d, (h1, m1), (h2, m2) in ((4, (16, 0), (17, 30)), (4, (17, 30), (19, 0)), (5, (10, 0), (11, 30)), (5, (11, 30), (13, 0))):
            self.s.save("pickup_slots", {"release_id": rel["id"], "starts_at": at(d, h1, m1), "ends_at": at(d, h2, m2),
                                         "capacity": 10, "place": "Address sent with your confirmation"}, self.actor)
        if copy_from:
            for it in self.s.all("release_items", "release_id = ?", (copy_from,)):
                self.s.save("release_items", {"release_id": rel["id"], "product_id": it["product_id"],
                                              "qty_total": it["qty_total"], "per_customer_limit": it["per_customer_limit"],
                                              "price_cents": it["price_cents"], "sort": it["sort"]}, self.actor)
        return rel

    def save_release(self, d: dict) -> dict:
        rel = self.s.get("releases", d["id"]) if d.get("id") else None
        if not rel:
            raise StoreError("no such release")
        row = {"id": rel["id"]}
        for k in ("title", "story"):
            if k in d:
                row[k] = str(d[k]).strip()[:80 if k == "title" else 2000]
        if "per_order_limit" in d:
            row["per_order_limit"] = _int(d["per_order_limit"], "items per order", 1, 50)
        for k in ("opens_at", "closes_at"):
            if k in d:
                if not parse_ts(d[k]):
                    raise StoreError(f"{k.replace('_', ' ')} is not a date and time")
                row[k] = parse_ts(d[k]).astimezone(dt.timezone.utc).isoformat()
        o, c = parse_ts(row.get("opens_at", rel["opens_at"])), parse_ts(row.get("closes_at", rel["closes_at"]))
        if c <= o:
            raise StoreError("the release has to close after it opens")
        if "status" in d:
            st = d["status"]
            if st not in RELEASE_STATUS:
                raise StoreError("status is draft, scheduled, open or closed")
            if st in ("scheduled", "open") and not self.s.all("release_items", "release_id = ? and qty_total > 0", (rel["id"],)):
                raise StoreError("add at least one item with a quantity before the release goes out")
            if st in ("scheduled", "open"):
                others = self.s.all("releases", "week_of = ? and id <> ? and status <> 'draft'", (rel["week_of"], rel["id"]))
                if others:
                    raise StoreError("another release already holds this week")
            row["status"] = st
        return self.s.save("releases", row, self.actor, f"release.{d.get('status', 'update')}")

    def set_item(self, release_id: str, product_id: str, qty_total, per_customer_limit=None, price=None) -> dict:
        rel = self.s.get("releases", release_id)
        prod = self.s.get("products", product_id)
        if not rel or not prod:
            raise StoreError("no such release or product")
        if rel["status"] == "closed":
            raise StoreError("this release is closed")
        qty = _int(qty_total, "quantity", 0, 10000)
        if qty:
            self._licensed_ok(prod)
        cur = self.s.all("release_items", "release_id = ? and product_id = ?", (release_id, product_id))
        if cur:
            stock = self.stock(release_id).get(cur[0]["id"], {})
            if qty < stock.get("reserved", 0):
                raise StoreError(f"{stock['reserved']} of {prod['name']} are already ordered; the quantity can't go below that")
        row = {"id": cur[0]["id"]} if cur else {"release_id": release_id, "product_id": product_id, "sort": prod["sort"],
                                                "per_customer_limit": 2}
        row["qty_total"] = qty
        if per_customer_limit is not None:
            row["per_customer_limit"] = _int(per_customer_limit, "limit per person", 1, 50)
        if price not in (None, ""):
            row["price_cents"] = _int(cents(price), "price", 0, 100000)
        return self.s.save("release_items", row, self.actor, "release.stock")

    def stock(self, release_id: str) -> dict[str, dict]:
        """release_item id -> total, reserved (every order not cancelled), left."""
        out = {}
        for it in self.s.all("release_items", "release_id = ?", (release_id,)):
            with self.s.lock:
                n = self.s.db.execute(
                    "select coalesce(sum(oi.qty), 0) from order_items oi join orders o on o.id = oi.order_id "
                    "where oi.release_item_id = ? and o.status <> 'cancelled'", (it["id"],)).fetchone()[0]
            out[it["id"]] = {"total": it["qty_total"], "reserved": n, "left": max(it["qty_total"] - n, 0)}
        return out

    def board(self, release_id: str | None = None) -> dict:
        rel = self.s.get("releases", release_id) if release_id else self.current_release()
        if not rel:
            return {"release": None, "items": [], "slots": [], "totals": {}}
        st = self.stock(rel["id"])
        prods = {p["id"]: p for p in self.products()}
        items = []
        for it in self.s.all("release_items", "release_id = ?", (rel["id"],), order="sort"):
            p = prods.get(it["product_id"], {})
            price = it["price_cents"] if it["price_cents"] is not None else p.get("price_cents", 0)
            items.append({**it, **st[it["id"]], "name": p.get("name"), "category": p.get("category"), "unit": p.get("unit"),
                          "price_cents": price, "cost_cents": p.get("cost_cents"),
                          "needs_licensed_kitchen": p.get("needs_licensed_kitchen")})
        slots = []
        for sl in self.s.all("pickup_slots", "release_id = ?", (rel["id"],), order="starts_at"):
            with self.s.lock:
                n = self.s.db.execute("select count(*) from orders where slot_id = ? and status <> 'cancelled'",
                                      (sl["id"],)).fetchone()[0]
            slots.append({**sl, "booked": n})
        rev = sum(i["reserved"] * (i["price_cents"] or 0) for i in items)
        cost = sum(i["reserved"] * (i["cost_cents"] or 0) for i in items)
        full = sum(i["total"] * (i["price_cents"] or 0) for i in items)
        return {"release": rel, "items": items, "slots": slots,
                "totals": {"units_total": sum(i["total"] for i in items), "units_reserved": sum(i["reserved"] for i in items),
                           "booked_cents": rev, "materials_cents": cost, "sellout_cents": full,
                           "orders": len(self.s.all("orders", "release_id = ? and status <> 'cancelled'", (rel["id"],)))}}

    def save_slot(self, d: dict) -> dict:
        row = {k: d[k] for k in ("id", "release_id", "starts_at", "ends_at", "capacity", "place") if k in d}
        if "capacity" in row:
            row["capacity"] = _int(row["capacity"], "orders per pickup time", 1, 500)
        for k in ("starts_at", "ends_at"):
            if k in row:
                if not parse_ts(row[k]):
                    raise StoreError("pickup times need a date and time")
                row[k] = parse_ts(row[k]).astimezone(dt.timezone.utc).isoformat()
        if not row.get("id") and not (row.get("release_id") and row.get("starts_at") and row.get("ends_at")):
            raise StoreError("a pickup time needs its release, a start and an end")
        return self.s.save("pickup_slots", row, self.actor, "slot.save")

    # ── orders ──────────────────────────────────────────────────────────────
    def order(self, oid: str) -> dict | None:
        o = self.s.get("orders", oid)
        if not o:
            return None
        o["items"] = self.s.all("order_items", "order_id = ?", (oid,))
        o["transactions"] = self.s.all("transactions", "order_id = ?", (oid,), order="created_at")
        o["paid_cents"] = sum(t["amount_cents"] for t in o["transactions"])
        o["due_cents"] = (o["total_cents"] or 0) - o["paid_cents"]
        prof = self.s.get("profiles", o["profile_id"]) if o.get("profile_id") else None
        o["customer"] = (prof or {}).get("full_name") or o.get("walk_in_name") or "Walk-in"
        o["allergy_note"] = (prof or {}).get("allergy_note")
        o["phone"] = (prof or {}).get("phone")
        return o

    def orders(self, release_id: str | None = None, status: str | None = None) -> list[dict]:
        where, args = [], []
        if release_id:
            where.append("release_id = ?"), args.append(release_id)
        if status:
            where.append("status = ?"), args.append(status)
        return [self.order(o["id"]) for o in self.s.all("orders", " and ".join(where), tuple(args), order="created_at desc")]

    def pickup(self, release_id: str | None = None) -> list[dict]:
        """Pickup sheet: each slot with its orders, the items to bag and what is still to pay."""
        b = self.board(release_id)
        if not b["release"]:
            return []
        out = []
        for sl in b["slots"]:
            os_ = [self.order(o["id"]) for o in self.s.all("orders", "slot_id = ? and status <> 'cancelled'", (sl["id"],),
                                                           order="code")]
            out.append({**sl, "orders": os_})
        loose = [self.order(o["id"]) for o in self.s.all("orders", "release_id = ? and slot_id is null and status <> 'cancelled'",
                                                         (b["release"]["id"],))]
        if loose:
            out.append({"id": None, "starts_at": None, "ends_at": None, "capacity": 0, "booked": len(loose),
                        "place": "No pickup time", "orders": loose})
        return out

    def walk_in(self, release_id: str, name: str, items: list[dict], slot_id: str | None = None, note: str = "",
                source: str = "desktop") -> dict:
        """An order taken at the counter or by phone: the same stock, per-order and slot limits as the site."""
        rel = self.s.get("releases", release_id)
        if not rel or rel["status"] not in ("open", "scheduled", "closed"):
            raise StoreError("orders go on a release that is scheduled, open or closed, not a draft")
        name = str(name or "").strip()
        if not name:
            raise StoreError("whose order is it? add a name")
        if slot_id:
            sl = next((x for x in self.board(release_id)["slots"] if x["id"] == slot_id), None)
            if not sl:
                raise StoreError("that pickup time is not in this release")
            if sl["booked"] >= sl["capacity"]:
                raise StoreError("that pickup time is full")
        st = self.stock(release_id)
        lines, units, sub = [], 0, 0
        for it in items:
            ri = self.s.get("release_items", it.get("release_item_id"))
            if not ri or ri["release_id"] != release_id:
                raise StoreError("an item is not in this release")
            q = _int(it.get("qty"), "quantity", 1, 50)
            p = self.s.get("products", ri["product_id"])
            self._licensed_ok(p)
            if q > st[ri["id"]]["left"]:
                raise StoreError(f"only {st[ri['id']]['left']} left of {p['name']}")
            price = ri["price_cents"] if ri["price_cents"] is not None else p["price_cents"]
            lines.append((ri, p, q, price))
            units += q
            sub += q * price
        if not lines:
            raise StoreError("the order is empty")
        if units > rel["per_order_limit"]:
            raise StoreError(f"one order holds up to {rel['per_order_limit']} items this week")
        o = self.s.save("orders", {"code": f"LOCAL-{uuid.uuid4().hex[:6].upper()}", "profile_id": None,
                                   "walk_in_name": name[:80], "release_id": release_id, "slot_id": slot_id,
                                   "status": "confirmed", "subtotal_cents": sub, "tax_cents": 0, "total_cents": sub,
                                   "payment_status": "pay_at_pickup", "note": (note or "")[:300] or None,
                                   "source": source if source in ("desktop", "phone") else "desktop"},
                        self.actor, "order.walk_in")
        for ri, p, q, price in lines:
            self.s.save("order_items", {"order_id": o["id"], "release_item_id": ri["id"], "product_id": p["id"],
                                        "name": p["name"], "qty": q, "unit_price_cents": price}, self.actor)
        return self.order(o["id"])

    def set_status(self, oid: str, status: str) -> dict:
        o = self.s.get("orders", oid)
        if not o:
            raise StoreError("no such order")
        if status not in ORDER_STATUS:
            raise StoreError("status is " + ", ".join(ORDER_STATUS))
        if o["status"] == "cancelled" and status != "cancelled":
            raise StoreError("a cancelled order stays cancelled; take a new order instead")
        if status in ("ready", "picked_up"):        # lot tracing: nothing from a held, rejected or recalled batch goes out
            from .trace import Trace
            why = Trace(self.s, self.actor).blocking(self.order(oid) or {})
            if why:
                raise StoreError("this order cannot go out yet. " + "; ".join(why))
        row = {"id": oid, "status": status}
        if status == "picked_up":
            row["picked_up_at"] = now()
        return self.s.save("orders", row, self.actor, f"order.{status}")

    def record_payment(self, oid: str, amount=None, method: str = "cash", kind: str = "payment", note: str = "",
                       provider_ref: str | None = None) -> dict:
        o = self.order(oid)
        if not o:
            raise StoreError("no such order")
        if method not in TX_METHOD:
            raise StoreError("method is " + ", ".join(TX_METHOD))
        if provider_ref and re.search(r"\d{12,}", provider_ref.replace(" ", "")):
            raise StoreError("a payment reference never holds a card number")
        amt = cents(amount, "amount") if amount not in (None, "") else (o["due_cents"] if kind == "payment" else 0)
        if kind == "refund":
            amt = -abs(amt)
            if abs(amt) > o["paid_cents"]:
                raise StoreError(f"only {money(o['paid_cents'])} was paid on this order")
        elif kind == "payment":
            amt = abs(amt)
        if amt == 0:
            raise StoreError("nothing to record: the amount is zero")
        self.s.save("transactions", {"order_id": oid, "kind": kind, "method": method, "amount_cents": amt,
                                     "provider_ref": provider_ref, "note": (note or "")[:200] or None},
                    self.actor, f"money.{kind}")
        o = self.order(oid)
        paid, total = o["paid_cents"], o["total_cents"] or 0
        ps = ("paid" if paid >= total and total > 0 else "refunded" if paid <= 0 and kind == "refund"
              else "part_refunded" if kind == "refund" else o["payment_status"])
        if ps != o["payment_status"]:
            self.s.save("orders", {"id": oid, "payment_status": ps}, self.actor, "order.payment_status")
        return self.order(oid)

    def comp(self, oid: str, note: str = "") -> dict:
        self.s.save("orders", {"id": oid, "payment_status": "comped", "note": (note or "comped")[:300]}, self.actor, "order.comped")
        return self.order(oid)

    # ── customers ───────────────────────────────────────────────────────────
    def customers(self, q: str = "") -> list[dict]:
        rows = self.s.all("profiles", "lower(full_name) like ? or lower(coalesce(email,'')) like ?" if q else "",
                          (f"%{q.lower()}%", f"%{q.lower()}%") if q else (), order="full_name")
        for r in rows:
            os_ = self.s.all("orders", "profile_id = ? and status <> 'cancelled'", (r["id"],), order="created_at")
            r["orders"] = len(os_)
            r["spent_cents"] = sum(o["total_cents"] or 0 for o in os_ if o["status"] == "picked_up")
            r["last_order"] = os_[-1]["created_at"] if os_ else None
            r["no_shows"] = sum(1 for o in os_ if o["status"] == "no_show")
        return rows

    def customer(self, pid: str) -> dict | None:
        p = self.s.get("profiles", pid)
        if p:
            p["history"] = [self.order(o["id"]) for o in self.s.all("orders", "profile_id = ?", (pid,), order="created_at desc")]
        return p

    def save_customer(self, d: dict) -> dict:
        row = {k: d[k] for k in ("id", "full_name", "phone", "role", "allergy_note") if k in d}
        if not row.get("id") or not self.s.get("profiles", row["id"]):
            raise StoreError("customer accounts are made by signing up on the site; take a walk-in order instead")
        if "role" in row and row["role"] not in ROLES:
            raise StoreError("role is customer, staff or owner")
        if "phone" in row and row["phone"] and not re.fullmatch(r"[0-9+() .-]{7,25}", row["phone"]):
            raise StoreError("that phone number has characters a phone number doesn't")
        return self.s.save("profiles", row, self.actor, "customer.update")

    # ── money ───────────────────────────────────────────────────────────────
    def money_week(self, release_id: str | None = None) -> dict:
        b = self.board(release_id)
        if not b["release"]:
            return {}
        rid = b["release"]["id"]
        with self.s.lock:
            tx = [dict(r) for r in self.s.db.execute(
                "select t.* from transactions t join orders o on o.id = t.order_id where o.release_id = ? order by t.created_at",
                (rid,))]
        by = {}
        for t in tx:
            by.setdefault(t["method"], 0)
            by[t["method"]] += t["amount_cents"]
        os_ = self.s.all("orders", "release_id = ?", (rid,))
        picked = [o for o in os_ if o["status"] == "picked_up"]
        return {"release": b["release"], "collected_cents": sum(t["amount_cents"] for t in tx), "by_method": by,
                "booked_cents": b["totals"]["booked_cents"], "materials_cents": b["totals"]["materials_cents"],
                "gross_margin_cents": b["totals"]["booked_cents"] - b["totals"]["materials_cents"],
                "outstanding_cents": sum((o["total_cents"] or 0) for o in os_
                                         if o["status"] in ("confirmed", "ready", "picked_up") and o["payment_status"] == "pay_at_pickup"),
                "orders": len([o for o in os_ if o["status"] != "cancelled"]), "picked_up": len(picked),
                "no_shows": len([o for o in os_ if o["status"] == "no_show"]),
                "cancelled": len([o for o in os_ if o["status"] == "cancelled"]), "transactions": tx}

    # ── site text ───────────────────────────────────────────────────────────
    def content(self) -> list[dict]:
        return self.s.all("content", order="key")

    def save_content(self, key: str, body) -> dict:
        if not re.fullmatch(r"[a-z0-9][a-z0-9_.-]{1,60}", key or ""):
            raise StoreError("a site text key looks like site.about")
        return self.s.save("content", {"key": key, "body": body}, self.actor, "content.save")
