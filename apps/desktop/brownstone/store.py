"""The kitchen's local copy of the store (SQLite), its outbox of changes waiting to sync, and its action log.

Every change made in the app is written to its table and to the outbox in one transaction, and logged in a
hash-chained action log. The syncer sends the outbox to the website's store and pulls the store's changes back.
Nothing is deleted: products are archived (active off), orders are cancelled, money rows are only ever added.
"""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import sqlite3
import threading
import uuid
from pathlib import Path

CATEGORIES = ("sourdough", "artisan", "crackers", "pasta", "pickles", "pantry")
UNITS = ("each", "loaf", "box", "bag", "jar", "lb", "half_lb")
ALLERGENS = ("wheat", "milk", "egg", "sesame", "soy", "tree_nut", "peanut", "fish", "shellfish", "mustard")
RELEASE_STATUS = ("draft", "scheduled", "open", "closed")
ORDER_STATUS = ("confirmed", "ready", "picked_up", "cancelled", "no_show")
PAY_STATUS = ("pay_at_pickup", "paid", "refunded", "part_refunded", "comped")
TX_KIND = ("payment", "refund", "adjustment")
TX_METHOD = ("card", "cash", "transfer", "other")
ROLES = ("customer", "staff", "owner")

# name -> remote table, columns, json columns, bool columns, the column that orders changes, columns never sent up
TABLES: dict[str, dict] = {
    "products": {"remote": "bk_products", "stamp": "updated_at",
                 "cols": ["id", "slug", "name", "category", "description", "ingredients", "allergens", "unit", "price_cents",
                          "cost_cents", "image_path", "needs_licensed_kitchen", "active", "sort", "created_at", "updated_at"],
                 "json": ["ingredients", "allergens"], "bool": ["needs_licensed_kitchen", "active"]},
    "releases": {"remote": "bk_releases", "stamp": "updated_at",
                 "cols": ["id", "week_of", "title", "story", "status", "opens_at", "closes_at", "per_order_limit",
                          "created_at", "updated_at"], "json": [], "bool": []},
    "release_items": {"remote": "bk_release_items", "stamp": "updated_at",
                      "cols": ["id", "release_id", "product_id", "qty_total", "per_customer_limit", "price_cents", "sort",
                               "updated_at"], "json": [], "bool": []},
    "pickup_slots": {"remote": "bk_pickup_slots", "stamp": "updated_at",
                     "cols": ["id", "release_id", "starts_at", "ends_at", "capacity", "place", "updated_at"],
                     "json": [], "bool": []},
    "profiles": {"remote": "bk_profiles", "stamp": "updated_at",
                 "cols": ["id", "full_name", "phone", "email", "role", "email_opt_in", "sms_opt_in", "consent_at",
                          "allergy_note", "created_at", "updated_at"], "json": [], "bool": ["email_opt_in", "sms_opt_in"],
                 "local_only_insert": True},          # profiles are made by sign-up on the site, never from here
    "orders": {"remote": "bk_orders", "stamp": "updated_at",
               "cols": ["id", "code", "profile_id", "walk_in_name", "release_id", "slot_id", "status", "subtotal_cents",
                        "tax_cents", "total_cents", "payment_status", "note", "source", "picked_up_at", "created_at",
                        "updated_at"], "json": [], "bool": []},
    "order_items": {"remote": "bk_order_items", "stamp": None,
                    "cols": ["id", "order_id", "release_item_id", "product_id", "name", "qty", "unit_price_cents"],
                    "json": [], "bool": []},
    "transactions": {"remote": "bk_transactions", "stamp": "created_at", "append_only": True,
                     "cols": ["id", "order_id", "kind", "method", "amount_cents", "provider_ref", "note", "by_profile",
                              "created_at"], "json": [], "bool": []},
    "content": {"remote": "bk_content", "stamp": "updated_at", "pk": "key",
                "cols": ["key", "body", "updated_at"], "json": ["body"], "bool": []},
}
TABLES.update({
    # lot tracing (supabase/migrations/20261215130000_brownstone_lots.sql): staff only, never deleted
    "lots": {"remote": "bk_lots", "stamp": "updated_at",
             "cols": ["id", "code", "kind", "item", "supplier", "supplier_lot", "received_on", "best_by", "qty", "unit",
                      "allergens", "condition_ok", "status", "note", "created_at", "updated_at"],
             "json": ["allergens"], "bool": ["condition_ok"]},
    "batches": {"remote": "bk_batches", "stamp": "updated_at",
                "cols": ["id", "code", "release_id", "product_id", "made_on", "site", "qty_made", "qty_wasted",
                         "qty_donated", "status", "checks", "hold_reason", "released_at", "released_by", "note",
                         "created_at", "updated_at"], "json": ["checks"], "bool": []},
    "batch_lots": {"remote": "bk_batch_lots", "stamp": "updated_at",
                   "cols": ["id", "batch_id", "lot_id", "qty_used", "unit", "updated_at"], "json": [], "bool": []},
    "incidents": {"remote": "bk_incidents", "stamp": "updated_at",
                  "cols": ["id", "code", "batch_id", "order_id", "received_at", "description", "illness", "status",
                           "action", "closed_at", "created_at", "updated_at"], "json": [], "bool": ["illness"]},
})
LOT_KINDS = ("ingredient", "packaging", "label", "grown", "other")
LOT_STATUS = ("quarantine", "accepted", "rejected", "used_up", "recalled")
BATCH_STATUS = ("hold", "released", "rejected", "recalled")
BATCH_CHECKS = ("lots", "label", "allergens", "records")   # every one ticked before a batch can be released
SERVER_SET = {"orders": ["code"]}          # columns the store fills in; never sent while still a local placeholder


