"""A release week as a record (Markdown, for people) and as Jarvis ML rows (JSON lines, for the learning layer).
The ML rows hold product, quantity, price, cost, sell-through and pickup load only: never a customer's name, e-mail,
phone or allergy note."""
from __future__ import annotations

import json

from .kitchen import Kitchen, money
from .store import parse_ts


def week(k: Kitchen, release_id: str) -> tuple[str, list[dict], str]:
    b = k.board(release_id)
    m = k.money_week(release_id)
    rel = b["release"]
    title = f"Brownstone Kitchen release report: {rel['title']} (week of {rel['week_of']})"
    lines = [f"# {title}", "",
             f"Status {rel['status']}. Opened {rel['opens_at'][:16].replace('T', ' ')} UTC, closed "
             f"{rel['closes_at'][:16].replace('T', ' ')} UTC.", "",
             "## Sales", "",
             f"- Orders: {m['orders']} (picked up {m['picked_up']}, no-shows {m['no_shows']}, cancelled {m['cancelled']})",
             f"- Booked: {money(m['booked_cents'])}; collected: {money(m['collected_cents'])}; "
             f"still to collect: {money(m['outstanding_cents'])}",
             f"- Materials at standard cost: {money(m['materials_cents'])}; gross margin: {money(m['gross_margin_cents'])}",
             "- Collected by method: " + (", ".join(f"{k_} {money(v)}" for k_, v in m["by_method"].items()) or "none"), "",
             "## Items", "", "| Item | Made | Ordered | Left | Price | Sell-through |", "|---|---:|---:|---:|---:|---:|"]
    rows = []
    for it in b["items"]:
        st = round(100 * it["reserved"] / it["total"], 1) if it["total"] else 0.0
        lines.append(f"| {it['name']} | {it['total']} | {it['reserved']} | {it['left']} | {money(it['price_cents'])} | {st}% |")
        rows.append({"kind": "brownstone_item_week", "week_of": rel["week_of"], "product": it["name"], "category": it["category"],
                     "made": it["total"], "ordered": it["reserved"], "left": it["left"], "price_cents": it["price_cents"],
                     "cost_cents": it["cost_cents"], "per_customer_limit": it["per_customer_limit"], "sell_through_pct": st,
                     "sold_out": it["left"] == 0 and it["total"] > 0})
    lines += ["", "## Pickup", "", "| Pickup time (UTC) | Orders | Capacity |", "|---|---:|---:|"]
    for sl in b["slots"]:
        t = parse_ts(sl["starts_at"])
        lines.append(f"| {t:%a %Y-%m-%d %H:%M} | {sl['booked']} | {sl['capacity']} |")
        rows.append({"kind": "brownstone_slot_week", "week_of": rel["week_of"], "weekday": t.strftime("%a"),
                     "start_utc": t.strftime("%H:%M"), "booked": sl["booked"], "capacity": sl["capacity"]})
    rows.append({"kind": "brownstone_week", "week_of": rel["week_of"], "orders": m["orders"], "picked_up": m["picked_up"],
                 "no_shows": m["no_shows"], "cancelled": m["cancelled"], "booked_cents": m["booked_cents"],
                 "collected_cents": m["collected_cents"], "materials_cents": m["materials_cents"]})
    # Lot tracing totals: codes, counts and statuses only. Who received what stays in the app's trace report.
    from .trace import Trace
    tr = Trace(k.s, k.actor)
    batches = tr.batches(rel["id"])
    lines += ["", "## Batches and lots", ""]
    if batches:
        lines += ["| Batch | Product | Kitchen | Made | Wasted | Given | Status | Lots |", "|---|---|---|---:|---:|---:|---|---|"]
    else:
        lines += ["No batch was recorded this week."]
    lot_ids = set()
    for bt in batches:
        lines.append(f"| {bt['code']} | {bt['product']} | {bt.get('site') or ''} | {bt['qty_made']} | {bt['qty_wasted']} | {bt['qty_donated']} | {bt['status']} | "
                     + ", ".join(f"{u['item']} {u['code']}" for u in bt["lots"]) + " |")
        lot_ids |= {u["lot_id"] for u in bt["lots"]}
        rows.append({"kind": "brownstone_batch_week", "week_of": rel["week_of"], "batch": bt["code"], "product": bt["product"],
                     "site": bt.get("site") or "", "made": bt["qty_made"], "wasted": bt["qty_wasted"], "donated": bt["qty_donated"],
                     "status": bt["status"], "lots": len(bt["lots"]), "lot_kinds": sorted({u["kind"] for u in bt["lots"]}),
                     "checks_missing": bt["checks_missing"]})
    week_start, week_end = str(rel["week_of"]), str(rel["closes_at"])[:10]
    incidents = [i for i in tr.incidents() if i.get("batch_id") in {bt["id"] for bt in batches}]
    received = [l for l in tr.lots() if l["id"] in lot_ids or week_start <= str(l["received_on"]) <= week_end]
    lines += ["", f"- Lots used or received: {len(received)} ("
              + ", ".join(f"{n} {kind}" for kind, n in sorted({k_: sum(1 for l in received if l['kind'] == k_) for k_ in {l['kind'] for l in received}}.items())) + ")"
              if received else "- Lots used or received: 0",
              f"- Batches: {len(batches)} ({sum(1 for b_ in batches if b_['status'] == 'released')} released, "
              f"{sum(1 for b_ in batches if b_['status'] == 'hold')} on hold, {sum(1 for b_ in batches if b_['status'] in ('rejected', 'recalled'))} rejected or recalled)",
              f"- Complaints: {len(incidents)} ({sum(1 for i in incidents if i['illness'])} reporting illness, {sum(1 for i in incidents if i['status'] == 'open')} open)"]
    for l in received:
        rows.append({"kind": "brownstone_lot", "week_of": rel["week_of"], "lot": l["code"], "item": l["item"], "lot_kind": l["kind"],
                     "supplier": l["supplier"], "status": l["status"], "qty": l["qty"], "unit": l["unit"], "batches": l["batches"]})
    rows.append({"kind": "brownstone_trace_week", "week_of": rel["week_of"], "batches": len(batches), "lots": len(received),
                 "complaints": len(incidents), "illness_reports": sum(1 for i in incidents if i["illness"])})
    lines += ["", "Filed by the Brownstone Kitchen desktop app. Customer details stay in the store and the CRM, not here.", ""]
    return "\n".join(lines), rows, title


