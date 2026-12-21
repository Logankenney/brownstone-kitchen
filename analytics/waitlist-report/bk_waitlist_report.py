#!/usr/bin/env python3
"""Brownstone Kitchen: the daily waitlist and pre-order report, as Markdown, Word and PDF.

Logan 2026-12-21: "create code for me to have a repeatable report each day that tracks all elements of the waitlist /
pre-order, show me the report preview (make it a full md, pdf and doc file)".

    # live: reads bk_waitlist_report_json() from the store (analytics/supabase/migrations/20261221090000_*.sql)
    BK_SUPABASE_URL=https://<ref>.supabase.co BK_SUPABASE_KEY=<secret or service_role key> \
        python bk_waitlist_report.py --out reports/

    python bk_waitlist_report.py --sample --out reports/            # the labelled sample, no database
    python bk_waitlist_report.py --json saved.json --out reports/   # re-render a saved day
    python bk_waitlist_report.py --day 2027-01-03 ...               # any New York day (default: yesterday)
    python bk_waitlist_report.py --review ...                       # add the Dec 21 protocol review as an appendix

Writes waitlist-report-<day>.md, .docx, .pdf, the charts (.png) and the raw .json beside them. Totals only: the store
function never returns a name, email, phone, ZIP or order code, so the files are safe to file to Jarvis (P143 §4, §6).
The key is read from the environment and never written anywhere. Needs: python-docx, reportlab, pillow
(pip install -r requirements.txt). Exit 0 when every requested file was written.
"""
from __future__ import annotations

import argparse
import json
import os
import random
import statistics
import sys
import urllib.error
import urllib.request
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parent.parent
SCHEMA = "bk-waitlist-report/1"
SEG_NAMES = {"uws": "Upper West Side", "ues": "Upper East Side", "wh": "West Harlem", "harlem": "Harlem",
             "other_ny": "Elsewhere in New York", "out_of_state": "Outside New York", "unknown": "No ZIP given"}
GREEN, CREAM, INK, MUTED, WARN, GOOD = "#2F4A3A", "#F6F1E7", "#1F1A17", "#6B625A", "#A4462B", "#2F6B45"


# ── Inputs ─────────────────────────────────────────────────────────────────────────────────────────────────
def load_plan(path: Path | None = None) -> dict:
    plan = json.loads((path or HERE / "plan.json").read_text())
    jp = REPO / "web" / "src" / "content" / "jarvis-products.json"
    if jp.exists():   # the site's own table wins for planned units when the script runs inside the repository
        for slug, p in json.loads(jp.read_text()).get("products", {}).items():
            if p.get("plannedUnits"):
                plan["planned_units"][slug] = p["plannedUnits"]
    return plan


