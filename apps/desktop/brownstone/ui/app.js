"use strict";
// Brownstone Kitchen desktop. One file, no framework: each view is a function that renders into <main>.
const KEY = document.querySelector('meta[name="bk-key"]').content;
const $ = (s, el = document) => el.querySelector(s);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const money = (c) => (c == null ? "" : (c < 0 ? "-$" : "$") + (Math.abs(c) / 100).toFixed(2));
const NY = "America/New_York";
const fmt = (iso, o) => (iso ? new Date(iso).toLocaleString("en-US", { timeZone: NY, ...o }) : "");
const day = (iso) => fmt(iso, { weekday: "short", month: "short", day: "numeric" });
const time = (iso) => fmt(iso, { hour: "numeric", minute: "2-digit" });
const UNITS = { each: "each", loaf: "loaf", box: "box", bag: "bag", jar: "jar", lb: "lb", half_lb: "half lb" };
const STATUS = { confirmed: "Confirmed", ready: "Ready", picked_up: "Picked up", cancelled: "Cancelled", no_show: "Didn't come" };
const PAY = { pay_at_pickup: "Pays at pickup", paid: "Paid", refunded: "Refunded", part_refunded: "Part refunded", comped: "On the house" };

async function api(path, body) {
  const r = await fetch(path, {
    method: body === undefined ? "GET" : "POST",
    headers: { "X-BK-Key": KEY, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({ error: "the app didn't answer" }));
  if (!r.ok) throw new Error(j.error || r.statusText);
  return j;
}
function toast(msg, err) {
  const t = $("#toast");
  t.textContent = msg; t.className = "show" + (err ? " err" : "");
  clearTimeout(toast.t); toast.t = setTimeout(() => (t.className = ""), err ? 5200 : 2400);
}
async function act(fn, ok) {
  try { const r = await fn(); if (ok) toast(ok); await render(); return r; }
  catch (e) { toast(e.message, true); }
}

const S = { view: "board", release: null, state: null };

// ── dialog helper: fields → values, or null when cancelled ──────────────────
function ask(title, fields, okLabel = "Save") {
  const d = $("#dlg"), f = $("#dlgform");
  f.innerHTML = `<h3>${esc(title)}</h3>` + fields.map((x) => {
    if (x.html) return x.html;
    const id = "f_" + x.name;
    let input;
    if (x.type === "select") input = `<select id="${id}" name="${x.name}">${x.options.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(x.value ?? "") ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
    else if (x.type === "textarea") input = `<textarea id="${id}" name="${x.name}">${esc(x.value)}</textarea>`;
    else if (x.type === "checkbox") return `<label class="row"><input type="checkbox" id="${id}" name="${x.name}" ${x.value ? "checked" : ""}> ${esc(x.label)}</label>`;
    else input = `<input id="${id}" name="${x.name}" type="${x.type || "text"}" value="${esc(x.value)}" ${x.step ? `step="${x.step}"` : ""} ${x.placeholder ? `placeholder="${esc(x.placeholder)}"` : ""}>`;
    return `<label class="f" for="${id}"><span>${esc(x.label)}</span>${input}</label>`;
  }).join("") + `<div class="row" style="justify-content:flex-end;margin-top:6px"><button class="btn" value="cancel">Cancel</button><button class="btn go" value="ok">${esc(okLabel)}</button></div>`;
  return new Promise((res) => {
    d.onclose = () => {
      if (d.returnValue !== "ok") return res(null);
      const out = {};
      for (const x of fields) if (x.name) {
        const el = f.elements[x.name];
        out[x.name] = x.type === "checkbox" ? el.checked : el.value;
      }
      res(out);
    };
    d.showModal();
    const first = f.querySelector("input,select,textarea"); if (first) first.focus();
  });
}

// ── This week ────────────────────────────────────────────────────────────────
function rack(total, reserved) {
  const cap = 48, n = Math.min(total, cap);
  let h = "";
  for (let i = 0; i < n; i++) h += `<i class="${i < reserved ? "r" : ""}"></i>`;
  if (total > cap) h += `<i class="more">+${total - cap}</i>`;
  return `<div class="rack" role="img" aria-label="${reserved} of ${total} spoken for">${h}</div>`;
}
async function viewBoard() {
  const st = S.state, rels = st.releases;
  if (!S.release && st.release) S.release = st.release.id;
  const b = await api("/api/board" + (S.release ? "?release=" + S.release : ""));
  const rel = b.release;
  if (!rel) {
    return `<div class="empty"><h1>No releases yet</h1><p>Start this week's drop: pick what you'll bake, how many of each, and the pickup times.</p>
      <button class="btn go" id="newrel">Start this week's release</button></div>`;
  }
  const wk = new Date(rel.week_of + "T12:00:00");
  const t = b.totals;
  const prods = (await api("/api/products")).products.filter((p) => p.active && !b.items.some((i) => i.product_id === p.id));
  return `
  <div class="row spread" style="margin-bottom:10px">
    <select id="relpick" aria-label="Release">${rels.map((r) => `<option value="${r.id}" ${r.id === rel.id ? "selected" : ""}>Week of ${esc(r.week_of)} · ${esc(r.status)}</option>`).join("")}</select>
    <div class="row"><button class="btn" id="newrel">New release</button><button class="btn" id="report">Week report</button></div>
  </div>
  <div class="stamp">
    <div class="wk"><small>Week of</small>${wk.toLocaleDateString("en-US", { month: "short", day: "numeric" })}</div>
    <div class="title">${esc(rel.title || "")}<div class="muted" style="font-family:var(--ui);font-size:13px">Orders ${esc(day(rel.opens_at))} ${esc(time(rel.opens_at))} to ${esc(day(rel.closes_at))} ${esc(time(rel.closes_at))}, up to ${rel.per_order_limit} items an order</div></div>
    <div><span class="state ${rel.status}">${esc(rel.status)}</span></div>
  </div>
  <div class="row" style="margin-bottom:16px">${statusButtons(rel)}<button class="btn" id="editrel">Edit release</button></div>
  <div class="figures">
    <div><b>${t.units_reserved} of ${t.units_total}</b><span>spoken for</span></div>
    <div><b>${t.orders}</b><span>orders</span></div>
    <div><b>${money(t.booked_cents)}</b><span>booked of ${money(t.sellout_cents)} if it sells out</span></div>
    <div><b>${money(t.booked_cents - t.materials_cents)}</b><span>after ingredients and packaging</span></div>
  </div>
  <h2>The bake</h2>
  ${b.items.length ? `<table><thead><tr><th>Item</th><th>Stock</th><th class="num">Left</th><th class="num">Price</th><th>Made</th><th>Per person</th><th></th></tr></thead><tbody>
  ${b.items.map((i) => `<tr data-ri="${i.id}" data-pid="${i.product_id}">
     <td><span class="pname">${esc(i.name)}</span>${i.needs_licensed_kitchen ? `<span class="lic">Licensed kitchen only</span>` : ""}</td>
     <td>${rack(i.total, i.reserved)}</td>
     <td class="num ${i.left === 0 ? "left0" : ""}">${i.left === 0 ? "Sold out" : i.left}</td>
     <td class="num">${money(i.price_cents)}<span class="muted"> / ${esc(UNITS[i.unit] || i.unit)}</span></td>
     <td><span class="stepper"><button data-step="-1" aria-label="One fewer">−</button><input aria-label="How many made" type="number" min="${i.reserved}" value="${i.total}"><button data-step="1" aria-label="One more">+</button></span></td>
     <td><input aria-label="Limit per person" type="number" min="1" style="width:64px" value="${i.per_customer_limit ?? ""}" placeholder="none" data-lim></td>
     <td><button class="btn" data-pull>Take off</button></td></tr>`).join("")}</tbody></table>` : `<p class="muted">Nothing on the bake yet.</p>`}
  ${prods.length ? `<div class="row" style="margin-top:12px"><select id="addprod" aria-label="Add a product">${prods.map((p) => `<option value="${p.id}" ${p.needs_licensed_kitchen && st.phase !== "shared" ? "disabled" : ""}>${esc(p.name)}${p.needs_licensed_kitchen && st.phase !== "shared" ? " (licensed kitchen)" : ""}</option>`).join("")}</select>
    <input id="addqty" type="number" min="1" value="12" style="width:80px" aria-label="How many"><button class="btn" id="additem">Add to the bake</button></div>` : ""}
  <h2>Pickup</h2>
  <div class="slots">${b.slots.map((s) => `<div class="slot" data-slot="${s.id}"><div class="t">${esc(time(s.starts_at))} to ${esc(time(s.ends_at))}</div>
      <div class="muted">${esc(day(s.starts_at))}, ${s.booked} of ${s.capacity} booked</div>
      <div class="bar"><b class="${s.booked >= s.capacity ? "full" : ""}" style="width:${Math.min(100, (100 * s.booked) / Math.max(1, s.capacity))}%"></b></div>
      <button class="btn" style="margin-top:10px" data-editslot>Change</button></div>`).join("")}
    <div class="slot"><button class="btn" id="addslot">Add a pickup time</button></div></div>
  ${rel.story ? `<h2>Note on the site</h2><p class="serif" style="max-width:680px;font-size:16px">${esc(rel.story)}</p>` : ""}`;
}
function statusButtons(rel) {
  const n = { draft: [["scheduled", "Schedule it"], ["open", "Open orders now"]], scheduled: [["open", "Open orders now"], ["draft", "Back to draft"]],
    open: [["closed", "Close orders"]], closed: [["open", "Reopen orders"]] }[rel.status] || [];
  return n.map(([s, l], i) => `<button class="btn ${i === 0 ? "go" : ""}" data-status="${s}">${l}</button>`).join("");
}
function bindBoard() {
  const m = $("#main");
  m.onchange = async (e) => {
    if (e.target.id === "relpick") { S.release = e.target.value; return render(); }
    const tr = e.target.closest("tr[data-ri]");
    if (tr) {
      const qty = $(".stepper input", tr).value, lim = $("[data-lim]", tr).value;
      await act(() => api("/api/release/item", { release_id: S.release, product_id: tr.dataset.pid, qty_total: qty, per_customer_limit: lim || null }), "Saved");
    }
  };
  m.onclick = async (e) => {
    const t = e.target.closest("button"); if (!t) return;
    const tr = t.closest("tr[data-ri]");
    if (t.dataset.step && tr) {
      const inp = $(".stepper input", tr); inp.value = Math.max(+inp.min || 0, +inp.value + +t.dataset.step);
      return act(() => api("/api/release/item", { release_id: S.release, product_id: tr.dataset.pid, qty_total: inp.value }));
    }
    if (t.hasAttribute("data-pull") && tr) return act(() => api("/api/release/item", { release_id: S.release, product_id: tr.dataset.pid, qty_total: 0 }), "Taken off this week");
    if (t.dataset.status) return act(() => api("/api/release", { id: S.release, status: t.dataset.status }), "Release is " + t.dataset.status);
    if (t.id === "additem") return act(() => api("/api/release/item", { release_id: S.release, product_id: $("#addprod").value, qty_total: $("#addqty").value }), "Added");
    if (t.id === "report") return showReport();
    if (t.id === "newrel") {
      const v = await ask("New release", [
        { name: "week_of", label: "Week of (any day that week)", type: "date", value: new Date().toISOString().slice(0, 10) },
        { name: "title", label: "Title", placeholder: "Rye week" },
        { name: "copy", label: "Copy the bake and pickup times from the release on screen", type: "checkbox", value: !!S.release }], "Start it");
      if (!v) return;
      const r = await act(() => api("/api/release/new", { week_of: v.week_of, title: v.title, copy_from: v.copy ? S.release : null }), "Draft started");
      if (r) { S.release = r.id; render(); }
      return;
    }
    if (t.id === "editrel") {
      const b = await api("/api/board?release=" + S.release), r = b.release;
      const v = await ask("Edit release", [
        { name: "title", label: "Title", value: r.title },
        { name: "opens_at", label: "Orders open (New York time)", type: "datetime-local", value: local(r.opens_at) },
        { name: "closes_at", label: "Orders close", type: "datetime-local", value: local(r.closes_at) },
        { name: "per_order_limit", label: "Most items in one order", type: "number", value: r.per_order_limit },
        { name: "story", label: "Note shown on the site this week", type: "textarea", value: r.story }]);
      if (v) act(() => api("/api/release", { id: r.id, ...v, opens_at: fromLocal(v.opens_at), closes_at: fromLocal(v.closes_at) }), "Saved");
      return;
    }
    const slot = t.closest("[data-slot]");
    if (t.hasAttribute("data-editslot") || t.id === "addslot") {
      const b = await api("/api/board?release=" + S.release);
      const s = slot ? b.slots.find((x) => x.id === slot.dataset.slot) : { starts_at: b.slots.at(-1)?.ends_at, capacity: 12 };
      const end = s.ends_at || (s.starts_at && new Date(new Date(s.starts_at).getTime() + 2 * 3600e3).toISOString());
      const v = await ask(slot ? "Change pickup time" : "Add a pickup time", [
        { name: "starts_at", label: "Starts", type: "datetime-local", value: local(s.starts_at) },
        { name: "ends_at", label: "Ends", type: "datetime-local", value: local(end) },
        { name: "capacity", label: "Orders this pickup time can take", type: "number", value: s.capacity },
        { name: "place", label: "Where (shown to customers)", value: s.place || "Address sent with your confirmation" }]);
      if (v) act(() => api("/api/slot", { id: slot?.dataset.slot, release_id: S.release, ...v, starts_at: fromLocal(v.starts_at), ends_at: fromLocal(v.ends_at) }), "Saved");
    }
  };
}
// datetime-local works in the computer's zone; the kitchen keeps New York time, so convert both ways.
function local(iso) {
  if (!iso) return "";
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: NY, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
function fromLocal(v) {
  if (!v) return null;
  const guess = new Date(v + "Z");
  const shown = new Date(local(guess.toISOString()) + "Z");
  return new Date(guess.getTime() - (shown - guess)).toISOString();
}
async function showReport() {
  const r = await api("/api/report?release=" + S.release);
  const v = await ask(r.title, [{ html: `<pre style="white-space:pre-wrap;max-height:50vh;overflow:auto;font:12px/1.5 var(--ui)">${esc(r.markdown)}</pre><p class="muted">Filing sends this report and ${r.ml_rows} data rows to Jarvis Document Control as a pending record in Projects, Brownstone Kitchen, Releases. No customer names, emails or phone numbers are in it.</p>` }], "File it in Jarvis");
  if (v) act(() => api("/api/report/file", { release_id: S.release }), "Filed in Jarvis as pending");
}

// ── Pickup sheet ────────────────────────────────────────────────────────────
async function viewPickup() {
  const slots = (await api("/api/pickup" + (S.release ? "?release=" + S.release : ""))).slots;
  if (!slots.length) return `<div class="empty"><h1>Pickup sheet</h1><p>No orders yet for this release.</p></div>`;
  const bags = {};
  slots.forEach((s) => s.orders.forEach((o) => o.status !== "picked_up" && o.items.forEach((i) => (bags[i.name] = (bags[i.name] || 0) + i.qty))));
  return `<div class="row spread"><h1>Pickup sheet</h1><button class="btn" id="walkin">Take an order</button></div>
  <p class="muted">Still to bag: ${Object.entries(bags).map(([n, q]) => `${q} ${esc(n)}`).join(", ") || "nothing"}</p>
  <div class="sheet">${slots.map((s) => `<div class="slothead"><b>${s.starts_at ? `${esc(time(s.starts_at))} to ${esc(time(s.ends_at))}` : esc(s.place)}</b><span class="muted">${s.starts_at ? esc(day(s.starts_at)) + ", " : ""}${s.orders.length} orders</span></div>
    ${s.orders.map(ordRow).join("") || `<p class="muted">No orders for this time.</p>`}`).join("")}</div>`;
}
function ordRow(o) {
  const done = o.status === "picked_up";
  return `<div class="ord ${done ? "done" : ""}" data-oid="${o.id}">
    <input type="checkbox" ${done ? "checked" : ""} aria-label="Picked up" data-pick>
    <div><div class="who">${esc(o.customer)}</div><div class="code">${esc(o.code)}</div></div>
    <div><div class="bag">${o.items.map((i) => `${i.qty} × ${esc(i.name)}`).join("<br>")}</div>${o.note ? `<div class="muted">${esc(o.note)}</div>` : ""}${o.allergy_note ? `<div class="allergy">Allergy: ${esc(o.allergy_note)}</div>` : ""}</div>
    <div class="pay ${o.due_cents > 0 && o.payment_status !== "comped" ? "due" : ""}">${money(o.total_cents)}<br>${o.due_cents > 0 && o.payment_status !== "comped" ? money(o.due_cents) + " to pay" : esc(PAY[o.payment_status] || o.payment_status)}</div>
    <div class="row">${o.due_cents > 0 && o.payment_status !== "comped" ? `<button class="btn" data-pay>Take payment</button>` : ""}<button class="btn" data-open>Open</button></div></div>`;
}
function bindOrders() {
  $("#main").onclick = async (e) => {
    const el = e.target, row = el.closest("[data-oid]");
    if (el.id === "walkin") return walkIn();
    if (!row) { const tr = el.closest("tr[data-oid]"); if (tr) return openOrder(tr.dataset.oid); return; }
    const id = row.dataset.oid;
    if (el.hasAttribute("data-pick")) return act(() => api("/api/order/status", { id, status: el.checked ? "picked_up" : "ready" }), el.checked ? "Picked up" : "Back to ready");
    if (el.hasAttribute("data-pay")) return takePayment(id);
    if (el.hasAttribute("data-open")) return openOrder(id);
  };
  $("#main").onchange = (e) => { if (e.target.id === "ostatus") { S.ostatus = e.target.value; render(); } };
}
async function takePayment(id) {
  const o = await api("/api/order?id=" + id);
  const v = await ask(`Payment for ${o.customer}`, [
    { name: "amount", label: "Amount", type: "number", step: "0.01", value: (o.due_cents / 100).toFixed(2) },
    { name: "method", label: "How", type: "select", value: "cash", options: [["cash", "Cash"], ["card", "Card reader"], ["transfer", "Transfer"], ["other", "Other"]] },
    { name: "provider_ref", label: "Receipt or reader reference (never a card number)", placeholder: "optional" }], "Record payment");
  if (v) act(() => api("/api/order/pay", { id, ...v }), "Payment recorded");
}
async function openOrder(id) {
  const o = await api("/api/order?id=" + id);
  const tx = o.transactions.map((t) => `<tr><td>${esc(day(t.created_at))}</td><td>${esc(t.kind)}</td><td>${esc(t.method)}</td><td class="num">${money(t.amount_cents)}</td></tr>`).join("");
  const v = await ask(`${o.customer}, ${o.code}`, [
    { html: `<div class="bag serif">${o.items.map((i) => `${i.qty} × ${esc(i.name)} at ${money(i.unit_price_cents)}`).join("<br>")}</div>
      <p class="muted">${money(o.total_cents)} total, ${money(o.paid_cents)} paid. ${esc(PAY[o.payment_status] || "")}. From the ${esc(o.source)}.</p>
      ${tx ? `<table class="log"><tbody>${tx}</tbody></table>` : ""}` },
    { name: "status", label: "Status", type: "select", value: o.status, options: Object.entries(STATUS) },
    { name: "refund", label: "Refund amount (leave empty for none)", type: "number", step: "0.01" },
    { name: "comp", label: "Put it on the house", type: "checkbox", value: o.payment_status === "comped" }]);
  if (!v) return;
  try {
    if (v.status !== o.status) await api("/api/order/status", { id, status: v.status });
    if (v.refund) await api("/api/order/pay", { id, kind: "refund", amount: v.refund, method: o.transactions[0]?.method || "cash" });
    if (v.comp && o.payment_status !== "comped") await api("/api/order/comp", { id });
    toast("Saved");
  } catch (e) { toast(e.message, true); }
  render();
}
async function walkIn() {
  const b = await api("/api/board" + (S.release ? "?release=" + S.release : ""));
  if (!b.release) return toast("Start a release first", true);
  const v = await ask("Take an order", [
    { name: "name", label: "Name", placeholder: "Who is it for" },
    { name: "source", label: "Taken", type: "select", value: "desktop", options: [["desktop", "At the counter"], ["phone", "By phone"]] },
    { name: "slot_id", label: "Pickup time", type: "select", options: [["", "No set time"], ...b.slots.map((s) => [s.id, `${day(s.starts_at)} ${time(s.starts_at)} (${s.capacity - s.booked} open)`])] },
    ...b.items.filter((i) => i.left > 0).map((i) => ({ name: "q_" + i.id, label: `${i.name}, ${money(i.price_cents)} (${i.left} left)`, type: "number", value: 0 })),
    { name: "note", label: "Note", placeholder: "optional" }], "Take order");
  if (!v) return;
  const items = Object.entries(v).filter(([k, q]) => k.startsWith("q_") && +q > 0).map(([k, q]) => ({ release_item_id: k.slice(2), qty: +q }));
  act(() => api("/api/order/walkin", { release_id: b.release.id, name: v.name, source: v.source, slot_id: v.slot_id || null, note: v.note, items }), "Order taken");
}

// ── Orders ──────────────────────────────────────────────────────────────────
async function viewOrders() {
  const q = new URLSearchParams(); if (S.release) q.set("release", S.release); if (S.ostatus) q.set("status", S.ostatus);
  const os = (await api("/api/orders?" + q)).orders;
  return `<div class="row spread"><h1>Orders</h1><div class="row">
    <select id="ostatus" aria-label="Show"><option value="">Every status</option>${Object.entries(STATUS).map(([k, l]) => `<option value="${k}" ${S.ostatus === k ? "selected" : ""}>${l}</option>`).join("")}</select>
    <button class="btn" id="walkin">Take an order</button></div></div>
  ${os.length ? `<table style="margin-top:14px"><thead><tr><th>Order</th><th>Customer</th><th>Items</th><th>Status</th><th class="num">Total</th><th>Payment</th></tr></thead><tbody>
  ${os.map((o) => `<tr class="click" data-oid="${o.id}"><td>${esc(o.code)}</td><td>${esc(o.customer)}</td><td>${o.items.reduce((a, i) => a + i.qty, 0)}</td><td>${esc(STATUS[o.status])}</td><td class="num">${money(o.total_cents)}</td><td>${esc(PAY[o.payment_status])}</td></tr>`).join("")}</tbody></table>`
    : `<div class="empty"><p>No orders match.</p></div>`}`;
}

// ── Customers ───────────────────────────────────────────────────────────────
async function viewCustomers() {
  const cs = (await api("/api/customers?q=" + encodeURIComponent(S.cq || ""))).customers;
  return `<div class="row spread"><h1>Customers</h1><input type="text" id="cq" placeholder="Find by name or email" value="${esc(S.cq || "")}" aria-label="Find a customer"></div>
  <p class="muted">People appear here once they sign up on the site. Walk-in orders keep just the name given at the counter.</p>
  ${cs.length ? `<table><thead><tr><th>Name</th><th>Email</th><th class="num">Orders</th><th class="num">Spent</th><th>Last order</th><th>News</th><th></th></tr></thead><tbody>
  ${cs.map((c) => `<tr class="click" data-cid="${c.id}"><td>${esc(c.full_name || "No name given")}${c.role !== "customer" ? ` <span class="muted">(${esc(c.role)})</span>` : ""}</td><td>${esc(c.email)}</td><td class="num">${c.orders}</td><td class="num">${money(c.spent_cents)}</td><td>${esc(day(c.last_order))}</td><td>${c.email_opt_in ? "Email" : ""}${c.sms_opt_in ? " Text" : ""}</td><td>${c.no_shows ? `<span class="pay due">${c.no_shows} missed</span>` : ""}</td></tr>`).join("")}</tbody></table>`
    : `<div class="empty"><p>No customers yet.</p></div>`}`;
}
function bindCustomers() {
  const m = $("#main");
  m.oninput = (e) => { if (e.target.id === "cq") { S.cq = e.target.value; clearTimeout(S.cqt); S.cqt = setTimeout(async () => { await render(); const i = $("#cq"); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 250); } };
  m.onclick = async (e) => {
    const tr = e.target.closest("tr[data-cid]"); if (!tr) return;
    const c = await api("/api/customer?id=" + tr.dataset.cid);
    const v = await ask(c.full_name || "Customer", [
      { html: `<p class="muted">${esc(c.email || "")}. Joined ${esc(day(c.created_at))}. ${c.history.length} orders.</p>${c.history.slice(0, 6).map((o) => `<div class="muted">${esc(o.code)}: ${o.items.map((i) => `${i.qty} ${esc(i.name)}`).join(", ")}, ${esc(STATUS[o.status])}</div>`).join("")}` },
      { name: "full_name", label: "Name", value: c.full_name },
      { name: "phone", label: "Phone", value: c.phone },
      { name: "allergy_note", label: "Allergy or kitchen note (staff only)", value: c.allergy_note },
      { name: "role", label: "Account", type: "select", value: c.role, options: [["customer", "Customer"], ["staff", "Staff"], ["owner", "Owner"]] }]);
    if (v) act(() => api("/api/customer", { id: c.id, ...v }), "Saved");
  };
}

// ── Products ────────────────────────────────────────────────────────────────
const CATS = [["sourdough", "Sourdough"], ["artisan", "Artisan bread"], ["crackers", "Crackers"], ["pasta", "Pasta"], ["pickles", "Pickles"], ["pantry", "Kits and blends"]];
async function viewProducts() {
  const ps = (await api("/api/products")).products;
  return `<div class="row spread"><h1>Products</h1><button class="btn go" id="newprod">New product</button></div>
  <table style="margin-top:14px"><thead><tr><th>Name</th><th>Kind</th><th class="num">Price</th><th class="num">Ingredients and packaging</th><th class="num">Margin</th><th>On the site</th></tr></thead><tbody>
  ${ps.map((p) => `<tr class="click" data-prod="${p.id}"><td><span class="pname">${esc(p.name)}</span>${p.needs_licensed_kitchen ? `<span class="lic">Licensed kitchen only</span>` : ""}</td><td>${esc((CATS.find((c) => c[0] === p.category) || [])[1] || p.category)}</td>
    <td class="num">${money(p.price_cents)} / ${esc(UNITS[p.unit] || p.unit)}</td><td class="num">${money(p.cost_cents)}</td>
    <td class="num">${p.price_cents && p.cost_cents != null ? Math.round(100 * (1 - p.cost_cents / p.price_cents)) + "%" : ""}</td><td>${p.active ? "Yes" : "Archived"}</td></tr>`).join("")}</tbody></table>`;
}
function bindProducts() {
  $("#main").onclick = async (e) => {
    const tr = e.target.closest("tr[data-prod]");
    if (!tr && e.target.id !== "newprod") return;
    const p = tr ? (await api("/api/products")).products.find((x) => x.id === tr.dataset.prod) : { category: "sourdough", unit: "loaf", active: true, ingredients: [], allergens: [] };
    const v = await ask(tr ? p.name : "New product", [
      { name: "name", label: "Name", value: p.name },
      { name: "category", label: "Kind", type: "select", value: p.category, options: CATS },
      { name: "unit", label: "Sold by the", type: "select", value: p.unit, options: Object.entries(UNITS) },
      { name: "price", label: "Price", type: "number", step: "0.01", value: p.price_cents != null ? (p.price_cents / 100).toFixed(2) : "" },
      { name: "cost", label: "Ingredients and packaging per unit (staff only)", type: "number", step: "0.01", value: p.cost_cents != null ? (p.cost_cents / 100).toFixed(2) : "" },
      { name: "ingredients", label: "Ingredients, comma separated", value: (p.ingredients || []).join(", ") },
      { name: "allergens", label: "Allergens, comma separated", value: (p.allergens || []).join(", ") },
      { name: "description", label: "Description on the site", type: "textarea", value: p.description },
      { name: "needs_licensed_kitchen", label: "Only made in the licensed kitchen", type: "checkbox", value: p.needs_licensed_kitchen },
      { name: "active", label: "Show on the site", type: "checkbox", value: p.active }]);
    if (v) act(() => api("/api/product", { id: p.id, ...v, ingredients: v.ingredients.split(",").map((s) => s.trim()).filter(Boolean), allergens: v.allergens.split(",").map((s) => s.trim()).filter(Boolean) }), "Saved");
  };
}

// ── Money ───────────────────────────────────────────────────────────────────
async function viewMoney() {
  const m = await api("/api/money" + (S.release ? "?release=" + S.release : ""));
  if (!m.release) return `<div class="empty"><h1>Money</h1><p>No release yet.</p></div>`;
  return `<h1>Money, week of ${esc(m.release.week_of)}</h1>
  <div class="figures" style="margin-top:16px">
    <div><b>${money(m.collected_cents)}</b><span>collected</span></div>
    <div><b>${money(m.outstanding_cents)}</b><span>still to collect at pickup</span></div>
    <div><b>${money(m.booked_cents)}</b><span>booked</span></div>
    <div><b>${money(m.gross_margin_cents)}</b><span>after ingredients and packaging</span></div>
  </div>
  <p class="muted">${m.orders} orders, ${m.picked_up} picked up, ${m.no_shows} didn't come, ${m.cancelled} cancelled. By method: ${Object.entries(m.by_method).map(([k, v]) => `${esc(k)} ${money(v)}`).join(", ") || "nothing yet"}.</p>
  <h2>Every payment and refund</h2>
  ${m.transactions.length ? `<table><thead><tr><th>When</th><th>Kind</th><th>How</th><th class="num">Amount</th><th>Note</th></tr></thead><tbody>${m.transactions.map((t) => `<tr><td>${esc(day(t.created_at))} ${esc(time(t.created_at))}</td><td>${esc(t.kind)}</td><td>${esc(t.method)}</td><td class="num">${money(t.amount_cents)}</td><td>${esc(t.note || "")}</td></tr>`).join("")}</tbody></table>` : `<p class="muted">None yet.</p>`}
  <p class="muted">Payments are kept as entries that are never edited; a mistake is fixed with a refund or an adjustment, so the record always adds up.</p>`;
}

// ── Site text ───────────────────────────────────────────────────────────────
// The site reads these keys in these shapes (web/src/lib/supa.ts, web/supabase-seed.sql).
async function viewContent() {
  const c = Object.fromEntries((await api("/api/content")).content.map((x) => [x.key, x.body]));
  const mode = (c["site.mode"] || {}).mode === "waitlist" ? "waitlist" : "store";
  const story = ((c["site.story"] || {}).paragraphs || []).join("\n\n");
  const hist = (Array.isArray(c["site.history"]) ? c["site.history"] : []).map((h) => [h.date, h.title, h.text].join(" | ")).join("\n");
  return `<h1>Site text</h1><p class="muted">What the website says. Changes go to the site on the next sync.</p>
  <h2>Selling or waitlist</h2><div class="row"><select id="sitemode"><option value="waitlist" ${mode === "waitlist" ? "selected" : ""}>Waitlist: nothing for sale, people join the list</option><option value="store" ${mode === "store" ? "selected" : ""}>Store: this week's release is for sale</option></select><button class="btn" data-save="mode">Save</button></div>
  <h2>Pickup note</h2><label class="f"><span>Shown on the site; never the street address</span><input type="text" id="pickup" value="${esc((c["site.pickup"] || {}).text || "")}"></label><button class="btn" data-save="pickup" style="margin-top:8px">Save pickup note</button>
  <h2>How we bake</h2><label class="f"><span>Paragraphs, with a blank line between them</span><textarea id="story" rows="8">${esc(story)}</textarea></label><button class="btn" data-save="story" style="margin-top:8px">Save story</button>
  <h2>History</h2><label class="f"><span>One line each: date | title | text</span><textarea id="history" rows="6">${esc(hist)}</textarea></label><button class="btn" data-save="history" style="margin-top:8px">Save history</button>`;
}
function bindContent() {
  $("#main").onclick = (e) => {
    const w = e.target.dataset.save; if (!w) return;
    const put = (key, body) => act(() => api("/api/content", { key, body }), "Saved");
    if (w === "mode") {
      const to = $("#sitemode").value;
      if (to === "store") return ask("Open the store?", [{ html: "<p>This week's release goes on sale on the site. The business plan keeps sales off until the home processor registration is approved.</p>" }], "Open the store").then((ok) => ok ? put("site.mode", { mode: "store" }) : render());
      return put("site.mode", { mode: "waitlist" });
    }
    if (w === "pickup") return put("site.pickup", { text: $("#pickup").value.trim() });
    if (w === "story") return put("site.story", { paragraphs: $("#story").value.split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean) });
    if (w === "history") return put("site.history", $("#history").value.split("\n").map((l) => l.split("|").map((x) => x.trim())).filter((x) => x[0] && x[1]).map(([date, title, ...rest]) => ({ date, title, text: rest.join(" | ") })));
  };
}

// ── Sync and settings ───────────────────────────────────────────────────────
async function viewSync() {
  const st = S.state, sy = st.sync, cf = await api("/api/conflicts"), lg = await api("/api/log?limit=60");
  const line = (x, name) => x ? `<p><b>${name}:</b> ${esc(x.msg)} <span class="muted">${esc(day(x.at))} ${esc(time(x.at))}</span></p>` : `<p><b>${name}:</b> <span class="muted">not run yet</span></p>`;
  return `<div class="row spread"><h1>Sync</h1><button class="btn go" id="syncnow" ${st.demo ? "disabled" : ""}>Sync now</button></div>
  ${st.demo ? `<div class="note">This window holds sample data. Nothing in it syncs. Close it and open Brownstone Kitchen normally to work with the real store.</div>` : ""}
  ${line(sy.store, "Website store")}${line(sy.jarvis, "Jarvis")}
  <p class="muted">${sy.pending} changes waiting to send. Log ${sy.log_intact ? "checks out end to end" : "has a broken link: tell Claude"}.</p>
  ${cf.conflicts.length ? `<h2>Changed in two places</h2><p class="muted">The site's version was kept. Yours is shown so you can put it back if it was right.</p>
    <table><tbody>${cf.conflicts.map((c) => `<tr><td>${esc(c.tbl)}</td><td><code>${esc(JSON.stringify(c.local))}</code></td><td><button class="btn" data-seen="${c.seq}">Done</button></td></tr>`).join("")}</tbody></table>` : ""}
  <h2>Which kitchen</h2>
  <div class="row"><select id="phase" aria-label="Which kitchen"><option value="apartment" ${st.phase === "apartment" ? "selected" : ""}>Phase 1: home line only</option><option value="shared" ${st.phase === "shared" ? "selected" : ""}>Phase 2 on: home line and commercial kitchen line</option></select></div>
  <p class="muted">${st.phase === "shared" ? "Commercial-kitchen products can go on a release and show on the site." : "Products marked for the commercial kitchen stay off releases and off the site. Switch when the commercial kitchen starts producing."}</p>
  <h2>Store sign-in</h2>
  ${sy.signed_in ? `<p>Signed in. <button class="btn" id="signout">Sign out</button></p>` : `<div class="row"><input type="email" id="em" placeholder="Staff email" value="${esc(st.settings.staff_email || "")}" aria-label="Staff email"><input type="password" id="pw" placeholder="Password" aria-label="Password"><input type="text" id="mfa" inputmode="numeric" autocomplete="one-time-code" maxlength="8" placeholder="6-digit code" aria-label="Code from your authenticator app"><button class="btn go" id="signin">Sign in</button></div><p class="muted">The password is used once to sign in and is never saved. The code comes from the authenticator app you set up on the website's Kitchen page.</p>`}
  <h2>Settings</h2>
  <div class="grid2">
    <label class="f"><span>Store address</span><input type="url" id="s_url" value="${esc(st.settings.supabase_url || "")}" placeholder="https://….supabase.co"></label>
    <label class="f"><span>Store public key ${st.store_key_set ? "(set)" : ""}</span><input type="text" id="s_key" placeholder="${st.store_key_set ? "leave empty to keep" : "anon key"}"></label>
    <label class="f"><span>Jarvis address</span><input type="url" id="s_jv" value="${esc(st.settings.jarvis_url || "")}"></label>
    <label class="f"><span>Sync every (minutes)</span><input type="number" id="s_min" min="1" value="${esc(st.settings.sync_minutes)}"></label>
  </div><button class="btn" id="savesettings" style="margin-top:10px">Save settings</button>
  <h2>Activity log</h2><table class="log"><tbody>${lg.log.map((r) => `<tr><td>${esc(day(r.at))} ${esc(time(r.at))}</td><td>${esc(r.actor)}</td><td>${esc(r.action)}</td><td>${esc(r.entity)}</td></tr>`).join("")}</tbody></table>`;
}
function bindSync() {
  $("#main").onchange = async (e) => {
    if (e.target.id !== "phase") return;
    const to = e.target.value;
    if (to === "shared" && !(await ask("Switch to the shared licensed kitchen?", [{ html: `<p>Pasta and pickles become orderable on the site. New York's home processor registration ends the day the 20-C license issues, so do this only once it has.</p>` }], "Switch kitchen"))) return render();
    act(() => api("/api/phase", { phase: to }), "Kitchen set");
  };
  $("#main").onclick = (e) => {
    const t = e.target;
    if (t.id === "syncnow") return act(() => api("/api/sync/run", {}), "Synced");
    if (t.dataset.seen) return act(() => api("/api/conflicts/seen", { seq: +t.dataset.seen }));
    if (t.id === "signin") return act(() => api("/api/signin", { email: $("#em").value, password: $("#pw").value, code: $("#mfa").value }), "Signed in");
    if (t.id === "signout") return act(() => api("/api/signout", {}), "Signed out");
    if (t.id === "savesettings") {
      const b = { supabase_url: $("#s_url").value, jarvis_url: $("#s_jv").value, sync_minutes: +$("#s_min").value };
      if ($("#s_key").value) b.supabase_anon_key = $("#s_key").value;
      return act(() => api("/api/settings", b), "Settings saved");
    }
  };
}

// ── frame ───────────────────────────────────────────────────────────────────
// The trace report is markdown (it files and prints as is); on screen it is drawn as headings, lists and tables.
function mdHtml(md) {
  const inl = (t) => esc(t).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");
  const L = md.split("\n"); let h = "", i = 0;
  while (i < L.length) {
    const l = L[i];
    if (l.startsWith("# ")) h += `<h2 class="serif">${inl(l.slice(2))}</h2>`;
    else if (l.startsWith("## ")) h += `<h3>${inl(l.slice(3))}</h3>`;
    else if (l.startsWith("|")) {
      const rows = []; while (i < L.length && L[i].startsWith("|")) rows.push(L[i++].slice(1, -1).split("|").map((c) => c.trim()));
      h += `<table><thead><tr>${rows[0].map((c) => `<th>${inl(c)}</th>`).join("")}</tr></thead><tbody>${rows.slice(2).map((r) => `<tr>${r.map((c) => `<td>${inl(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`; continue;
    } else if (/^(- |\d+\. )/.test(l)) {
      const ol = /^\d/.test(l), items = []; while (i < L.length && /^(- |\d+\. )/.test(L[i])) items.push(L[i++].replace(/^(- |\d+\. )/, ""));
      h += `<${ol ? "ol" : "ul"}>${items.map((x) => `<li>${inl(x)}</li>`).join("")}</${ol ? "ol" : "ul"}>`; continue;
    } else if (l.trim()) h += `<p>${inl(l)}</p>`;
    i++;
  }
  return h;
}
// ── Lots and trace ───────────────────────────────────────────────────────────
const LOT_KIND = { ingredient: "Ingredient", packaging: "Packaging", label: "Label", grown: "Home-grown", other: "Other" };
const CHECKS = { lots: "Lots recorded", label: "Label right", allergens: "Allergens match", records: "Bake record done" };
const tag = (s) => `<span class="tag ${esc(s)}">${esc(String(s).replace("_", " "))}</span>`;
async function viewLots() {
  const rel = S.state.release;
  const [lots, batches, inc, prods] = await Promise.all([api("/api/lots"), api("/api/batches" + (rel ? "?release=" + rel.id : "")), api("/api/incidents?status=open"), api("/api/products")]);
  S.lots = lots.lots; S.batches = batches.batches; S.prods = prods.products.filter((p) => p.active);
  const usable = S.lots.filter((l) => l.status === "accepted");
  return `<h1>Lots and trace</h1><p class="muted">Every item that comes in gets a lot. Every bake is a batch made from lots. A batch on hold stops its orders at the pickup table.</p>
  <div class="tracebar"><input id="tracecode" placeholder="Trace any code: our lot, a supplier's lot number, a batch or an order" value="${esc(S.tracecode || "")}"><button class="btn go" data-act="trace">Trace</button></div>
  ${S.report ? `<div class="row" style="margin-bottom:8px"><button class="btn" data-act="copyreport">Copy report</button><button class="btn" data-act="closereport">Close</button></div><div class="report" id="report" tabindex="0">${mdHtml(S.report)}</div>` : ""}
  ${inc.incidents.length ? `<h2>Open complaints</h2><table><tbody>${inc.incidents.map((i) => `<tr class="click" data-inc="${i.id}"><td>${esc(i.code)}</td><td>${esc(i.batch_code || "no batch")}</td><td>${esc(i.description.slice(0, 90))}</td><td>${i.illness ? tag("recalled").replace("recalled<", "illness reported<") : ""}</td></tr>`).join("")}</tbody></table>` : ""}
  <h2>This week's batches</h2>
  ${S.batches.length ? `<table><thead><tr><th>Batch</th><th>Product</th><th>Made</th><th>Lots</th><th>Checks</th><th></th><th></th></tr></thead><tbody>${S.batches.map((b) => `<tr>
    <td>${esc(b.code)}<div class="muted">${esc(b.made_on)}${b.site ? ", " + esc(b.site) : ""}</div></td><td><span class="pname">${esc(b.product)}</span>${b.hold_reason && b.status !== "released" ? `<span class="lic">${esc(b.hold_reason)}</span>` : ""}${b.undeclared_allergens.length ? `<span class="lic">Lot allergen not on the product: ${esc(b.undeclared_allergens.join(", "))}</span>` : ""}</td>
    <td>${b.qty_made}<div class="muted">${b.qty_wasted} wasted, ${b.qty_donated} given</div></td>
    <td>${b.lots.map((u) => `<div>${esc(u.item)} <span class="muted">${esc(u.code)}, ${u.qty_used} ${esc(u.unit)}</span></div>`).join("") || `<span class="muted">none yet</span>`}</td>
    <td class="checks">${Object.entries(CHECKS).map(([k, l]) => `<label><input type="checkbox" data-check="${k}" data-bid="${b.id}" ${(b.checks || {})[k] ? "checked" : ""} ${b.status === "recalled" ? "disabled" : ""}> ${l}</label>`).join("")}</td>
    <td>${tag(b.status)}</td>
    <td><div class="row">${b.status !== "recalled" && b.status !== "rejected" ? `<button class="btn" data-act="uselot" data-bid="${b.id}">Add lot</button><button class="btn" data-act="counts" data-bid="${b.id}">Counts</button>` : ""}${b.status === "hold" ? `<button class="btn go" data-act="release" data-bid="${b.id}" ${b.can_release ? "" : "disabled"}>Release</button>` : ""}${b.status === "released" ? `<button class="btn" data-act="hold" data-bid="${b.id}">Hold</button>` : ""}<button class="btn" data-act="tracebatch" data-code="${esc(b.code)}">Trace</button>${b.status !== "recalled" ? `<button class="btn" data-act="recallbatch" data-bid="${b.id}">Recall</button>` : ""}</div></td></tr>`).join("")}</tbody></table>` : `<p class="muted">No batch recorded for this week yet.</p>`}
  <div class="row" style="margin-top:10px"><button class="btn go" data-act="newbatch">Start a batch</button><button class="btn" data-act="incident">Log a complaint</button></div>
  <h2>Lots on hand</h2>
  <div class="row" style="margin-bottom:8px"><button class="btn go" data-act="receive">Receive a delivery</button><button class="btn" data-act="harvest">Log a harvest</button></div>
  ${S.lots.length ? `<table><thead><tr><th>Our lot</th><th>Item</th><th>From</th><th>Received</th><th>Best by</th><th>Left</th><th></th><th></th></tr></thead><tbody>${S.lots.map((l) => `<tr>
    <td>${esc(l.code)}</td><td><span class="pname">${esc(l.item)}</span><span class="muted"> ${esc(LOT_KIND[l.kind] || l.kind)}</span></td>
    <td>${esc(l.supplier)}<div class="muted">${esc(l.supplier_lot || "no supplier lot")}</div></td><td>${esc(l.received_on)}</td><td>${esc(l.best_by || "")}</td>
    <td>${l.qty_left} ${esc(l.unit)}<div class="muted">in ${l.batches} batch${l.batches === 1 ? "" : "es"}</div></td><td>${tag(l.status)}</td>
    <td><div class="row"><button class="btn" data-act="tracebatch" data-code="${esc(l.code)}">Trace</button>${l.status !== "recalled" ? `<button class="btn" data-act="lotstatus" data-lid="${l.id}">Status</button><button class="btn" data-act="recalllot" data-lid="${l.id}">Recall</button>` : ""}</div></td></tr>`).join("")}</tbody></table>` : `<p class="muted">Nothing received yet. Start with this week's flour, salt, bags and labels.</p>`}`;
}
function bindLots() {
  const m = $("#main"), rel = S.state.release;
  const lotForm = (grown) => [
    { name: "lot_item", label: grown ? "What was harvested" : "Item", placeholder: grown ? "Rosemary" : "Bread flour" },
    ...(grown ? [] : [{ name: "kind", label: "Kind", type: "select", value: "ingredient", options: Object.entries(LOT_KIND).filter(([k]) => k !== "grown") },
      { name: "supplier", label: "Supplier" }, { name: "supplier_lot", label: "Lot or date code on the package" }]),
    { name: "received_on", label: grown ? "Harvest date" : "Received on", type: "date", value: new Date().toLocaleDateString("en-CA", { timeZone: NY }) },
    { name: "best_by", label: "Best by (if printed)", type: "date" },
    { name: "qty", label: "Quantity", type: "number", step: "0.001", value: "" }, { name: "unit", label: "Unit", value: grown ? "g" : "kg" },
    { name: "allergens", label: "Allergens it carries (commas)", placeholder: "wheat, sesame" },
    { name: "condition_ok", label: grown ? "Clean, dry and sound" : "Package intact, right item, right temperature", type: "checkbox", value: true },
    { name: "note", label: "Note" }];
  const saveLot = (v, grown) => api("/api/lot", { ...v, item: v.lot_item, kind: grown ? "grown" : v.kind, best_by: v.best_by || null, allergens: v.allergens.split(",").map((x) => x.trim()).filter(Boolean) });
  m.onkeydown = (e) => { if (e.target.id === "tracecode" && e.key === "Enter") m.querySelector('[data-act="trace"]').click(); };
  m.onchange = (e) => {
    const c = e.target.dataset.check; if (!c) return;
    const b = S.batches.find((x) => x.id === e.target.dataset.bid);
    act(() => api("/api/batch", { id: b.id, checks: { ...(b.checks || {}), [c]: e.target.checked } }));
  };
  m.onclick = async (e) => {
    const inc = e.target.closest("tr[data-inc]");
    if (inc && !e.target.closest("button")) {
      const v = await ask("Close this complaint", [{ name: "action", label: "What was done", type: "textarea" }], "Close complaint");
      if (v) act(() => api("/api/incident", { id: inc.dataset.inc, description: "x", action: v.action, status: "closed" }), "Closed");
      return;
    }
    const b = e.target.closest("button[data-act]"); if (!b) return;
    const a = b.dataset.act, bid = b.dataset.bid, lid = b.dataset.lid;
    if (a === "trace" || a === "tracebatch") {
      const code = a === "trace" ? $("#tracecode").value.trim() : b.dataset.code;
      if (!code) return toast("Type a code first", true);
      try { const r = await api("/api/trace/report?code=" + encodeURIComponent(code)); S.report = r.markdown; S.tracecode = code; await render(); $("#report").focus(); }
      catch (err) { toast(err.message, true); }
    }
    if (a === "closereport") { S.report = null; render(); }
    if (a === "copyreport") { try { await navigator.clipboard.writeText(S.report); toast("Report copied"); } catch { toast("Select the report and copy it", true); } }
    if (a === "receive" || a === "harvest") { const g = a === "harvest"; const v = await ask(g ? "Log a harvest" : "Receive a delivery", lotForm(g), "Save lot"); if (v) act(() => saveLot(v, g), "Lot saved"); }
    if (a === "lotstatus") { const v = await ask("Lot status", [{ name: "status", label: "Status", type: "select", options: [["accepted", "Accepted"], ["quarantine", "Quarantine (do not use yet)"], ["rejected", "Rejected (holds its batches)"], ["used_up", "Used up"]] }]); if (v) act(() => api("/api/lot/status", { id: lid, status: v.status }), "Saved"); }
    if (a === "newbatch") {
      if (!S.prods.length) return toast("Add a product first", true);
      const v = await ask("Start a batch", [{ name: "product_id", label: "Product", type: "select", options: S.prods.map((p) => [p.id, p.name]) },
        { name: "made_on", label: "Made on", type: "date", value: new Date().toLocaleDateString("en-CA", { timeZone: NY }) }, { name: "qty_made", label: "How many made", type: "number", value: "" }, { name: "site", label: "Kitchen", value: "Commercial kitchen" }], "Start batch");
      if (v) act(() => api("/api/batch", { ...v, release_id: rel ? rel.id : null }), "Batch started, on hold until released");
    }
    if (a === "uselot") {
      const ok = S.lots.filter((l) => l.status === "accepted");
      if (!ok.length) return toast("Receive a lot first", true);
      const v = await ask("Add a lot to this batch", [{ name: "lot_id", label: "Lot", type: "select", options: ok.map((l) => [l.id, `${l.item}, ${l.code} (${l.qty_left} ${l.unit} left)`]) }, { name: "qty_used", label: "Quantity used", type: "number", step: "0.001", value: "" }], "Add lot");
      if (v) act(() => api("/api/batch/lot", { batch_id: bid, ...v }), "Lot added");
    }
    if (a === "counts") { const x = S.batches.find((y) => y.id === bid); const v = await ask("Batch counts", [{ name: "qty_made", label: "Made", type: "number", value: x.qty_made }, { name: "qty_wasted", label: "Wasted", type: "number", value: x.qty_wasted }, { name: "qty_donated", label: "Given away", type: "number", value: x.qty_donated }, { name: "note", label: "Note", value: x.note }]); if (v) act(() => api("/api/batch", { id: bid, ...v }), "Saved"); }
    if (a === "release") act(() => api("/api/batch/release", { id: bid }), "Released: its orders can go out");
    if (a === "hold") { const v = await ask("Put this batch on hold", [{ name: "reason", label: "Why" }, { name: "status", label: "Decision", type: "select", options: [["hold", "Hold for now"], ["rejected", "Reject: not for sale"]] }], "Hold batch"); if (v) act(() => api("/api/batch/hold", { id: bid, ...v }), "Batch held"); }
    if (a === "recallbatch" || a === "recalllot") {
      const v = await ask(a === "recalllot" ? "Recall this lot and every batch it went into" : "Recall this batch", [{ html: `<p class="muted">This cannot be undone. Its orders stop at the pickup table and you get the contact list.</p>` }, { name: "reason", label: "Reason" }], "Recall");
      if (!v) return;
      try { const kind = a === "recalllot" ? "lot" : "batch", id = lid || bid; await api("/api/recall", { kind, id, reason: v.reason });
        const code = (kind === "lot" ? S.lots.find((l) => l.id === id) : S.batches.find((x) => x.id === id)).code;
        S.report = (await api("/api/trace/report?code=" + encodeURIComponent(code) + "&reason=" + encodeURIComponent(v.reason))).markdown; S.tracecode = code; toast("Recalled. The report is open."); await render(); $("#report").focus(); }
      catch (err) { toast(err.message, true); }
    }
    if (a === "incident") {
      const v = await ask("Log a complaint", [{ name: "batch_id", label: "Batch", type: "select", options: [["", "Not known"], ...S.batches.map((x) => [x.id, `${x.product}, ${x.code}`])] }, { name: "description", label: "What the customer said", type: "textarea" }, { name: "illness", label: "Illness or injury is reported (puts the batch on hold)", type: "checkbox" }], "Log complaint");
      if (v) act(() => api("/api/incident", { ...v, batch_id: v.batch_id || null }), "Complaint logged");
    }
  };
}
const VIEWS = { board: [viewBoard, bindBoard], pickup: [viewPickup, bindOrders], orders: [viewOrders, bindOrders], customers: [viewCustomers, bindCustomers],
  products: [viewProducts, bindProducts], money: [viewMoney, () => {}], lots: [viewLots, bindLots], content: [viewContent, bindContent], sync: [viewSync, bindSync] };
async function render() {
  try {
    S.state = await api("/api/state");
    const sy = S.state.sync;
    const dot = $("#syncdot");
    dot.className = "dot " + (S.state.demo || !sy.store_configured ? "off" : sy.store && sy.store.ok === false ? "bad" : sy.store && sy.store.ok ? "ok" : "");
    $("#synctext").textContent = S.state.demo ? "Sample data" : sy.pending ? `${sy.pending} to send` : "Sync";
    const [v, b] = VIEWS[S.view];
    const m = $("#main");
    m.innerHTML = await v();
    m.onclick = m.onchange = m.oninput = m.onkeydown = null;
    b();
  } catch (e) { $("#main").innerHTML = `<div class="empty"><h1>Something went wrong</h1><p>${esc(e.message)}</p></div>`; }
}
document.querySelectorAll(".rail button").forEach((b) => (b.onclick = () => {
  document.querySelectorAll(".rail button").forEach((x) => x.classList.toggle("on", x === b));
  S.view = b.dataset.view; render(); $("#main").focus();
}));
render();
setInterval(() => { if (!$("#dlg").open && document.visibilityState === "visible" && !document.activeElement.matches("input,textarea,select")) render(); }, 60000);