def preorders(rows: list[dict], totals: dict | None, day: str, asked: bool = False) -> tuple[str, str]:
    """The pre-order history filing for Jarvis Document Control: a Markdown record and its JSON Lines rows (Jarvis ML).
    Members are the store's short codes (M-xxxxxxxx), never names, emails or phones (P143 §4, §6)."""
    kinds = {"add": "added", "raise": "raised", "cut": "cut", "remove": "took off"}
    net = sum(int(r["new_qty"]) - int(r["old_qty"]) for r in rows)
    people = len({r["member"] for r in rows})
    lines = [f"# Brownstone Kitchen pre-order history, {day}", "",
             ("Filed because the Waiting list page's Send to Jarvis button asked for it." if asked
              else "Filed by the daily run of the Brownstone Kitchen desktop app."), "",
             f"- Changes since the last filing: {len(rows)} by {people} member(s), net {net:+d} units.", ""]
    if totals:
        pre, lst = totals.get("preorders", {}), totals.get("list", {})
        lines += ["## Where things stand", "",
                  f"- Waitlist: {lst.get('size_now', 0)} members.",
                  f"- Pre-orders: {pre.get('people', 0)} people, {pre.get('units', 0)} units, {money(pre.get('value_cents', 0))} at the prices they were set at.",
                  f"- Held by people who left the list: {pre.get('units_off_list', 0)} units.", ""]
        by = [b for b in pre.get("by_product", []) if b.get("units")]
        if by:
            lines += ["| Product | People | Units | Value |", "|---|---|---|---|"]
            lines += [f"| {b['name']} | {b['people']} | {b['units']} | {money(b['value_cents'])} |" for b in by] + [""]
    if rows:
        lines += ["## Every change", "", "| When (UTC) | Member | Product | Change | How |", "|---|---|---|---|---|"]
        lines += [f"| {str(r['at'])[:16].replace('T', ' ')} | {r['member']} | {r['product']} | "
                  f"{kinds.get(r['kind'], r['kind'])} {r['old_qty']} → {r['new_qty']} | {r['via']} |" for r in rows] + [""]
    ml = [json.dumps({"kind": "brownstone_preorder_change", "id": r["id"], "day": str(r["day"]), "member": r["member"],
                      "product": r.get("product_slug") or r["product"], "old_qty": r["old_qty"], "new_qty": r["new_qty"],
                      "change": r["kind"], "via": r["via"]}, sort_keys=True) for r in rows]
    return "\n".join(lines), "\n".join(ml)