def fetch_live(url: str, key: str, day: str | None) -> dict:
    """POST /rest/v1/rpc/bk_waitlist_report_json with the server key from the environment."""
    headers = {"apikey": key, "Content-Type": "application/json", "Accept": "application/json"}
    if key.startswith("eyJ"):            # a legacy JWT service_role key also goes in Authorization
        headers["Authorization"] = "Bearer " + key
    body = json.dumps({"p_day": day} if day else {}).encode()
    req = urllib.request.Request(url.rstrip("/") + "/rest/v1/rpc/bk_waitlist_report_json", body, headers, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            doc = json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        hint = {404: "the report function isn't in the store yet: run the migration first",
                401: "the key was refused", 403: "the key can't run the report"}.get(e.code, "")
        raise SystemExit(f"store answered {e.code}{': ' + hint if hint else ''}")
    if not isinstance(doc, dict) or doc.get("schema") != SCHEMA:
        raise SystemExit("the store's answer isn't a waitlist report")
    return doc


# ── Sample data: a simulated first two weeks, aggregated the same way the SQL does ─────────────────────────
def sample_doc(day: str = "2027-01-03", seed: int = 21) -> dict:
    rng = random.Random(seed)
    y = date.fromisoformat(day)
    now = datetime.combine(y + timedelta(days=1), datetime.min.time(), timezone.utc) + timedelta(hours=12, minutes=30)
    opened = date(2026, 12, 21)
    products = [  # the live store's active products (read 2026-12-21), price in cents; home line orderable in Phase 1
        ("country-sourdough", "Country sourdough", "sourdough", "home", 1800, 9),
        ("olive-oil-crackers", "Sea salt sourdough crackers", "crackers", "home", 1100, 6),
        ("sea-salt-focaccia", "Olive oil focaccia", "artisan", "home", 2400, 2.2),
        ("baguette", "Baguette", "artisan", "home", 900, 2.5),
        ("pasta-night-kit", "Pasta night kit", "pantry", "home", 2000, 2.5),
        ("dill-brining-blend", "Dill brining spice blend", "pantry", "home", 1200, 1),
        ("rosemary-focaccia", "Fresh rosemary focaccia", "artisan", "commercial", 2000, 0),
        ("rosemary-thyme-crackers", "Rosemary and thyme crackers", "crackers", "commercial", 1000, 0),
        ("egg-tagliatelle", "Fresh egg tagliatelle", "pasta", "commercial", 1600, 0),
        ("sage-ravioli", "Sage and brown butter ravioli", "pasta", "commercial", 1600, 0),
        ("garlic-dill-pickles", "Garlic dill pickles", "pickles", "commercial", 1200, 0)]
    segs = ["uws"] * 33 + ["ues"] * 20 + ["wh"] * 17 + ["harlem"] * 14 + ["other_ny"] * 12 + ["out_of_state"] + ["unknown"] * 3
    srcs = ["instagram"] * 38 + ["none"] * 22 + ["flyer"] * 14 + ["tiktok"] * 8 + ["referral"] * 7 + ["cafe"] * 6 + ["market"] * 5
    ramp = [5, 7, 6, 9, 4, 3, 8, 11, 10, 9, 12, 7, 13, 15]
    people, lc, ev, views = [], [], [], {}
    for i, n in enumerate(ramp):
        d = opened + timedelta(days=i)
        if d > y:
            break
        views[d] = (n * 9 + rng.randint(0, 25), n * 2 + rng.randint(2, 9))
        for _ in range(n):
            at = datetime.combine(d, datetime.min.time(), timezone.utc) + timedelta(hours=rng.randint(13, 21), minutes=rng.randint(0, 59))
            p = {"created": at, "day": d, "seg": rng.choice(segs), "src": rng.choice(srcs),
                 "asked": rng.random() < 0.95, "confirmed": rng.random() < (0.72 if (y - d).days < 2 else 0.93),
                 "on": False, "waitlist_at": None, "pre": {}}
            if p["confirmed"] and p["asked"]:
                p["on"], p["waitlist_at"] = True, at + timedelta(minutes=rng.randint(2, 90))
                lc.append((p["waitlist_at"].date(), 1, "site"))
                if rng.random() < 0.47:                   # sets a pre-order, usually the day they join
                    pd = min(y, p["day"] + timedelta(days=rng.choice([0, 0, 0, 1, 2, 4])))
                    for _ in range(rng.choice([1, 1, 2, 2, 3])):
                        slug = rng.choices([x[0] for x in products], [x[5] for x in products])[0]
                        q = rng.choice([1, 1, 1, 2, 2, 3])
                        old = p["pre"].get(slug, 0)
                        p["pre"][slug] = min(20, old + q)
                        ev.append((pd, "add" if not old else "raise", old, p["pre"][slug], id(p)))
                    if rng.random() < 0.18 and pd < y:      # changes their mind later
                        slug = rng.choice(list(p["pre"]))
                        cd = pd + timedelta(days=rng.randint(1, max(1, (y - pd).days)))
                        old = p["pre"][slug]
                        new = rng.choice([0, max(0, old - 1), old + 1])
                        if new != old:
                            ev.append((min(cd, y), "remove" if new == 0 else ("raise" if new > old else "cut"), old, new, id(p)))
                            if new: p["pre"][slug] = new
                            else: del p["pre"][slug]
                if rng.random() < 0.035 and p["day"] < y:  # leaves the list (pre-orders stay: finding 3)
                    ld = p["day"] + timedelta(days=rng.randint(1, max(1, (y - p["day"]).days)))
                    p["on"], p["waitlist_at"] = False, None
                    lc.append((min(ld, y), -1, rng.choice(["site", "email_unsubscribe"])))
            people.append(p)
    lst = [p for p in people if p["on"]]
    pre_people = [p for p in people if p["pre"]]
    first_day = {}
    for d, k, o, nq, pid in sorted(ev, key=lambda e: e[0]):
        if k == "add":
            first_day.setdefault(pid, d)

    def rng_days(a, b): return [x for x in ev if a <= x[0] <= b]
    def changes(a, b):
        xs = rng_days(a, b)
        return {"adds": sum(x[1] == "add" for x in xs), "raises": sum(x[1] == "raise" for x in xs),
                "cuts": sum(x[1] == "cut" for x in xs), "removals": sum(x[1] == "remove" for x in xs),
                "units_in": sum(max(x[3] - x[2], 0) for x in xs), "units_out": sum(max(x[2] - x[3], 0) for x in xs),
                "units_net": sum(x[3] - x[2] for x in xs), "people_new": sum(a <= v <= b for v in first_day.values())}
    def totals(a, b):
        vs = [views.get(a + timedelta(days=i), (0, 0)) for i in range((b - a).days + 1)]
        joins = sum(1 for d, c, _ in lc if a <= d <= b and c == 1)
        return {"from": a.isoformat(), "to": b.isoformat(), "visitors": sum(v[0] for v in vs), "untracked_views": sum(v[0] for v in vs) // 30,
                "pageviews": int(sum(v[0] for v in vs) * 2.6), "join_page_visitors": sum(v[1] for v in vs), "bag_adds": 0,
                "list_joins": joins, "list_leaves": sum(1 for d, c, _ in lc if a <= d <= b and c == -1),
                "accounts_new": sum(1 for p in people if a <= p["day"] <= b), "orders": 0, "orders_site": 0, "cancellations": 0,
                "units": 0, "booked_cents": 0, "collected_cents": 0, "no_shows": 0}
    w7, w28 = y - timedelta(days=6), y - timedelta(days=27)
    size = len(lst)
    def size_end(d): return size - sum(c for dd, c, _ in lc if dd > d)
    waits = sorted(((now - p["waitlist_at"]).total_seconds() / 86400) for p in lst)
    per_units = [sum(p["pre"].values()) for p in pre_people]
    by_product = []
    for slug, name, cat, line, price, _ in products:
        hold = [p for p in pre_people if slug in p["pre"]]
        units = sum(p["pre"][slug] for p in hold)
        by_product.append({"slug": slug, "name": name, "category": cat, "line": line, "active": True,
                           "orderable_now": line == "home", "price_cents": price, "cost_cents": None,
                           "people": len(hold), "units": units, "units_on_list": sum(p["pre"][slug] for p in hold if p["on"]),
                           "largest_single": max([p["pre"][slug] for p in hold] or [0]), "value_cents": units * price,
                           "units_net_day": 0, "units_net_7": 0})
    by_product.sort(key=lambda b: -b["units"])
    def segcount(rows):
        out = {}
        for p in rows: out[p["seg"]] = out.get(p["seg"], 0) + 1
        return out
    def srccount(rows):
        out = {}
        for p in rows: out[p["src"]] = out.get(p["src"], 0) + 1
        return out
    seg_units = {}
    for p in pre_people:
        seg_units[p["seg"]] = seg_units.get(p["seg"], 0) + sum(p["pre"].values())
    recent = [p for p in people if w7 <= p["day"] <= y]
    doc = {
        "schema": SCHEMA, "business": "Brownstone Kitchen", "generated_at": now.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "timezone": "America/New_York", "day": y.isoformat(), "sample": True,
        "status": {"site_mode": "waitlist", "kitchen_phase": "apartment", "preorder_log_since": "2026-12-21",
                   "next_release": None, "releases_ever": 0},
        "traffic": {"day": totals(y, y), "last_7": totals(w7, y), "prev_7": totals(w7 - timedelta(days=7), w7 - timedelta(days=1))},
        "list": {"size_now": size, "size_end_of_day": size_end(y), "with_email": size,
                 "joins": {"day": sum(1 for d, c, _ in lc if d == y and c == 1), "last_7": sum(1 for d, c, _ in lc if w7 <= d <= y and c == 1),
                           "last_28": sum(1 for d, c, _ in lc if w28 <= d <= y and c == 1), "all": sum(1 for _, c, _ in lc if c == 1)},
                 "leaves": {"day": sum(1 for d, c, _ in lc if d == y and c == -1), "last_7": sum(1 for d, c, _ in lc if w7 <= d <= y and c == -1),
                            "last_28": sum(1 for d, c, _ in lc if w28 <= d <= y and c == -1), "all": sum(1 for _, c, _ in lc if c == -1)},
                 "leaves_by_via_28": {v: sum(1 for d, c, vv in lc if c == -1 and vv == v) for v in {vv for _, c, vv in lc if c == -1}},
                 "wait_days": {"median": round(statistics.median(waits), 1) if waits else None,
                               "oldest_joined": min(p["waitlist_at"] for p in lst).date().isoformat() if lst else None,
                               "under_8": sum(w < 7 for w in waits), "d8_to_28": sum(7 <= w < 28 for w in waits),
                               "d29_to_90": sum(28 <= w < 90 for w in waits), "over_90": sum(w >= 90 for w in waits), "no_stamp": 0}},
        "funnel": {"accounts": len(people), "accounts_new_day": sum(p["day"] == y for p in people),
                   "accounts_new_7": len(recent),
                   "unconfirmed": sum(not p["confirmed"] for p in people),
                   "unconfirmed_over_48h": sum(not p["confirmed"] and (now - p["created"]).total_seconds() > 172800 for p in people),
                   "unconfirmed_asked_to_join": sum(not p["confirmed"] and p["asked"] for p in people),
                   "confirmed_not_on_list": sum(p["confirmed"] and not p["on"] for p in people),
                   "on_list": size, "on_list_with_preorder": sum(1 for p in pre_people if p["on"]),
                   "preorder_off_list": sum(1 for p in pre_people if not p["on"]), "ordered_ever": 0},
        "attribution": {"list_by_segment": segcount(lst), "signups_by_segment_7": segcount(recent),
                        "list_by_source": srccount(lst), "signups_by_source_7": srccount(recent),
                        "preorder_units_by_segment": seg_units},
        "preorders": {"people": len(pre_people), "lines": sum(len(p["pre"]) for p in pre_people),
                      "units": sum(per_units), "value_cents": sum(b["value_cents"] for b in by_product),
                      "units_cost_known": 0, "materials_cents_known": 0,
                      "units_on_list": sum(sum(p["pre"].values()) for p in pre_people if p["on"]),
                      "units_off_list": sum(sum(p["pre"].values()) for p in pre_people if not p["on"]),
                      "units_not_orderable": 0, "lines_unchanged_30d": 0,
                      "units_per_person": {"one": sum(u == 1 for u in per_units), "two_three": sum(2 <= u <= 3 for u in per_units),
                                           "four_six": sum(4 <= u <= 6 for u in per_units), "seven_ten": sum(7 <= u <= 10 for u in per_units),
                                           "over_ten": sum(u > 10 for u in per_units), "max": max(per_units or [0])},
                      "by_product": by_product,
                      "changes": {"day": changes(y, y), "last_7": changes(w7, y), "last_28": changes(w28, y),
                                  "removed_by_account_deletion_28": 0}},
        "conversion": {"preorderers_who_ordered": 0, "preordered_units_ordered": 0},
        "email": {"audience": size, "last_28": {"sent": 15, "delivered": 15, "opened": 12, "clicked": 7, "bounced": 0, "complained": 0, "unsubscribed": 0}},
        "series": [{"day": (w28 + timedelta(days=i)).isoformat(),
                    "list_joins": sum(1 for d, c, _ in lc if d == w28 + timedelta(days=i) and c == 1),
                    "list_leaves": sum(1 for d, c, _ in lc if d == w28 + timedelta(days=i) and c == -1),
                    "list_size": size_end(w28 + timedelta(days=i)),
                    "preorder_units_net": sum(x[3] - x[2] for x in ev if x[0] == w28 + timedelta(days=i)),
                    "preorderers_new": sum(v == w28 + timedelta(days=i) for v in first_day.values())} for i in range(28)]}
    # per-product nets: share the day's and week's simulated net out by each product's share of units
    tot = max(1, doc["preorders"]["units"])
    for b in by_product:
        b["units_net_day"] = round(doc["preorders"]["changes"]["day"]["units_net"] * b["units"] / tot)
        b["units_net_7"] = round(doc["preorders"]["changes"]["last_7"]["units_net"] * b["units"] / tot)
    return doc


# ── Analysis: plan comparisons, flags and the first-bake view ──────────────────────────────────────────────
def money(c: float | int | None, cents: bool = False) -> str:
    if c is None:
        return "not counted yet"
    return f"${c / 100:,.2f}" if cents else f"${c / 100:,.0f}"


def pl(n: int, one: str, many: str | None = None) -> str:
    return f"{n:,} {one if n == 1 else (many or one + 's')}"


def pct(x: float | None, digits: int = 0) -> str:
    return "n/a" if x is None else f"{x * 100:.{digits}f}%"


def analyse(doc: dict, plan: dict) -> dict:
    y = date.fromisoformat(doc["day"])
    lst, pre, fun = doc["list"], doc["preorders"], doc["funnel"]
    # Logan 2026-12-21: "Leave it blank". The date comes from the store's next scheduled or open release; plan.json's
    # first_bake stays null unless Logan sets one. With neither, there is no countdown.
    nr = (doc["status"].get("next_release") or {})
    when = (nr.get("opens_at") or "")[:10] or plan.get("first_bake")
    first = date.fromisoformat(when) if when else None
    a: dict = {"days_to_first_bake": (first - y).days if first else None, "first_bake": first,
               "release_title": nr.get("title") or "the first release"}
    # targets
    size, pace7 = lst["size_end_of_day"], lst["joins"]["last_7"] / 7 - lst["leaves"]["last_7"] / 7
    tg = []
    for t in plan["list_targets"]:
        by = date.fromisoformat(t["by"]); days = max(1, (by - y).days)
        need = max(0, t["size"] - size) / days
        proj = size + pace7 * days
        tg.append({**t, "days_left": (by - y).days, "need_per_day": need, "pace_7": pace7, "projected": proj,
                   "on_track": pace7 >= need})
    a["targets"] = tg
    # products
    rows = []
    for b in pre["by_product"]:
        planned = plan["planned_units"].get(b["slug"])
        cost = b.get("cost_cents") if b.get("cost_cents") is not None else plan["unit_costs_cents"].get(b["slug"])
        src = "store" if b.get("cost_cents") is not None else ("plan" if cost is not None else None)
        rows.append({**b, "planned": planned, "unit_cost": cost, "cost_source": src,
                     "cover": (b["units_on_list"] / planned) if planned else None,
                     "materials": (b["units"] * cost) if cost is not None else None})
    a["products"] = rows
    orderable = [r for r in rows if r["orderable_now"]]
    a["release_capacity_units"] = sum(r["planned"] or 0 for r in orderable)
    a["release_revenue_cents"] = sum((r["planned"] or 0) * r["price_cents"] for r in orderable)
    a["materials_cents"] = sum(r["materials"] or 0 for r in rows)
    a["materials_unknown_units"] = sum(r["units"] for r in rows if r["materials"] is None)
    a["value_on_list_cents"] = sum(r["units_on_list"] * r["price_cents"] for r in rows)
    scen = []
    for rate in plan["confirm_rates"]:
        units = cents = filled = 0
        for r in orderable:
            exp = r["units_on_list"] * rate
            cap = r["planned"] or 0
            units += exp; cents += min(exp, cap) * r["price_cents"]; filled += min(exp, cap)
        scen.append({"rate": rate, "units": units, "sold_cents": cents,
                     "fill": filled / a["release_capacity_units"] if a["release_capacity_units"] else None,
                     "short": [(r["name"], r["units_on_list"] * rate - (r["planned"] or 0)) for r in orderable
                               if r["planned"] and r["units_on_list"] * rate > r["planned"]]})
    a["scenarios"] = scen
    # flags
    fl = []
    def add(level, code, text): fl.append({"level": level, "code": code, "text": text})
    if doc.get("sample"):
        add("info", "sample", "Sample data: every number in this report is made up to show the layout. The live store had 0 sign-ups and 0 pre-orders when this preview was made on 21 Dec 2026.")
    if not doc["status"].get("next_release"):
        add("info", "no_release", "No release is set up in the store yet, so there is no date to count down to. Pre-orders aren't tied to a release, and nothing turns them into orders when one opens.")
    for r in orderable:
        if r["planned"] and r["units_on_list"] > r["planned"]:
            add("warn", "over_plan", f"{r['name']}: {r['units_on_list']} pre-ordered against {r['planned']} planned for a release ({pct(r['cover'])}). Either bake more or decide who gets them first.")
        if r["planned"] and r["largest_single"] > max(3, r["planned"] * 0.3):
            add("warn", "big_single", f"{r['name']}: one person holds {r['largest_single']} of the {r['planned']} planned (over 30%). The store allows up to 20 of an item.")
    if pre["units_off_list"]:
        add("warn", "off_list", f"{pl(fun['preorder_off_list'], 'person', 'people')} who left the list still hold {pl(pre['units_off_list'], 'pre-ordered unit')}. They don't show on the Waiting list page and won't get the opening email.")
    if pre["units_not_orderable"]:
        add("warn", "not_orderable", f"{pl(pre['units_not_orderable'], 'pre-ordered unit')} are for items that can't be sold now (inactive, or commercial line in Phase 1).")
    if fun["unconfirmed_over_48h"]:
        add("warn", "unconfirmed", f"{pl(fun['unconfirmed_over_48h'], 'sign-up')} haven't confirmed their email after 48 hours, so they aren't on the list ({fun['unconfirmed_asked_to_join']} of all unconfirmed asked to join).")
    for t in tg:
        add("good" if t["on_track"] else "warn", "pace",
            f"{t['label']}: {t['size']} by {date.fromisoformat(t['by']):%d %b %Y}. Last 7 days net {t['pace_7']:.1f} a day; {t['need_per_day']:.1f} a day needed ({t['days_left']} days left).")
    joined_7 = lst["joins"]["last_7"]
    if joined_7 / 7 < plan["signups_per_day"]:
        add("warn", "signups_per_day", f"List joins averaged {joined_7 / 7:.1f} a day over 7 days against the plan's {plan['signups_per_day']}.")
    seg = doc["attribution"]["list_by_segment"]; tot = sum(seg.values()) or 0
    if tot:
        share = {"uws": seg.get("uws", 0) / tot, "ues": seg.get("ues", 0) / tot,
                 "wh_harlem": (seg.get("wh", 0) + seg.get("harlem", 0)) / tot}
        a["segment_share"] = share
        for k, target in plan["segment_targets"].items():
            if abs(share[k] - target) > 0.10:
                add("warn", "segment_mix", f"{ {'uws': 'Upper West Side', 'ues': 'Upper East Side', 'wh_harlem': 'West Harlem and Harlem'}[k] } is {pct(share[k])} of the list against the plan's {pct(target)}.")
        if seg.get("out_of_state"):
            add("warn", "out_of_state", f"{pl(seg['out_of_state'], 'list member')} gave a ZIP outside New York. Home-kitchen sales must stay in New York (compliance check C5).")
    if any(r["units"] and r["cost_source"] == "plan" for r in rows):
        add("info", "costs_from_plan", "The store has no unit costs yet (bk_products.cost_cents is empty), so materials use the master business plan's unit costs.")
    if pre["units"] and not doc["status"].get("preorder_log_since"):
        add("info", "no_log", "The pre-order log has no entries yet, so daily changes can't be counted before today.")
    if pre["lines_unchanged_30d"]:
        add("info", "stale", f"{pl(pre['lines_unchanged_30d'], 'pre-order line')} haven't changed in 30 days.")
    order = {"warn": 0, "info": 1, "good": 2}
    a["flags"] = sorted(fl, key=lambda f: (f["code"] != "sample", order[f["level"]]))
    return a


# ── The report, as one model the three renderers share ─────────────────────────────────────────────────────
def build(doc: dict, a: dict, plan: dict, charts: dict, review: bool) -> dict:
    y = date.fromisoformat(doc["day"])
    lst, pre, fun, tr = doc["list"], doc["preorders"], doc["funnel"], doc["traffic"]
    ch = pre["changes"]
    S = []
    def sec(title, *blocks): S.append({"title": title, "blocks": list(blocks)})
    P = lambda t: ("p", t)
    T = lambda h, r: ("table", h, r)
    B = lambda xs: ("bullets", xs)

    tg0 = a["targets"][0]
    sec("Today in one look",
        ("kpis", [("List size", f"{lst['size_end_of_day']:,}", f"+{lst['joins']['day']} / -{lst['leaves']['day']} yesterday"),
                  ("Joined, 7 days", f"{lst['joins']['last_7']:,}", f"{lst['joins']['last_7'] / 7:.1f} a day; plan {plan['signups_per_day']}"),
                  ("Pre-orderers", f"{pre['people']:,}", f"{pct(fun['on_list_with_preorder'] / fun['on_list'] if fun['on_list'] else None)} of the list"),
                  ("Units pre-ordered", f"{pre['units']:,}", f"{ch['day']['units_net']:+d} yesterday"),
                  ("Pre-order value", money(pre["value_cents"]), "at today's prices, unpaid"),
                  ("Days to first release", f"{a['days_to_first_bake']}" if a["first_bake"] else "not set", f"{a['first_bake']:%a %d %b}" if a["first_bake"] else "no release in the store yet"),
                  ("400-member pace", f"{tg0['pace_7']:.1f}/day", f"needs {tg0['need_per_day']:.1f}/day"),
                  ("First-bake fill at 70%", pct(a["scenarios"][1]["fill"]) if len(a["scenarios"]) > 1 else "n/a", f"of {a['release_capacity_units']} planned units")]),
        P(headline(doc, a)))

    sec("Flags", ("flags", [(f["level"], f["text"]) for f in a["flags"]]))

    lj, ll = lst["joins"], lst["leaves"]
    w = lst["wait_days"]
    via = lst.get("leaves_by_via_28") or {}
    sec("The waitlist",
        T(["", "Yesterday", "7 days", "28 days", "All time"],
          [["Joined", lj["day"], lj["last_7"], lj["last_28"], lj["all"]],
           ["Left", ll["day"], ll["last_7"], ll["last_28"], ll["all"]],
           ["Net", lj["day"] - ll["day"], lj["last_7"] - ll["last_7"], lj["last_28"] - ll["last_28"], lj["all"] - ll["all"]]]),
        P(f"{lst['size_end_of_day']:,} members at the end of {y:%a %d %b} ({lst['size_now']:,} now). "
          f"{lst['with_email']:,} have an email address on file, so the opening email reaches {lst['with_email']:,}. "
          + (f"Of the {ll['last_28']} who left in 28 days, " + ", ".join(f"{n} {VIA.get(k, k)}" for k, n in via.items()) + "." if ll["last_28"] else "Nobody left in the last 28 days.")),
        T(["How long members have waited", "Members"],
          [["Under a week", w["under_8"]], ["1 to 4 weeks", w["d8_to_28"]], ["4 to 13 weeks", w["d29_to_90"]], ["Over 13 weeks", w["over_90"]],
           ["Median wait", f"{w['median']} days" if w["median"] is not None else "n/a"],
           ["First member joined", w["oldest_joined"] or "n/a"]]),
        ("image", charts.get("list"), "List size (line) and joins per day (bars), last 28 days"))

    def r(n, d): return pct(n / d if d else None)
    t7 = tr["last_7"]
    sec("From visit to pre-order",
        T(["Step", "Count", "Rate", "What it means"],
          [["Visitors, 7 days", f"{t7['visitors']:,}", "", f"Prev 7 days {tr['prev_7']['visitors']:,}"],
           ["Join page visitors, 7 days", f"{t7['join_page_visitors']:,}", r(t7["join_page_visitors"], t7["visitors"]), "Opened the join form"],
           ["Accounts made, 7 days", f"{fun['accounts_new_7']:,}", r(fun["accounts_new_7"], t7["join_page_visitors"]), "Filled in the form"],
           ["List joins, 7 days", f"{lj['last_7']:,}", r(lj["last_7"], fun["accounts_new_7"]), "Confirmed their email"],
           ["Accounts, all time", f"{fun['accounts']:,}", "", "Every customer account"],
           ["Waiting to confirm email", f"{fun['unconfirmed']:,}", r(fun["unconfirmed"], fun["accounts"]), f"{fun['unconfirmed_over_48h']} over 48 hours"],
           ["Confirmed, not on the list", f"{fun['confirmed_not_on_list']:,}", r(fun["confirmed_not_on_list"], fun["accounts"]), "Left, or never asked to join"],
           ["On the list", f"{fun['on_list']:,}", r(fun["on_list"], fun["accounts"]), "Gets the opening email"],
           ["On the list with a pre-order", f"{fun['on_list_with_preorder']:,}", r(fun["on_list_with_preorder"], fun["on_list"]), "Has set aside items"],
           ["Pre-orderers who have ordered", f"{doc['conversion']['preorderers_who_ordered']:,}", r(doc["conversion"]["preorderers_who_ordered"], pre["people"]), "Counts once a release opens"]]))

    at = doc["attribution"]
    seg_rows = []
    lseg, s7, su = at["list_by_segment"], at["signups_by_segment_7"], at["preorder_units_by_segment"]
    ltot = sum(lseg.values()) or 1
    for k in SEG_NAMES:
        if lseg.get(k) or s7.get(k) or su.get(k):
            seg_rows.append([SEG_NAMES[k], lseg.get(k, 0), pct(lseg.get(k, 0) / ltot), s7.get(k, 0), su.get(k, 0)])
    sh = a.get("segment_share", {})
    src_rows = sorted(((k, at["list_by_source"].get(k, 0), at["signups_by_source_7"].get(k, 0))
                       for k in set(at["list_by_source"]) | set(at["signups_by_source_7"])), key=lambda x: -x[1])
    sec("Where members come from",
        T(["Neighbourhood", "On the list", "Share", "Sign-ups, 7 days", "Units pre-ordered"], seg_rows),
        P("Plan mix: Upper West Side 35%, Upper East Side 25%, West Harlem and Harlem 40%. Now: "
          + ", ".join(f"{n} {pct(sh.get(k))}" for n, k in (("Upper West Side", "uws"), ("Upper East Side", "ues"), ("West Harlem and Harlem", "wh_harlem"))) + "."),
        T(["Source (utm_source)", "On the list", "Sign-ups, 7 days"], [[("No tag" if k == "none" else k), n, m] for k, n, m in src_rows]))

    upp = pre["units_per_person"]
    prows = []
    for p in a["products"]:
        if not (p["units"] or p["orderable_now"]):
            continue
        prows.append([p["name"], "yes" if p["orderable_now"] else "not in Phase 1", p["people"], p["units"], p["units_on_list"],
                      p["planned"] if p["planned"] is not None else "n/a", pct(p["cover"]), f"{p['units_net_day']:+d} / {p['units_net_7']:+d}",
                      money(p["value_cents"]), p["largest_single"]])
    sec("Pre-orders",
        P(f"{pre['people']:,} people hold {pre['lines']:,} lines, {pre['units']:,} units worth {money(pre['value_cents'])} at today's prices. "
          f"{pre['units_on_list']:,} units sit with people on the list; {pre['units_off_list']:,} with people who left it; "
          f"{pre['units_not_orderable']:,} are for items that can't be sold now. Nothing is paid or taken off the rack."),
        T(["Product", "Can order now", "People", "Units", "On list", "Planned / release", "Cover", "Net day / 7d", "Value", "Largest"], prows),
        ("image", charts.get("products"), "Units pre-ordered by people on the list against units planned for one release"),
        T(["Change", "Yesterday", "7 days", "28 days"],
          [[lbl, ch["day"][k], ch["last_7"][k], ch["last_28"][k]] for lbl, k in
           (("New pre-orderers", "people_new"), ("Items added", "adds"), ("Quantities raised", "raises"), ("Quantities cut", "cuts"),
            ("Items taken off", "removals"), ("Units in", "units_in"), ("Units out", "units_out"), ("Net units", "units_net"))]),
        T(["Units per person", "People"],
          [["1", upp["one"]], ["2 to 3", upp["two_three"]], ["4 to 6", upp["four_six"]], ["7 to 10", upp["seven_ten"]], ["Over 10", upp["over_ten"]],
           ["Largest single pre-order", f"{upp['max']} units"]]))

    sc_rows = []
    for s in a["scenarios"]:
        short = "; ".join(f"{n} short {v:.0f}" for n, v in s["short"]) or "none"
        sc_rows.append([pct(s["rate"]), f"{s['units']:.0f}", pct(s["fill"]), money(s["sold_cents"]), short])
    sec("First release readiness",
        P((f"{a['release_title']} opens {a['first_bake']:%A %d %B %Y}, {a['days_to_first_bake']} days after this report's day. " if a["first_bake"]
           else "No release is set up in the store yet, so this section has no date; it counts down once one is. ")
          + f"In Phase 1 the store can sell {sum(1 for p in a['products'] if p['orderable_now'])} home-line items; one release is planned at "
          f"{a['release_capacity_units']} units, {money(a['release_revenue_cents'])} at full sell-out. Pre-orders are a promise, not a payment, so the table shows what "
          "they turn into if half, 70% or 90% of the units are confirmed when ordering opens. Short means pre-orders alone would empty that item."),
        T(["Confirmed", "Units", "Release filled", "Sales from pre-orders", "Items oversold"], sc_rows),
        B(readiness_notes(doc, a)))

    mat = a["materials_cents"]
    sec("Money view",
        T(["Measure", "Amount", "Note"],
          [["Pre-order value, all holders", money(pre["value_cents"]), "Unpaid; today's store prices"],
           ["Pre-order value, list members", money(a["value_on_list_cents"]), "Only these get the opening email"],
           ["Materials for those units", money(mat), ("store unit costs" if pre["units_cost_known"] == pre["units"] and pre["units"] else "plan unit costs (store has none yet)")
            + (f"; {a['materials_unknown_units']} units with no cost" if a["materials_unknown_units"] else "")],
           ["Margin on materials", pct(1 - mat / pre["value_cents"] if pre["value_cents"] else None), "Before labour, kitchen, fees and waste"],
           ["One release at full sell-out", money(a["release_revenue_cents"]), f"{a['release_capacity_units']} planned home-line units"],
           ["Expected from pre-orders at 70%", money(a["scenarios"][1]["sold_cents"]) if len(a["scenarios"]) > 1 else "n/a", "Capped at planned units"],
           ["Card fees if prepaid (2.9% + 30c)", money(round(a["value_on_list_cents"] * 0.029 + 30 * fun["on_list_with_preorder"])), "If every on-list pre-order were one card payment"]]))

    sec("Targets",
        T(["Target", "By", "Days left", "Needed a day", "Net a day, 7 days", "Projected", "On track"],
          [[f"{t['size']} members ({t['label']})", date.fromisoformat(t["by"]).strftime("%d %b %Y"), t["days_left"], f"{t['need_per_day']:.1f}",
            f"{t['pace_7']:.1f}", f"{t['projected']:.0f}", "yes" if t["on_track"] else "no"] for t in a["targets"]]
          + [["Joins a day (plan)", "every day", "", f"{plan['signups_per_day']}", f"{lj['last_7'] / 7:.1f}", "", "yes" if lj["last_7"] / 7 >= plan["signups_per_day"] else "no"]]))

    em = doc["email"]["last_28"]
    sec("Email",
        P(f"The opening email would go to {doc['email']['audience']:,} members. In the last 28 days: {em['sent']} sent, {em['delivered']} delivered, "
          f"{em['opened']} opened, {em['clicked']} clicked, {em['bounced']} bounced, {em['complained']} complaints, {em['unsubscribed']} unsubscribed."))

    days = doc["series"][-14:]
    sec("Last 14 days",
        T(["Day", "Joined", "Left", "List size", "Pre-order units net", "New pre-orderers"],
          [[date.fromisoformat(d["day"]).strftime("%a %d %b"), d["list_joins"], d["list_leaves"], d["list_size"], f"{d['preorder_units_net']:+d}", d["preorderers_new"]] for d in days]))

    rc = plan["report_running_cost"]
    sec("Running this report",
        B([f"One read of the store a day (about {rc['database_query_ms']} ms), inside the existing Supabase project: no extra database cost.",
           f"Files: about {rc['files_kb_per_day']} KB a day (Markdown, Word, PDF, charts, JSON), about {rc['files_kb_per_day'] * 365 / 1024:.0f} MB a year.",
           "Run by hand or by Windows Task Scheduler on the kitchen computer: no running cost. Run as a scheduled Claude task: Claude usage only.",
           "Offset: the Waiting list page shows names but no totals, history or plan comparison; this replaces counting it by hand each morning.",
           "Totals only: no names, emails, phone numbers, ZIP codes or order codes, so the files can be filed to Jarvis (P143)."]))

    sec("What each number means",
        B(DEFINITIONS))

    if review:
        S.append({"title": "Appendix: waitlist and pre-order protocol review (21 Dec 2026)", "blocks": review_blocks()})
    return {"title": "Brownstone Kitchen: waitlist and pre-order report", "day": y, "sample": doc.get("sample", False),
            "generated_at": doc["generated_at"], "site_mode": doc["status"]["site_mode"], "phase": doc["status"]["kitchen_phase"],
            "sections": S}


VIA = {"site": "on the site", "email_unsubscribe": "through an email's unsubscribe link", "staff": "removed by the kitchen"}

DEFINITIONS = [
    "List size: customers with the email box on (bk_profiles.email_opt_in). End of day is worked back from the join and leave log.",
    "Joined and left: every time the box turns on or off (bk_list_changes). Rejoining counts again and goes to the back of the line.",
    "Waiting to confirm email: accounts whose sign-up email isn't confirmed yet. They are not on the list until they confirm and sign in.",
    "Pre-order: an item and quantity a member set aside for the first bake (bk_preorders). Unpaid; nothing is held on the rack.",
    "Pre-order changes: from the new pre-order log (bk_preorder_events): added, raised, cut, taken off. Counting starts the day the log is installed.",
    "On list / off list: whether the person holding a pre-order is still on the waitlist. Off-list holds don't get the opening email.",
    "Planned / release and cover: units the plan bakes for one weekly release, and pre-ordered units (list members only) as a share of it.",
    "Confirmed rate scenarios: what share of pre-ordered units become paid orders when ordering opens. 50%, 70% and 90% are assumptions, not data.",
    "Neighbourhood: from the ZIP given at sign-up, reduced to a neighbourhood at once; the ZIP itself is never kept.",
    "Source: the utm_source on the link the person arrived by; 'No tag' means none.",
    "Money: cents in the data, dollars here. Value uses the price each pre-order was set at (today's price before the price lock is installed); materials use store unit costs, or the plan's while the store has none.",
]


def headline(doc: dict, a: dict) -> str:
    lst, pre = doc["list"], doc["preorders"]
    over = [p["name"] for p in a["products"] if p["orderable_now"] and p["planned"] and p["units_on_list"] > p["planned"]]
    s = (f"The list ended {date.fromisoformat(doc['day']):%a %d %b} at {lst['size_end_of_day']:,} members "
         f"({lst['joins']['last_7'] - lst['leaves']['last_7']:+d} in 7 days), and {pre['people']:,} of them hold {pre['units']:,} pre-ordered units "
         f"worth {money(pre['value_cents'])}. ")
    if over:
        s += f"Pre-orders already exceed one release's planned bake for {', '.join(over)}. "
    s += f"The first release opens in {a['days_to_first_bake']} days." if a["first_bake"] else "No release date is set yet."
    return s


def readiness_notes(doc: dict, a: dict) -> list[str]:
    n = []
    if not doc["status"].get("next_release"):
        n.append("Set up the first release on the Kitchen page with its quantities and pickup windows when you're ready; until then the store has nothing to turn pre-orders into.")
    n.append("When ordering opens, pre-orders have to be turned into orders by hand: the store has no step that does it, and in store mode the site no longer shows a member their pre-order (review finding 2).")
    over = [p for p in a["products"] if p["orderable_now"] and p["planned"] and p["units_on_list"] > p["planned"]]
    if over:
        n.append("Oversubscribed items need a rule before the opening email: first come by waitlist place, a cap per person, or a bigger bake. "
                 + "; ".join(f"{p['name']} {p['units_on_list']} vs {p['planned']}" for p in over) + ".")
    if doc["preorders"]["units_off_list"]:
        n.append(f"{doc['funnel']['preorder_off_list']} off-list holders won't hear the bake has opened; their {doc['preorders']['units_off_list']} units should be cleared or counted out.")
    return n


REVIEW = [
    ("High", "Pre-orders kept no history",
     "bk_preorders keeps only the latest quantity; a change overwrites it and taking an item off deletes the row. Nothing could say what changed on a day, so a daily report couldn't track additions, cuts or drop-outs.",
     "Fixed in this pull request: bk_preorder_events logs every add, raise, cut and removal (trigger), and the report counts from it."),
    ("High", "Nothing turns a pre-order into an order",
     "Week.tsx shows pre-orders only in waitlist mode. When the site switches to store mode for the first release they disappear from the member's page, stay in the table, and no function converts them, notifies the member of their own pre-order, or clears them.",
     "Not changed here. Needs a conversion step (pre-fill the bag from the pre-order, or a staff 'turn into orders' button) and a rule for who wins when demand beats stock."),
    ("High", "No cap against the planned bake",
     "bk_set_preorder allows 20 of each item and 30 lines per person, with no link to planned units. One member can pre-order twice the planned focaccia.",
     "Not changed here. The report flags any item over plan and any single pre-order above 30% of an item's plan."),
    ("Medium", "Leaving the list keeps the pre-order",
     "Turning the email box off (or an unsubscribe link) clears the place in line but leaves the pre-order. Those rows drop off the Waiting list page (it only lists members) and won't get the opening email.",
     "Fixed in the follow-up pull request: the Waiting list shows them after the line, marked Left. Their pre-orders are kept."),
    ("Medium", "Pre-ordering signs people up for email",
     "bk_set_preorder turns email_opt_in on without a separate tick. consent_at is still stamped by the trigger, and the opening email has an unsubscribe link, but the consent source isn't recorded as 'pre-order'.",
     "Fixed in the follow-up pull request: bk_profiles.consent_source records 'preorder', and the pre-order bar says it adds them to the waitlist email."),
    ("Medium", "'Sign-ups' counts accounts, not list members",
     "The analytics feed's KPI 'signups' counts every account made (bk_attribution), including unconfirmed ones and people who didn't join the list. The 400-by-14-March target is about list members.",
     "This report measures targets against list size and shows the confirm-email gap separately."),
    ("Medium", "Release 001 date differs between plans",
     "The master business plan (18 Dec) put Release 001 on 10 Jan 2027; an earlier plan noted the week of 22 Mar 2027. No release exists in the store yet.",
     "Settled 21 Dec (Logan: leave it blank): the report shows no date until a release is set up in the store, then reads it from there."),
    ("Low", "Pre-order value isn't price-locked",
     "The board and this report value pre-orders at today's product price; a price change re-values every pre-order.",
     "Fixed in the follow-up pull request: bk_preorders.price_cents keeps the first price; the board and this report use it."),
    ("Low", "No unit costs in the store",
     "bk_products.cost_cents is empty for all 11 live products, so the existing feed can't compute contribution.",
     "Fixed in the follow-up pull request: products with no cost get the master plan's unit cost; a cost already set is never changed."),
    ("Info", "The existing daily feed has no pre-order data",
     "analytics/REPORT-ROUTINE.md and bk_feed_json cover visits, list size, sign-ups, email and social, but nothing on pre-orders, places in line or the confirm-email gap.",
     "Covered by this report; the feed is unchanged."),
]


def review_blocks() -> list:
    return [("p", "What the store records today, and where (live project read on 21 Dec 2026: waitlist mode, Phase 1 apartment kitchen, 0 customers, 0 pre-orders, 0 releases, 11 active products of which 6 can be pre-ordered, analytics installed with its three scheduled jobs)."),
            ("table", ["Element", "Where it lives", "What it keeps"],
             [["Membership", "bk_profiles.email_opt_in, consent_at", "On or off; time of the last opt-in"],
              ["Place in line", "bk_profiles.waitlist_at (trigger)", "When they last joined; rejoining goes to the back"],
              ["Joins and leaves", "bk_list_changes", "+1 or -1, day, how (site, unsubscribe, staff); no name"],
              ["Neighbourhood and source", "bk_attribution (kind signup)", "Segment from ZIP, UTM tags; ZIP not kept"],
              ["Pending confirmation", "auth.users email_confirmed_at, bk_join metadata", "Asked to join but email not confirmed"],
              ["Pre-orders", "bk_preorders via bk_set_preorder", "Product, quantity, last change; no history (fixed here)"],
              ["Kitchen view", "bk_waitlist_board() on the Waiting list page", "Names, place, pre-order and orders; no totals over time"],
              ["Daily feed", "bk_feed_json, public totals file", "Visits, list, sign-ups, email, social; no pre-orders"]]),
            ("table", ["#", "Severity", "Finding", "Detail", "Status"],
             [[i + 1, s, t, d, f] for i, (s, t, d, f) in enumerate(REVIEW)])]


# ── Charts (Pillow) ────────────────────────────────────────────────────────────────────────────────────────
def _font(size: int, bold: bool = False):
    from PIL import ImageFont
    for p in (REPO / "web/scripts/fonts" / ("archivo-600.ttf" if bold else "archivo-400.ttf"),
              Path("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"), Path("C:/Windows/Fonts/arial.ttf")):
        if p.exists():
            return ImageFont.truetype(str(p), size)
    return ImageFont.load_default()


def _rgb(h: str): return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))


