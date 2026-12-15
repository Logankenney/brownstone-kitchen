# Brownstone Kitchen shared data contract

Owner: the repo and Windows app thread. Read-only for the plans and web threads; ask through the channel for a change.

- `supabase/migrations/20261215110000_brownstone_core.sql` is the one schema the website and the desktop app share
  (tables bk_*: profiles, products, releases, release_items, pickup_slots, orders, order_items, transactions, events, content).
- The site reads `bk_products`, `bk_releases` (status open/scheduled), `bk_release_items`, `bk_release_stock` (qty_left),
  `bk_pickup_slots` + `bk_slot_load`, and `bk_content` (about, story, history, pickup notes; keys below).
- The site places an order only with `rpc('bk_place_order', {p_release, p_slot, p_items:[{release_item_id, qty}], p_note})`
  and cancels with `rpc('bk_cancel_my_order', {p_order})`. Both need a signed-in Supabase Auth user. Errors come back as
  plain sentences safe to show the customer.
- A customer's account page reads their own `bk_profiles`, `bk_orders`, `bk_order_items`, `bk_transactions` (RLS limits rows).
- Payment default is `pay_at_pickup`; online card payment waits on Logan's yes, and records go to `bk_transactions` with
  a processor id only. (The business plan wants prepaid drops; that needs a payment processor he hasn't chosen.)
- Media go in public bucket `bk-media` (`products/<slug>/...`, `releases/<week_of>/...`, `site/...`); `image_path` holds the
  storage path. No source URLs are stored.
- `bk_content` keys the site reads, in these shapes: `site.mode` (`{"mode":"store"}` or `{"mode":"waitlist"}`; missing
  means store), `site.story`
  (`{"paragraphs":[...]}`), `site.history` (`[{"date","title","text"}]`), `site.pickup` (`{"text"}`, never the street
  address), and `kitchen.phase` (`{"phase":"apartment"}` or `{"phase":"shared"}`). The desktop app edits all five
  (Site text and Sync views); `web/supabase-seed.sql` sets their starting values.
- Kitchen switch (Dec 15, Logan: "Remove go live gates, i have a commercial space i can use"): the business works from a
  commercial kitchen, so `kitchen.phase` missing or `shared` shows and sells everything. Only if Logan sets it to
  `apartment` are products with `needs_licensed_kitchen` hidden from customers and refused by `bk_place_order`.
- Lot tracing (`20261215130000_brownstone_lots.sql`): `bk_lots`, `bk_batches`, `bk_batch_lots`, `bk_incidents`, staff
  only. The site never reads them. `bk_trace_batch(uuid)` lists the orders behind a batch for staff.
- Desktop defaults for a new release follow the plan: orders open Sunday 7 PM, close Tuesday 10 PM (New York); pickup
  Friday 4 to 7 PM and Saturday 10 AM to 1 PM in 90-minute windows of 10 orders. All editable per week.
- Local check: `bash supabase/tests/run_local.sh` (as a non-root user) runs the migrations and 9 store checks on plain Postgres.
