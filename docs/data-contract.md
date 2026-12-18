# Brownstone Kitchen shared data contract

Owner: the repo and Windows app thread. Read-only for the plans and web threads; ask through the channel for a change.

- `supabase/migrations/20261215110000_brownstone_core.sql` is the one schema the website and the desktop app share
  (tables bk_*: profiles, products, releases, release_items, pickup_slots, orders, order_items, transactions, events, content).
- The site reads `bk_products`, `bk_releases` (status open/scheduled), `bk_release_items`, `bk_release_stock` (qty_left),
  `bk_pickup_slots` + `bk_slot_load`, and `bk_content` (about, story, history, pickup notes; keys below).
- `bk_products.pickup_days` (same migration): the days of the week a product is made for (0 = Sunday ... 6 = Saturday, New York); null = any pickup day. It holds in every release; a release item's own `pickup_days` wins when set.
- `bk_release_items.pickup_days` (migration `20261215150000_brownstone_pickup_days.sql`): days of the week an item can be picked
  up, New York time, 0 = Sunday ... 6 = Saturday; null = any pickup day of the release. The site shows "Sunday pickup only" and
  offers only matching windows; the database refuses an order line whose window is on another day ("... is picked up on Sunday
  only"), staff excepted. The kitchen app does not read or set this column yet.
- The site places an order only with `rpc('bk_place_order', {p_release, p_slot, p_items:[{release_item_id, qty}], p_note})`
  and moves the pickup time with `rpc('bk_change_my_slot', {p_order, p_slot})` (own reserved order, before ordering closes, room
  in the window, a day that suits every item; event `pickup_changed_by_customer`). `bk_cancel_my_order` now always refuses: no
  cancellations since 2026-12-18; staff cancel. Both need a signed-in Supabase Auth user. Errors come back as plain sentences safe
  to show the customer.
- Waitlist mode (migration `20261218120000_brownstone_waitlist.sql`): while `bk_content` `site.mode` is `{"mode":"waitlist"}` a
  non-staff insert into `bk_orders` is refused ("ordering opens with the first bake"); `bk_waitlist_on()` says whether it is on.
  Joining the waitlist is `bk_profiles.email_opt_in = true`. Staff and the kitchen app are not held to it.
- A customer's account page reads their own `bk_profiles`, `bk_orders`, `bk_order_items`, `bk_transactions` (RLS limits rows).
- Notes from the baker (migration `20261216100000_brownstone_member_notes.sql`): `bk_notices` (`kind` release, pickup or note;
  `title`, `body`; `profile_id` null = every member, else one member) written by staff on the site's Kitchen page, Notes to
  members tab, and shown on the member's profile under "From the kitchen". `bk_notice_reads` (notice_id, profile_id) holds each
  member's read marks; a member sees and writes only their own. Nothing is emailed or texted from these. The desktop app does
  not read or write them yet.
- The newsletter (migration `20261216110000_brownstone_newsletter.sql`): `bk_newsletters` (subject, preheader, body,
  release_id, campaign, status draft/sending/sent, drafted_by kitchen/duet, sent_at, sent_count). Staff write drafts; only
  the `bk-newsletter` edge function (service role) marks one sent, and a sent issue can't change. Members read sent issues.
  `bk_newsletter_audience()` gives staff the list size. Who gets it is `bk_profiles.email_opt_in`. See `web/docs/NEWSLETTER.md`.
- Payment default is `pay_at_pickup`; online card payment waits on Logan's yes, and records go to `bk_transactions` with
  a processor id only. (The business plan wants prepaid drops; that needs a payment processor he hasn't chosen.)
- Media go in public bucket `bk-media` (`products/<slug>/...`, `releases/<week_of>/...`, `site/...`); `image_path` holds the
  storage path. No source URLs are stored.
- `bk_content` keys the site reads, in these shapes: `site.mode` (`{"mode":"store"}` or `{"mode":"waitlist"}`; missing
  means store), `site.story`
  (`{"paragraphs":[...]}`), `site.history` (`[{"date","title","text"}]`), `site.pickup` (`{"text"}`, never the street
  address), `site.divider` (`{"theme":"pantry"}`, a key of `dividerThemes` in `web/src/content/dividers.tsx`; missing or unknown
  means pantry; the website sets it, the desktop app does not read it), and `kitchen.phase` (`{"phase":"apartment"}` or `{"phase":"shared"}`). The desktop app edits all five
  (Site text and Sync views); `web/supabase-seed.sql` sets their starting values.
- Phase switch (Dec 15): `needs_licensed_kitchen` marks the commercial kitchen line; everything else is the home line.
  `kitchen.phase` = `apartment` is Phase 1 (home line only: the commercial line is hidden from customers through RLS and
  refused by `bk_place_order`); `shared` or missing is Phase 2 on (both lines). The seed starts at `apartment` with
  `site.mode` = `store`. The site should list only what the store returns, never hard-code a commercial product.
- Lot tracing (`20261215130000_brownstone_lots.sql`): `bk_lots`, `bk_batches`, `bk_batch_lots`, `bk_incidents`, staff
  only. The site never reads them. `bk_trace_batch(uuid)` lists the orders behind a batch for staff.
- Desktop defaults for a new release follow the plan: orders open Sunday 7 PM, close Tuesday 10 PM (New York); pickup
  Friday 4 to 7 PM and Saturday 10 AM to 1 PM in 90-minute windows of 10 orders. All editable per week.
- Local check: `bash supabase/tests/run_local.sh` (as a non-root user) runs the migrations and 9 store checks on plain Postgres.