def chart_list(series: list, path: Path) -> Path:
    from PIL import Image, ImageDraw
    W, H, pad = 1600, 560, 90
    im = Image.new("RGB", (W, H), _rgb(CREAM)); d = ImageDraw.Draw(im)
    joins = [s["list_joins"] for s in series]; size = [s["list_size"] for s in series]
    mj, ms = max(joins + [1]), max(size + [1])
    cw = (W - 2 * pad) / len(series)
    base = H - pad
    for i, s in enumerate(series):
        x = pad + i * cw
        h = (s["list_joins"] / mj) * (H - 2 * pad) * 0.45
        d.rectangle([x + cw * 0.18, base - h, x + cw * 0.82, base], fill=_rgb("#C9B99A"))
        if i % 7 == 0 or i == len(series) - 1:
            d.text((x, base + 14), date.fromisoformat(s["day"]).strftime("%d %b"), fill=_rgb(MUTED), font=_font(22))
    pts = [(pad + i * cw + cw / 2, base - (v / ms) * (H - 2 * pad)) for i, v in enumerate(size)]
    d.line(pts, fill=_rgb(GREEN), width=6)
    for p in pts[-1:]:
        d.ellipse([p[0] - 9, p[1] - 9, p[0] + 9, p[1] + 9], fill=_rgb(GREEN))
        d.text((p[0] - 60, p[1] - 48), f"{size[-1]:,}", fill=_rgb(GREEN), font=_font(30, True))
    d.line([(pad, base), (W - pad, base)], fill=_rgb(MUTED), width=2)
    d.text((pad, 24), "List size", fill=_rgb(GREEN), font=_font(26, True))
    d.text((pad + 160, 24), f"Joins a day (max {mj})", fill=_rgb("#8C7A57"), font=_font(26, True))
    im.save(path); return path


