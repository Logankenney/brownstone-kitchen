"""The combined trace report: one page that answers a recall from end to end. It opens with the decision (how many
units are out, with whom), then who to call, what to pull, the count, the full chain both ways, a timeline from the
action log, and what is still missing. Markdown, so it prints, files to Document Control or goes to an inspector as is.
Customer names and phone numbers are in it: it is for the owner, and is never sent to Jarvis ML or logged."""
from __future__ import annotations

from .store import BATCH_CHECKS, now


def _t(rows: list[list], head: list[str]) -> list[str]:
    if not rows:
        return ["None."]
    return ["| " + " | ".join(head) + " |", "|" + " --- |" * len(head)] + ["| " + " | ".join(str(c if c not in (None, "") else "-") for c in r) + " |" for r in rows]


def markdown(trace, t: dict, reason: str = "") -> str:
    s = trace.s
    kind = t.get("kind") or ("lot" if "lot" in t else "batch" if "batch" in t else "order")
    if kind == "order":
        o = t["order"]
        out = [f"# Trace of order {o['code']}", "", f"Status: {o['status']}. Made {now()[:16].replace('T', ' ')} UTC.", ""]
        for li in t["lines"]:
            out += [f"## {li['qty']} x {li['name']}", ""]
            if not li["batches"]:
                out += ["No batch is recorded for this product in this release, so its lots cannot be named.", ""]
            for b in li["batches"]:
                out += [f"Batch {b['code']} ({b['status']})", ""] + _t([[u["code"], u["item"], u["kind"], u["supplier"], u["supplier_lot"], f"{u['qty_used']:g} {u['unit']}", u["status"]] for u in b["lots"]],
                                                                  ["Our lot", "Item", "Kind", "Supplier", "Supplier's lot", "Used", "Lot status"]) + [""]
        return "\n".join(out)

    batches = t["batches"] if kind == "lot" else [t["batch"]]
    forward = t["forward"]
    subject = t["lot"] if kind == "lot" else t["batch"]
    out_units = sum(o["qty"] for o in forward if o["status"] == "picked_up")
    held_units = sum(o["qty"] for o in forward if o["status"] in ("confirmed", "ready"))
    people = t.get("contacts")
    if people is None:
        seen = {}
        for o in forward:
            seen.setdefault(o["email"] or o["phone"] or o["customer"] or o["code"], {"customer": o["customer"], "phone": o["phone"], "email": o["email"], "orders": []})["orders"].append(o["code"])
        people = list(seen.values())
    reach = sum(1 for p in people if p["phone"] or p["email"])
    title = f"lot {subject['code']} ({subject['item']})" if kind == "lot" else f"batch {subject['code']} ({subject['product']})"

    out = [f"# Trace report: {title}", "",
           f"Made {now()[:16].replace('T', ' ')} UTC. Status: **{subject['status']}**." + (f" Reason: {reason}." if reason else ""), "",
           "## Summary", "",
           f"- **{out_units} unit(s) already with customers**, in {sum(1 for o in forward if o['status'] == 'picked_up')} order(s).",
           f"- **{held_units} unit(s) ordered but not yet collected**: stopped at the pickup table while the batch is held or recalled.",
           f"- **{len(people)} customer(s) to contact**; {reach} have a phone number or email on file" + (f", {len(people) - reach} do not (walk-ins: check the order note)." if len(people) - reach else "."),
           f"- **{len(batches)} batch(es)** involved: " + (", ".join(f"{b['code']} ({b['status']})" for b in batches) or "none") + ".", ""]

    live = subject["status"] in ("recalled", "rejected", "hold", "quarantine")
    out += ["## What to do now" if live else "## If this ever had to be recalled", ""]
    steps = []
    if held_units:
        steps.append(f"Pull the {held_units} uncollected unit(s) from the pickup shelf and mark them not for sale.")
    if out_units:
        steps.append(f"Contact the {len(people)} customer(s) below, most recent pickup first: say which product, what to do with it, and how they are refunded.")
    if kind == "lot":
        left = next((l for l in trace.lots() if l["id"] == subject["id"]), {})
        steps.append(f"Set aside what is left of the lot ({left.get('qty_left', '?')} {subject['unit']}) and label it do not use.")
        if subject.get("supplier") and subject["supplier"] != "Brownstone Kitchen":
            steps.append(f"Tell the supplier, {subject['supplier']}, quoting their lot {subject.get('supplier_lot') or '(none recorded)'}.")
    steps.append("Refund or replace each affected order on the Orders page, so the money trail matches.")
    steps.append("If anyone reports illness, open an incident for it and tell the health department or your inspector.")
    out += [f"{i}. {x}" for i, x in enumerate(steps, 1)] + [""]

    out += ["## Who to contact", ""] + _t(
        [[p["customer"] or "(no name)", p["phone"], p["email"], ", ".join(p["orders"])] for p in people],
        ["Customer", "Phone", "Email", "Orders"]) + [""]

    out += ["## Orders", ""] + _t(
        [[o["code"], o["customer"], o["batch"], o["qty"], o["status"].replace("_", " "), (o["picked_up_at"] or "")[:16].replace("T", " ")] for o in
         sorted(forward, key=lambda o: o["picked_up_at"] or "", reverse=True)],
        ["Order", "Customer", "Batch", "Units", "Status", "Picked up (UTC)"]) + [""]

    out += ["## Count", ""]
    rows = []
    for b in batches:
        c = trace.trace_batch(b["id"])["count"]
        rows.append([b["code"], c["made"], c["picked_up"], c["to_collect"], c["not_collected"], c["wasted"], c["donated"], c["unaccounted"]])
    out += _t(rows, ["Batch", "Made", "Picked up", "To collect", "Not collected", "Wasted", "Donated", "Unaccounted"]) + [""]
    off = [r for r in rows if r[7] != 0]
    if off:
        out += ["Unaccounted is made minus everything else. " + "; ".join(f"{r[0]}: {r[7]:+d}" for r in off) +
                ". A positive number is stock with no record of where it went; a negative one means more was ordered than this batch recorded as made (another batch, or the made count needs correcting).", ""]

    out += ["## What went into each batch", ""]
    for b in batches:
        out += [f"**{b['code']}**, {b['product']}, made {b['made_on']}" + (f" at {b['site']}" if b.get("site") else "") + f", status {b['status']}" +
                (f", released {str(b['released_at'])[:16].replace('T', ' ')} by {b['released_by']}" if b.get("released_at") else ""), ""]
        out += _t([[u["code"], u["item"], u["kind"], u["supplier"], u["supplier_lot"], f"{u['qty_used']:g} {u['unit']}", u["status"], ", ".join(u["allergens"])] for u in b["lots"]],
                  ["Our lot", "Item", "Kind", "Supplier", "Supplier's lot", "Used", "Lot status", "Allergens"]) + [""]

    if kind == "lot":
        other = {}
        for b in batches:
            for u in b["lots"]:
                if u["lot_id"] != subject["id"]:
                    other[u["code"]] = u
        out += ["## Other lots in the same batches", "",
                "Not suspected, listed so that a second problem in the same bake can be ruled in or out quickly.", ""] + _t(
            [[u["code"], u["item"], u["supplier"], u["supplier_lot"]] for u in other.values()], ["Our lot", "Item", "Supplier", "Supplier's lot"]) + [""]

    ids = {subject["id"]} | {b["id"] for b in batches}
    log = [r for r in s.log_rows(2000) if r.get("entity_id") in ids]
    out += ["## Timeline", ""] + _t([[str(r["at"])[:16].replace("T", " "), r["action"], r["actor"]] for r in sorted(log, key=lambda r: r["at"])],
                                    ["When (UTC)", "What", "By"]) + ["", f"Action log chain: {'intact' if s.log_intact() else 'BROKEN, do not rely on the timeline'}.", ""]

    gaps = []
    for b in batches:
        if not b["lots"]:
            gaps.append(f"{b['code']} has no lots recorded.")
        kinds = {u["kind"] for u in b["lots"]}
        if b["lots"] and "packaging" not in kinds:
            gaps.append(f"{b['code']} has no packaging lot recorded.")
        if b["lots"] and "label" not in kinds:
            gaps.append(f"{b['code']} has no label lot recorded.")
        missing = [c for c in BATCH_CHECKS if not (b.get("checks") or {}).get(c)]
        if missing:
            gaps.append(f"{b['code']} checks not ticked: {', '.join(missing)}.")
    for b in batches:
        sib = trace.trace_batch(b["id"])["shared_with"]
        if sib:
            gaps.append(f"{b['code']} was baked in the same week as {', '.join(sib)} of the same product, so its orders cannot be told apart from theirs and are all listed.")
    for u in [u for b in batches for u in b["lots"]]:
        if not u["supplier_lot"] and u["kind"] != "grown":
            gaps.append(f"Lot {u['code']} ({u['item']}) has no supplier lot number.")
    out += ["## Gaps in the record", ""] + ([f"- {g}" for g in dict.fromkeys(gaps)] or ["None found."]) + [""]
    return "\n".join(out)
