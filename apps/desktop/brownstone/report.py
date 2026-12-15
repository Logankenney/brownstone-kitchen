"""A release week as a record (Markdown, for people) and as Jarvis ML rows (JSON lines, for the learning layer).
The ML rows hold product, quantity, price, cost, sell-through and pickup load only: never a customer's name, e-mail,
phone or allergy note."""
from __future__ import annotations

from .kitchen import Kitchen, money
from .store import parse_ts


def week(k: Kitchen, release_id: str) -> tuple[str, list[dict], str]:
    b = k.board(release_id)
    m = k.money_week(release_id)
    rel = b["release"]
    title = f"Brownstone Kitchen release report: {rel['title']} (week of {rel['week_of']})"
    lines = [f"# {title}", "",
             f"Status {rel['status']}. Opened {rel['opens_at'][:16].replace('T', ' ')} UTC, closed "
             f"{rel['closes_at'][:16].replace('T', ' ')} UTC. Limit {rel['per_order_limit']} items per order.", "",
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
    lines += ["", "Filed by the Brownstone Kitchen desktop app. Customer details stay in the store and the CRM, not here.", ""]
    return "\n".join(lines), rows, title