def chart_products(products: list, path: Path) -> Path:
    from PIL import Image, ImageDraw
    rows = [p for p in products if p["orderable_now"]]
    W, rh, top, left = 1600, 70, 80, 470
    H = top + rh * len(rows) + 50
    im = Image.new("RGB", (W, H), _rgb(CREAM)); d = ImageDraw.Draw(im)
    mx = max([max(p["units_on_list"], p["planned"] or 0) for p in rows] + [1])
    sc = (W - left - 120) / mx
    for i, p in enumerate(rows):
        yy = top + i * rh
        d.text((30, yy + 14), p["name"], fill=_rgb(INK), font=_font(26))
        over = p["planned"] and p["units_on_list"] > p["planned"]
        d.rectangle([left, yy + 10, left + p["units_on_list"] * sc, yy + rh - 16], fill=_rgb(WARN if over else GREEN))
        if p["planned"]:
            x = left + p["planned"] * sc
            d.line([(x, yy + 2), (x, yy + rh - 8)], fill=_rgb(INK), width=5)
        d.text((left + p["units_on_list"] * sc + 12, yy + 14), f"{p['units_on_list']} / {p['planned'] or '?'}", fill=_rgb(INK), font=_font(26, True))
    d.text((30, 22), "Pre-ordered by list members (bar) against planned units for one release (line). Red: over plan.", fill=_rgb(MUTED), font=_font(24))
    im.save(path); return path