def now() -> str:
    return dt.datetime.now(dt.timezone.utc).isoformat(timespec="microseconds")


def parse_ts(s: str | None) -> dt.datetime | None:
    if not s:
        return None
    s = str(s).replace("Z", "+00:00")
    if len(s) == 10:
        s += "T00:00:00+00:00"
    try:
        t = dt.datetime.fromisoformat(s)
    except ValueError:
        return None
    return t if t.tzinfo else t.replace(tzinfo=dt.timezone.utc)


def newer(a: str | None, b: str | None) -> bool:
    """True when time a is after time b (either may be missing)."""
    ta, tb = parse_ts(a), parse_ts(b)
    return bool(ta and (tb is None or ta > tb))


def monday(d: dt.date) -> dt.date:
    return d - dt.timedelta(days=d.weekday())


class StoreError(ValueError):
    """A change the kitchen's rules refuse; the message is shown as it is."""


class Store:
    def __init__(self, path: Path | str):
        self.path = str(path)
        self.lock = threading.RLock()
        self.db = sqlite3.connect(self.path, check_same_thread=False, isolation_level=None)
        self.db.row_factory = sqlite3.Row
        self.db.execute("pragma journal_mode=wal")
        self.db.execute("pragma foreign_keys=off")
        self._schema()

    # ── schema ──────────────────────────────────────────────────────────────
    def _schema(self) -> None:
        with self.lock:
            for name, spec in TABLES.items():
                pk = spec.get("pk", "id")
                cols = ", ".join(f"{c} {'primary key' if c == pk else ''}".strip() for c in spec["cols"])
                self.db.execute(f"create table if not exists {name} ({cols})")
            self.db.executescript("""
                create table if not exists outbox (seq integer primary key autoincrement, tbl text not null, op text not null,
                    row_id text not null, payload text not null, base_stamp text, created_at text not null,
                    tries integer not null default 0, last_error text);
                create table if not exists conflicts (seq integer primary key autoincrement, tbl text, row_id text,
                    local text, remote text, at text, seen integer not null default 0);
                create table if not exists meta (key text primary key, value text);
                create table if not exists seen (tbl text, row_id text, stamp text, primary key (tbl, row_id));
                create table if not exists jarvis_map (kind text, local_id text, jarvis_id text, synced_hash text,
                    at text, primary key (kind, local_id));
                create table if not exists log (seq integer primary key autoincrement, at text, actor text, action text,
                    entity text, entity_id text, data text, prev text, hash text);
                create index if not exists ri_release on release_items(release_id);
                create index if not exists oi_order on order_items(order_id);
                create index if not exists o_release on orders(release_id);
                create index if not exists o_profile on orders(profile_id);
                create index if not exists tx_order on transactions(order_id);
                create index if not exists bl_batch on batch_lots(batch_id);
                create index if not exists bl_lot on batch_lots(lot_id);
                create index if not exists b_release on batches(release_id, product_id);
            """)

    # ── rows ────────────────────────────────────────────────────────────────
    @staticmethod
    def _out(name: str, r: sqlite3.Row | None) -> dict | None:
        if r is None:
            return None
        spec = TABLES[name]
        d = dict(r)
        for c in spec["json"]:
            try:
                d[c] = json.loads(d[c]) if d[c] is not None else ([] if c != "body" else {})
            except (TypeError, ValueError):
                d[c] = [] if c != "body" else {}
        for c in spec["bool"]:
            d[c] = bool(d[c]) if d[c] is not None else False
        return d

    @staticmethod
    def _in(name: str, row: dict) -> dict:
        spec = TABLES[name]
        d = {c: row.get(c) for c in spec["cols"] if c in row}
        for c in spec["json"]:
            if c in d and not isinstance(d[c], str):
                d[c] = json.dumps(d[c], ensure_ascii=False)
        for c in spec["bool"]:
            if c in d and d[c] is not None:
                d[c] = 1 if d[c] else 0
        return d

    def get(self, name: str, rid: str) -> dict | None:
        pk = TABLES[name].get("pk", "id")
        with self.lock:
            return self._out(name, self.db.execute(f"select * from {name} where {pk} = ?", (rid,)).fetchone())

    def all(self, name: str, where: str = "", args: tuple = (), order: str = "") -> list[dict]:
        sql = f"select * from {name}" + (f" where {where}" if where else "") + (f" order by {order}" if order else "")
        with self.lock:
            return [self._out(name, r) for r in self.db.execute(sql, args).fetchall()]

    def _write(self, name: str, d: dict) -> None:
        pk = TABLES[name].get("pk", "id")
        cols = list(d)
        sets = ", ".join(f"{c} = excluded.{c}" for c in cols if c != pk)
        self.db.execute(f"insert into {name} ({', '.join(cols)}) values ({', '.join('?' for _ in cols)}) "
                        f"on conflict({pk}) do " + (f"update set {sets}" if sets else "nothing"), [d[c] for c in cols])

    def save(self, name: str, row: dict, actor: str = "kitchen", action: str | None = None) -> dict:
        """A change made in the app: written locally, queued for the store, logged."""
        spec = TABLES[name]
        pk = spec.get("pk", "id")
        with self.lock:
            self.db.execute("begin immediate")
            try:
                before = self.get(name, row[pk]) if row.get(pk) else None
                if before and spec.get("append_only"):
                    raise StoreError("money rows are never edited; add a refund or an adjustment instead")
                if not before and spec.get("local_only_insert"):
                    raise StoreError("customer accounts are made by signing up on the site")
                merged = {**(before or {}), **row}
                if not merged.get(pk):
                    merged[pk] = str(uuid.uuid4())
                stamp = spec["stamp"]
                if stamp == "updated_at":
                    merged["updated_at"] = now()
                if "created_at" in spec["cols"] and not merged.get("created_at"):
                    merged["created_at"] = now()
                self._write(name, self._in(name, merged))
                payload = {k: merged.get(k) for k in spec["cols"]
                           if k in merged and k not in ("created_at",) and (before is None or k in row or k == "updated_at")}
                payload[pk] = merged[pk]
                for c in SERVER_SET.get(name, []):
                    if str(payload.get(c) or "").startswith("LOCAL-"):
                        payload.pop(c, None)
                self.db.execute("insert into outbox (tbl, op, row_id, payload, base_stamp, created_at) values (?,?,?,?,?,?)",
                                (name, "insert" if before is None else "update", merged[pk],
                                 json.dumps(payload, ensure_ascii=False, default=str),
                                 (before or {}).get(stamp) if stamp else None, now()))
                self._log(actor, action or f"{name}.{'create' if before is None else 'update'}", name, merged[pk],
                          {k: payload[k] for k in payload if k not in ("cost_cents", "allergy_note", "phone", "email")})
                self.db.execute("commit")
            except Exception:
                self.db.execute("rollback")
                raise
        return self.get(name, merged[pk])

    def apply_remote(self, name: str, rows: list[dict]) -> dict:
        """Rows pulled from the store. The store is the master: a row with a change still waiting here is kept as the
        store has it, and the app's version goes to Conflicts to be looked at (nothing is lost)."""
        spec = TABLES[name]
        pk = spec.get("pk", "id")
        took = clashed = 0
        with self.lock:
            self.db.execute("begin immediate")
            try:
                for r in rows:
                    rid = str(r.get(pk))
                    pending = self.db.execute("select seq, payload from outbox where tbl = ? and row_id = ?",
                                              (name, rid)).fetchall()
                    local = self.get(name, rid)
                    known = self.seen_stamp(name, rid)
                    if spec["stamp"] and r.get(spec["stamp"]):
                        self.db.execute("insert or replace into seen (tbl, row_id, stamp) values (?,?,?)",
                                        (name, rid, r[spec["stamp"]]))
                    # a clash only when someone else changed the row after the copy this app last had from the store
                    if pending and local and known and newer(r.get(spec["stamp"]), known):
                        self.db.execute("insert into conflicts (tbl, row_id, local, remote, at) values (?,?,?,?,?)",
                                        (name, rid, json.dumps(local, default=str), json.dumps(r, default=str), now()))
                        self.db.execute("delete from outbox where tbl = ? and row_id = ?", (name, rid))
                        clashed += 1
                    elif pending:
                        continue          # our change goes up next; the store's older copy is not taken
                    self._write(name, self._in(name, {**(local or {}), **r}))
                    took += 1
                self.db.execute("commit")
            except Exception:
                self.db.execute("rollback")
                raise
        return {"took": took, "conflicts": clashed}

    def seen_stamp(self, name: str, rid: str) -> str | None:
        """The store's own timestamp on the last copy of this row the app saw (pulled, or echoed back on a send)."""
        with self.lock:
            row = self.db.execute("select stamp from seen where tbl = ? and row_id = ?", (name, rid)).fetchone()
        return row[0] if row else None

    def mark_seen(self, name: str, rid: str, stamp: str | None) -> None:
        if stamp:
            with self.lock:
                self.db.execute("insert or replace into seen (tbl, row_id, stamp) values (?,?,?)", (name, rid, stamp))

    # ── outbox, meta, log ───────────────────────────────────────────────────
    def outbox(self, limit: int = 500) -> list[dict]:
        with self.lock:
            return [dict(r) | {"payload": json.loads(r["payload"])}
                    for r in self.db.execute("select * from outbox order by seq limit ?", (limit,)).fetchall()]

    def outbox_done(self, seq: int) -> None:
        with self.lock:
            self.db.execute("delete from outbox where seq = ?", (seq,))

    def outbox_failed(self, seq: int, error: str) -> None:
        with self.lock:
            self.db.execute("update outbox set tries = tries + 1, last_error = ? where seq = ?", (error[:500], seq))

    def pending(self) -> int:
        with self.lock:
            return self.db.execute("select count(*) from outbox").fetchone()[0]

    def conflicts(self, seen: bool = False) -> list[dict]:
        with self.lock:
            return [dict(r) | {"local": json.loads(r["local"]), "remote": json.loads(r["remote"])}
                    for r in self.db.execute("select * from conflicts where seen = ? order by seq", (1 if seen else 0,))]

    def conflict_seen(self, seq: int) -> None:
        with self.lock:
            self.db.execute("update conflicts set seen = 1 where seq = ?", (seq,))

    def meta(self, key: str, default: str | None = None) -> str | None:
        with self.lock:
            r = self.db.execute("select value from meta where key = ?", (key,)).fetchone()
        return r[0] if r else default

    def set_meta(self, key: str, value: str) -> None:
        with self.lock:
            self.db.execute("insert into meta values (?, ?) on conflict(key) do update set value = excluded.value",
                            (key, str(value)))

    def _log(self, actor: str, action: str, entity: str, entity_id: str, data: dict) -> None:
        prev = self.db.execute("select hash from log order by seq desc limit 1").fetchone()
        prev = prev[0] if prev else "0" * 64
        at = now()
        body = json.dumps({"at": at, "actor": actor, "action": action, "entity": entity, "id": entity_id, "data": data},
                          sort_keys=True, default=str, ensure_ascii=False)
        h = hashlib.sha256((prev + body).encode()).hexdigest()
        self.db.execute("insert into log (at, actor, action, entity, entity_id, data, prev, hash) values (?,?,?,?,?,?,?,?)",
                        (at, actor, action, entity, entity_id, json.dumps(data, default=str, ensure_ascii=False), prev, h))

    def log(self, actor: str, action: str, entity: str, entity_id: str, data: dict | None = None) -> None:
        with self.lock:
            self._log(actor, action, entity, entity_id, data or {})

    def log_rows(self, limit: int = 200, after: int = 0) -> list[dict]:
        with self.lock:
            return [dict(r) | {"data": json.loads(r["data"] or "{}")} for r in
                    self.db.execute("select * from log where seq > ? order by seq desc limit ?", (after, limit))]

    def log_intact(self) -> bool:
        """Re-walks the hash chain: False when any line was changed after it was written."""
        prev = "0" * 64
        with self.lock:
            for r in self.db.execute("select * from log order by seq"):
                body = json.dumps({"at": r["at"], "actor": r["actor"], "action": r["action"], "entity": r["entity"],
                                   "id": r["entity_id"], "data": json.loads(r["data"] or "{}")},
                                  sort_keys=True, default=str, ensure_ascii=False)
                if r["prev"] != prev or hashlib.sha256((prev + body).encode()).hexdigest() != r["hash"]:
                    return False
                prev = r["hash"]
        return True

    def jarvis_id(self, kind: str, local_id: str) -> tuple[str | None, str | None]:
        with self.lock:
            r = self.db.execute("select jarvis_id, synced_hash from jarvis_map where kind = ? and local_id = ?",
                                (kind, local_id)).fetchone()
        return (r[0], r[1]) if r else (None, None)

    def set_jarvis_id(self, kind: str, local_id: str, jarvis_id: str, synced_hash: str) -> None:
        with self.lock:
            self.db.execute("insert into jarvis_map values (?,?,?,?,?) on conflict(kind, local_id) do update set "
                            "jarvis_id = excluded.jarvis_id, synced_hash = excluded.synced_hash, at = excluded.at",
                            (kind, local_id, jarvis_id, synced_hash, now()))
