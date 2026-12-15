"""Sample data for trying the app with no store connected (--demo). Every sample is marked as one; none of it syncs
unless the person signs in to the store and chooses to keep it."""
from __future__ import annotations

import datetime as dt
import uuid

from .kitchen import NY, Kitchen
from .store import Store, monday

PRODUCTS = [   # prices and unit costs from the business plan (Dec 15, 2026)
    ("Country sourdough", "sourdough", "loaf", 1400, 210, ["organic bread flour", "whole wheat flour", "water", "sea salt", "levain"], ["wheat"],
     "Three-day loaf: stone-milled wheat, water, salt and a starter. Dark crust, open crumb. 800 g."),
    ("Seeded whole-grain", "sourdough", "loaf", 1400, 260, ["whole wheat flour", "bread flour", "water", "sunflower seed", "flax", "sesame", "sea salt", "levain"], ["wheat", "sesame"],
     "Whole grain and toasted seeds. Slices thin, keeps a week. 800 g."),
    ("Rye", "sourdough", "loaf", 1400, 230, ["rye flour", "bread flour", "water", "caraway", "sea salt", "levain"], ["wheat"],
     "Sour, dense rye with caraway. 800 g."),
    ("Sourdough crackers, olive oil and sea salt", "crackers", "bag", 900, 107, ["bread flour", "sourdough starter", "olive oil", "sea salt"], ["wheat"],
     "Rolled thin from the week's starter, baked twice. 4 oz bag."),
    ("Fresh egg tagliatelle", "pasta", "lb", 1400, 305, ["00 flour", "semolina", "eggs"], ["wheat", "egg"],
     "Cut by hand. Keep refrigerated. Shared licensed kitchen only."),
    ("Half-sour pickles", "pickles", "jar", 1200, 270, ["kirby cucumbers", "water", "sea salt", "garlic", "dill", "mustard seed"], ["mustard"],
     "Lacto-fermented, pint jar. Keep refrigerated. Shared licensed kitchen only."),
]


def seed(store: Store) -> dict:
    if store.all("products"):
        return {"seeded": False}
    k = Kitchen(store, "demo")
    ids = []
    for i, (name, cat, unit, price, cost, ing, alg, desc) in enumerate(PRODUCTS):
        p = k.save_product({"name": name, "category": cat, "unit": unit, "price_cents": price, "cost_cents": cost,
                            "ingredients": ing, "allergens": alg, "description": desc, "sort": (i + 1) * 10,
                            "needs_licensed_kitchen": cat in ("pasta", "pickles")})
        ids.append(p["id"])
    wk = monday(dt.datetime.now(NY).date())
    rel = k.new_release(str(wk), "Sample week: first bake")
    for pid, qty in zip(ids, (16, 8, 8, 40, 0, 0)):     # the plan's apartment-phase week: 32 loaves, 40 cracker bags
        if qty:
            k.set_item(rel["id"], pid, qty, 2)
    k.save_release({"id": rel["id"], "status": "open", "story": "Sample release for trying the app. Nothing here is real."})
    # three sample customers, as if they had signed up on the site
    people = [("Sample Customer A", True), ("Sample Customer B", False), ("Sample Customer C", True)]
    pids = []
    for name, opt in people:
        pid = str(uuid.uuid4())
        with store.lock:
            store.db.execute("insert into profiles (id, full_name, email, role, email_opt_in, sms_opt_in, created_at, updated_at) "
                             "values (?,?,?,?,?,0,?,?)", (pid, name, f"{name.split()[-1].lower()}@example.test", "customer",
                                                          1 if opt else 0, dt.datetime.now(dt.timezone.utc).isoformat(),
                                                          dt.datetime.now(dt.timezone.utc).isoformat()))
        pids.append(pid)
    b = k.board(rel["id"])
    items = {i["name"]: i["id"] for i in b["items"]}
    slots = [s["id"] for s in b["slots"]]
    o1 = k.walk_in(rel["id"], "Counter sample", [{"release_item_id": items["Country sourdough"], "qty": 2},
                                                 {"release_item_id": items["Sourdough crackers, olive oil and sea salt"], "qty": 1}], slots[0])
    o2 = k.walk_in(rel["id"], "Phone sample", [{"release_item_id": items["Seeded whole-grain"], "qty": 1}], slots[1], source="phone")
    for o, pid in ((o1, pids[0]), (o2, pids[2])):
        with store.lock:
            store.db.execute("update orders set profile_id = ?, walk_in_name = null, source = 'site' where id = ?", (pid, o["id"]))
    k.record_payment(o1["id"], method="card", provider_ref="sample")
    k.set_status(o1["id"], "picked_up")
    with store.lock:
        store.db.execute("delete from outbox")       # samples stay on this computer
    store.set_meta("demo", "1")
    return {"seeded": True, "release": rel["id"]}