# ── Renderers ──────────────────────────────────────────────────────────────────────────────────────────────
def _cell(v) -> str: return str(v).replace("|", "/").replace("\n", " ")


def render_md(m: dict, path: Path) -> Path:
    L = [f"# {m['title']}", "",
         f"**Day:** {m['day']:%A %d %B %Y} (New York) · **Made:** {m['generated_at']} · **Site:** {m['site_mode']} mode · **Kitchen:** {m['phase']}", ""]
    if m["sample"]:
        L += ["> **SAMPLE DATA.** Every number below is made up to show the report. The live store had no sign-ups or pre-orders yet.", ""]
    for s in m["sections"]:
        L += [f"## {s['title']}", ""]
        for b in s["blocks"]:
            k = b[0]
            if k == "p":
                L += [b[1], ""]
            elif k == "bullets":
                L += [f"- {x}" for x in b[1]] + [""]
            elif k == "table":
                L += ["| " + " | ".join(_cell(h) for h in b[1]) + " |", "|" + "---|" * len(b[1])]
                L += ["| " + " | ".join(_cell(c) for c in r) + " |" for r in b[2]] + [""]
            elif k == "kpis":
                L += ["| Measure | Now | Note |", "|---|---|---|"] + [f"| {a} | **{v}** | {n} |" for a, v, n in b[1]] + [""]
            elif k == "flags":
                L += [f"- **{lvl.upper()}** {t}" for lvl, t in b[1]] + [""]
            elif k == "image" and b[1]:
                L += [f"![{b[2]}]({Path(b[1]).name})", f"*{b[2]}*", ""]
    path.write_text("\n".join(L)); return path


def render_docx(m: dict, path: Path) -> Path:
    from docx import Document
    from docx.enum.table import WD_TABLE_ALIGNMENT
    from docx.oxml import OxmlElement
    from docx.oxml.ns import qn
    from docx.shared import Pt, RGBColor, Inches, Cm
    doc = Document()
    sec0 = doc.sections[0]
    sec0.left_margin = sec0.right_margin = Cm(1.8); sec0.top_margin = sec0.bottom_margin = Cm(1.6)
    st = doc.styles["Normal"]; st.font.name = "Calibri"; st.font.size = Pt(10)
    for nm, sz in (("Heading 1", 20), ("Heading 2", 14)):
        h = doc.styles[nm]; h.font.name = "Georgia"; h.font.size = Pt(sz); h.font.color.rgb = RGBColor.from_string(GREEN[1:])
    def shade(cell, hexc):
        tcPr = cell._tc.get_or_add_tcPr(); e = OxmlElement("w:shd")
        e.set(qn("w:val"), "clear"); e.set(qn("w:color"), "auto"); e.set(qn("w:fill"), hexc[1:]); tcPr.append(e)
    def table(headers, rows):
        t = doc.add_table(rows=1, cols=len(headers)); t.style = "Table Grid"; t.alignment = WD_TABLE_ALIGNMENT.CENTER
        for i, h in enumerate(headers):
            c = t.rows[0].cells[i]; c.text = ""; r = c.paragraphs[0].add_run(str(h)); r.bold = True; r.font.size = Pt(8.5)
            r.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF); shade(c, GREEN)
        for j, row in enumerate(rows):
            cells = t.add_row().cells
            for i, v in enumerate(row):
                cells[i].text = ""; r = cells[i].paragraphs[0].add_run(str(v)); r.font.size = Pt(8.5)
                if j % 2: shade(cells[i], CREAM)
        doc.add_paragraph()
    doc.add_heading(m["title"], 1)
    p = doc.add_paragraph(); r = p.add_run(f"{m['day']:%A %d %B %Y} (New York) · made {m['generated_at']} · {m['site_mode']} mode · kitchen {m['phase']}")
    r.font.color.rgb = RGBColor.from_string(MUTED[1:])
    if m["sample"]:
        p = doc.add_paragraph(); r = p.add_run("SAMPLE DATA. Every number below is made up to show the report. The live store had no sign-ups or pre-orders yet.")
        r.bold = True; r.font.color.rgb = RGBColor.from_string(WARN[1:])
        for s in doc.sections:
            hp = s.header.paragraphs[0]; hr = hp.add_run("Brownstone Kitchen · SAMPLE DATA"); hr.font.size = Pt(8); hr.font.color.rgb = RGBColor.from_string(WARN[1:])
    for s in m["sections"]:
        doc.add_heading(s["title"], 2)
        for b in s["blocks"]:
            k = b[0]
            if k == "p":
                doc.add_paragraph(b[1])
            elif k == "bullets":
                for x in b[1]: doc.add_paragraph(x, style="List Bullet")
            elif k == "table":
                table(b[1], b[2])
            elif k == "kpis":
                table(["Measure", "Now", "Note"], [[a, v, n] for a, v, n in b[1]])
            elif k == "flags":
                for lvl, t in b[1]:
                    p = doc.add_paragraph(style="List Bullet"); r = p.add_run(lvl.upper() + "  "); r.bold = True
                    r.font.color.rgb = RGBColor.from_string({"warn": WARN, "good": GOOD}.get(lvl, MUTED)[1:]); p.add_run(t)
            elif k == "image" and b[1]:
                doc.add_picture(str(b[1]), width=Inches(6.6)); c = doc.add_paragraph(b[2]); c.runs[0].italic = True
    doc.save(str(path)); return path


def render_pdf(m: dict, path: Path) -> Path:
    from reportlab.lib import colors
    from reportlab.lib.enums import TA_LEFT
    from reportlab.lib.pagesizes import letter
    from reportlab.lib.styles import ParagraphStyle
    from reportlab.lib.units import inch
    from reportlab.pdfbase import pdfmetrics
    from reportlab.pdfbase.ttfonts import TTFont
    from reportlab.platypus import Image, KeepTogether, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
    from xml.sax.saxutils import escape
    body, bold, head = "Helvetica", "Helvetica-Bold", "Times-Bold"
    fonts = REPO / "web/scripts/fonts"
    try:
        pdfmetrics.registerFont(TTFont("Archivo", str(fonts / "archivo-400.ttf"))); pdfmetrics.registerFont(TTFont("Archivo-Bold", str(fonts / "archivo-600.ttf")))
        pdfmetrics.registerFont(TTFont("Fraunces", str(fonts / "fraunces-600.ttf"))); body, bold, head = "Archivo", "Archivo-Bold", "Fraunces"
    except Exception:
        pass
    C = lambda h: colors.HexColor(h)
    sB = ParagraphStyle("b", fontName=body, fontSize=9.2, leading=12.5, textColor=C(INK), alignment=TA_LEFT, spaceAfter=5)
    sS = ParagraphStyle("s", parent=sB, fontSize=7.6, leading=9.6)
    sSH = ParagraphStyle("sh", parent=sS, fontName=bold, textColor=colors.white)
    sH1 = ParagraphStyle("h1", fontName=head, fontSize=20, leading=24, textColor=C(GREEN), spaceAfter=4)
    sH2 = ParagraphStyle("h2", fontName=head, fontSize=13.5, leading=17, textColor=C(GREEN), spaceBefore=10, spaceAfter=5)
    sM = ParagraphStyle("m", parent=sB, textColor=C(MUTED), fontSize=8.5)
    sCap = ParagraphStyle("c", parent=sM, fontSize=7.5, spaceBefore=2)
    W = letter[0] - 1.3 * inch
    def tbl(headers, rows, widths=None):
        data = [[Paragraph(escape(str(h)), sSH) for h in headers]] + [[Paragraph(escape(str(c)), sS) for c in r] for r in rows]
        t = Table(data, colWidths=widths, repeatRows=1, hAlign="LEFT")
        sty = [("BACKGROUND", (0, 0), (-1, 0), C(GREEN)), ("VALIGN", (0, 0), (-1, -1), "TOP"),
               ("LINEBELOW", (0, 0), (-1, -1), 0.25, C("#D8CFBF")), ("TOPPADDING", (0, 0), (-1, -1), 3), ("BOTTOMPADDING", (0, 0), (-1, -1), 3)]
        for i in range(2, len(data), 2):
            sty.append(("BACKGROUND", (0, i), (-1, i), C(CREAM)))
        t.setStyle(TableStyle(sty)); return t
    story = [Paragraph(escape(m["title"]), sH1),
             Paragraph(escape(f"{m['day']:%A %d %B %Y} (New York) · made {m['generated_at']} · {m['site_mode']} mode · kitchen {m['phase']}"), sM)]
    if m["sample"]:
        story.append(Table([[Paragraph("<b>SAMPLE DATA.</b> Every number below is made up to show the report. The live store had no sign-ups or pre-orders yet.",
                                       ParagraphStyle("w", parent=sB, textColor=C(WARN)))]], colWidths=[W],
                           style=[("BOX", (0, 0), (-1, -1), 1, C(WARN)), ("BACKGROUND", (0, 0), (-1, -1), C("#FBEDE7"))]))
    story.append(Spacer(1, 6))
    for s in m["sections"]:
        parts = [Paragraph(escape(s["title"]), sH2)]
        for b in s["blocks"]:
            k = b[0]
            if k == "p":
                parts.append(Paragraph(escape(b[1]), sB))
            elif k == "bullets":
                parts += [Paragraph("• " + escape(x), sB) for x in b[1]]
            elif k == "table":
                n = len(b[1]); widths = None
                if b[1][:2] == ["#", "Severity"]:
                    widths = [0.32 * inch, 0.6 * inch, 1.3 * inch, 2.85 * inch, W - 5.07 * inch]
                parts.append(tbl(b[1], b[2], widths)); parts.append(Spacer(1, 6))
            elif k == "kpis":
                cells = [[Paragraph(f"<font size=7 color='{MUTED}'>{escape(a)}</font><br/><font name='{bold}' size=15 color='{GREEN}'>{escape(v)}</font><br/><font size=6.8 color='{MUTED}'>{escape(n)}</font>", sB)
                          for a, v, n in b[1][i:i + 4]] for i in range(0, len(b[1]), 4)]
                t = Table(cells, colWidths=[W / 4] * 4)
                t.setStyle(TableStyle([("BOX", (0, 0), (-1, -1), 0.5, C("#D8CFBF")), ("INNERGRID", (0, 0), (-1, -1), 0.5, C("#D8CFBF")),
                                       ("BACKGROUND", (0, 0), (-1, -1), C(CREAM)), ("TOPPADDING", (0, 0), (-1, -1), 6), ("BOTTOMPADDING", (0, 0), (-1, -1), 6)]))
                parts += [t, Spacer(1, 6)]
            elif k == "flags":
                for lvl, t in b[1]:
                    col = {"warn": WARN, "good": GOOD}.get(lvl, MUTED)
                    parts.append(Paragraph(f"<font name='{bold}' color='{col}'>{lvl.upper()}</font>  {escape(t)}", sB))
            elif k == "image" and b[1]:
                from PIL import Image as PI
                with PI.open(b[1]) as pim:
                    w, h = pim.size
                parts += [Image(str(b[1]), width=W, height=W * h / w), Paragraph(escape(b[2]), sCap)]
        story.append(KeepTogether(parts[:3])); story += parts[3:]
    def page(c, d):
        c.saveState(); c.setFont(body, 7.5); c.setFillColor(C(MUTED))
        c.drawString(0.65 * inch, 0.45 * inch, f"Brownstone Kitchen · waitlist and pre-order report · {m['day']:%d %b %Y}" + (" · SAMPLE DATA" if m["sample"] else ""))
        c.drawRightString(letter[0] - 0.65 * inch, 0.45 * inch, f"Page {d.page}")
        c.restoreState()
    SimpleDocTemplate(str(path), pagesize=letter, leftMargin=0.65 * inch, rightMargin=0.65 * inch, topMargin=0.6 * inch,
                      bottomMargin=0.7 * inch, title=m["title"], author="Brownstone Kitchen").build(story, onFirstPage=page, onLaterPages=page)
    return path


# ── CLI ────────────────────────────────────────────────────────────────────────────────────────────────────
def run(doc: dict, out: Path, formats: list[str], review: bool, plan: dict | None = None) -> list[Path]:
    plan = plan or load_plan()
    out.mkdir(parents=True, exist_ok=True)
    stem = f"waitlist-report-{doc['day']}" + ("-sample" if doc.get("sample") else "")
    a = analyse(doc, plan)
    charts = {"list": chart_list(doc["series"], out / f"{stem}-list.png"),
              "products": chart_products(a["products"], out / f"{stem}-preorders.png")}
    m = build(doc, a, plan, charts, review)
    files = [out / f"{stem}.json"]
    files[0].write_text(json.dumps(doc, indent=2))
    if "md" in formats: files.append(render_md(m, out / f"{stem}.md"))
    if "docx" in formats: files.append(render_docx(m, out / f"{stem}.docx"))
    if "pdf" in formats: files.append(render_pdf(m, out / f"{stem}.pdf"))
    return files + list(charts.values())


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    src = ap.add_mutually_exclusive_group()
    src.add_argument("--sample", action="store_true", help="use the labelled sample data (no database)")
    src.add_argument("--json", type=Path, help="render a saved report JSON")
    ap.add_argument("--day", help="New York day YYYY-MM-DD (default: yesterday; sample: 2027-01-03)")
    ap.add_argument("--out", type=Path, default=Path("reports"))
    ap.add_argument("--formats", default="md,docx,pdf")
    ap.add_argument("--review", action="store_true", help="add the protocol review appendix")
    ap.add_argument("--plan", type=Path, help="plan figures (default: plan.json beside this script)")
    a = ap.parse_args(argv)
    if a.sample:
        doc = sample_doc(a.day or "2027-01-03")
    elif a.json:
        doc = json.loads(a.json.read_text())
    else:
        url, key = os.environ.get("BK_SUPABASE_URL"), os.environ.get("BK_SUPABASE_KEY")
        if not url or not key:
            ap.error("set BK_SUPABASE_URL and BK_SUPABASE_KEY (server key), or use --sample / --json")
        doc = fetch_live(url, key, a.day)
    files = run(doc, a.out, [f.strip() for f in a.formats.split(",") if f.strip()], a.review, load_plan(a.plan) if a.plan else None)
    for f in files:
        print(f)
    return 0


if __name__ == "__main__":
    sys.exit(main())
