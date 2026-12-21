# Brownstone Kitchen

Logan's small-batch bakery: sourdough, artisan breads and crackers from a New York apartment kitchen, then pasta and
pickles once it moves to a shared licensed kitchen. Limited weekly releases, pickup orders. This file tells Claude Code
how the project is laid out, how to run and test each part, and the rules that hold while editing it.

## Layout

| Folder | What it is | Stack |
|---|---|---|
| `web/` | Website and store: this week's release, bag and reserve a pickup window, accounts, order tracking, history, Kitchen pages for staff | React 18, TypeScript, Vite, Supabase JS |
| `supabase/` | The store everyone shares: schema, row-level security, order rules, tests | Postgres (Supabase) |
| `apps/desktop/` | Windows kitchen app: release board, pickup, orders, customers, products, money, site text, sync | Python 3 standard library, pywebview, PyInstaller |
| `analytics/` | Cookieless visit counts, sign-ups by neighbourhood and source, release and email results, social numbers, an hourly totals-only feed, a dashboard and the daily report's prompt. Its migration runs after `supabase/`; see `analytics/README.md` | Postgres, Supabase edge functions (Deno), static HTML |
| `docs/` | Data contract, deployment steps, startup protocol mapping, business plan copy | Markdown |
| `.github/workflows/checks.yml` | Desktop tests on Ubuntu and Windows, store tests, Windows build artifact. No deploy step | GitHub Actions |

In the package zip the same tree sits under `repo/`, next to `docs/` (business plans as PDF, Word and Markdown),
`media/` (generated images and video), `jarvis/` (the Jarvis project files) and `web/` as the website thread left it.

## How the parts fit

```
 customers ── web (static site) ──┐
                                  ├── Supabase store (master copy: bk_* tables, RLS, bk_place_order)
 Logan ── Windows kitchen app ────┘        │
            │  local SQLite copy, outbox,  │
            │  hash-chained log            │
            └── Jarvis (CRM project brownstone-kitchen; Document Control
                 folder projects/Brownstone Kitchen/Releases)
```

- The store is the master copy. The app signs in as staff with a normal account (never a service key) and the store
  wins a clash; the app shows clashes on its Sync page.
- Jarvis sync from the app: products, customers as contacts and paid orders as won deals go to the CRM; each closed
  week is filed once to Document Control with totals only, never names, phone numbers or emails.

## Data model (supabase/migrations/20261215110000_brownstone_core.sql)

- `bk_profiles` (role customer, staff or owner; customers can't change their own role), `bk_products`
  (`needs_licensed_kitchen` for pasta and pickles), `bk_releases` (one live release a week; `week_of` is a Monday; no items-per-order limit since 2026-12-18),
  `bk_release_items` (quantity, price; no per-person limit since 2026-12-18), `bk_pickup_slots` (capacity), `bk_orders` (codes like
  `BK-2612-0001`), `bk_order_items`, `bk_transactions` (insert only), `bk_events` (activity log the app syncs from),
  `bk_content` (site text and settings), `bk_product_costs` (staff only), `bk_notices` + `bk_notice_reads` (notes from the
  baker on the member profile page; staff write, members read their own), `bk_newsletters` (the newsletter; see
  `web/docs/NEWSLETTER.md`, including the Claude Duet handoff brief), storage bucket `bk-media`.
- Orders go only through `bk_place_order` (checks stock, slot capacity, open window, the kitchen switch).
  `bk_cancel_my_order` always refuses since 2026-12-18 (no cancellations); staff cancel.
- Settings in `bk_content`: `kitchen.phase` = `{"phase":"apartment"}` or `{"phase":"shared"}`; `site.mode` =
  `{"mode":"store"}` or `{"mode":"waitlist"}` (store unless Logan switches it).
- Release defaults follow the business plan: orders open Sunday 7 PM, close Tuesday 10 PM New York time; pickup
  Friday 4:00 to 5:30 and 5:30 to 7:00 PM, Saturday 10:00 to 11:30 AM and 11:30 AM to 1:00 PM, 10 orders each.

Full field list: `docs/data-contract.md`.

## Run, test, build

```bash
# Store: a throwaway local Postgres runs the schema and 11 checks (needs postgres installed)
supabase/tests/run_local.sh

# Windows kitchen app (Python 3.11+)
python -m unittest discover -s apps/desktop/tests -v
python -m brownstone demo        # from apps/desktop: opens with sample data
python -m brownstone selftest
# Windows build: apps/desktop/packaging/build-windows.ps1 (tests, PyInstaller, then the exe's selftest)

# Analytics
node --test analytics/tests/functions.test.ts
(cd analytics/supabase/tests && bash run_local.sh ../../../supabase)   # 9 checks, as a non-root user

# Website
cd web && npm ci
npm run dev                      # preview mode, data stays in the browser
npm run build                    # production build in dist/
```

The website's README points to the schema at `../shared/supabase`; in this repository it is `../supabase`. The site copy names Harlem as the neighbourhood (front page, story, footer); Logan confirmed pickup stays in Harlem on 2026-12-16.

## Deploy (each step is Logan's; nothing is created yet)

From `web/docs/DEPLOY.md`: create the Supabase project and run the migration then `web/supabase-seed.sql`; set the
site URL and redirect URLs; set an SMTP sender before real customers sign up (the built-in sender only reaches the
Supabase team); make Logan's owner account (`update bk_profiles set role = 'owner' where email = ...`); host the
static site (blueprint `web/render.yaml`) with `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` only; point the
domain. Still to build: the order confirmation email
with the pickup address is built but not deployed: `web/supabase/functions/bk-order-email/` (sends reserved, ready and cancelled emails through Resend) and `web/supabase/order-email-trigger.sql` (runs after the shared migration; does nothing until its two Vault secrets exist; the pickup address lives only in the function's secrets). `web/scripts/go-live.sh` walks the go-live steps and `web/scripts/check-live.mjs` checks a live site; see `web/docs/GO-LIVE.md`. Card prepay through Stripe, the card reader at pickup and refunds are built and off (`web/docs/STRIPE.md`). Still to build: product photos.

## Media

`media/` holds what could be saved here. Three originals (the 2K flat lay, the crumb photo and the 5-second table
video) are this project's own Artlist generations; `node media/download-originals.mjs` from `web/` saves them on a
computer with normal internet access. No image source addresses are kept, and no photo or video from another site
is used.

## Rules while editing

- Pull requests stay drafts. Ask Logan before merging anything and before changing a repository's visibility or
  settings. The repository is public (since 2026-12-15): never commit a key, password or customer detail.
- Nothing deploys or goes public without Logan's yes.
- Log the work in Jarvis with Document Control and ML (procedure P143, Action Log 72w; Duet records with
  `tools/duet_log.py`, dataset `tools/brownstone_kitchen_dataset.py`).
- Don't use the Fable model for subagents or delegated work.
- No keys or passwords in files; the app reads them from its own settings on Logan's computer. One exception, Logan's
  pick on 2026-12-18: the live database's address and its public (publishable) key sit in `.github/workflows/pages.yml`,
  so the public site builds as the real store. Never a secret or service key.
- No customer details in logs, ML rows or Jarvis filings.

## Waitlist, pre-orders and their history (Logan 2026-12-18 to 2026-12-21)

- Waitlist = `bk_profiles.email_opt_in` + `waitlist_at` (place in line); `consent_source` says whether the opt-in came from
  the site, a pre-order or the kitchen. Pre-orders = `bk_preorders` through `bk_set_preorder` (keeps the price it was set
  at, `price_cents`). Every change is logged in `bk_preorder_events` (analytics migration 20261221090000).
- The kitchen's Waiting list page (`views/Waitinglist.tsx`, `bk_waitlist_board`) lists the line, then anyone who left it
  still holding a pre-order. Its **Pre-order history** button shows every change (`bk_preorder_history`), a CSV download
  and **Send to Jarvis** (`bk_request_jarvis_filing`): the desktop app files the history to Jarvis Document Control
  (`projects/Brownstone Kitchen/Pre-orders`, members as codes, `bk_preorder_export`) on its next sync and once a day.
- The daily report: `analytics/waitlist-report/` (`bk_waitlist_report_json`), Markdown, Word and PDF.
- Kitchen alerts (Logan 2026-12-21): `web/supabase/staff-alert-trigger.sql` sends ids only through pg_net to the
  `bk-staff-alert` function, which emails `BK_ALERT_TO` (a function secret; the inbox address stays out of this public
  repo) on each new waitlist join and each item added to a pre-order. Installed by `scripts/go-live.sh alerts`; tests in
  `web/supabase/tests/run_alert_test.sh` and `_shared/staff-alert.test.ts`.
- Nothing yet turns a pre-order into an order when a release opens; that waits on Logan's pick.

## Phased start across two kitchens (business plan: docs/plans/business-plan-2026-12-15.md)

Logan 2026-12-15: no go-live gates; a multi-phase start "using both a home kitchen for specific items and commercial
for others", with a compliant soft rollout. Selling is on from the start (`site.mode` = `store`).

- Every product has one kitchen. `needs_licensed_kitchen` = false is the home line (plain breads, crackers, dry kits and
  blends; store-bought dried herbs only, nothing fresh, chilled, jarred, with vegetables, cheese or chocolate). True is the
  commercial kitchen line (home-grown herb breads and crackers, fresh pasta, pickles).
- `kitchen.phase` is the phase switch, Logan's alone: `apartment` = Phase 1, home line only (the seed's starting value);
  `shared` = Phase 2 on, both lines. While it is `apartment` the commercial line is hidden from customers and refused at
  checkout, so nothing is advertised or sold before its kitchen is producing. A missing key means `shared`.
- Don't move a product to the home line, or add a fresh ingredient to a home recipe, without checking the plan's
  "Which kitchen makes what" table. Don't put the reasons on the public site: the site just lists what is on sale.
- The pickup street address never goes in the code. It goes in the order confirmation only.
- Category `pantry` holds kits and blends.

## Lot tracing (supabase/migrations/20261215130000_brownstone_lots.sql, apps/desktop/brownstone/trace.py)

- `bk_lots`: every item received or harvested (ingredient, packaging, label, home-grown), our lot code and the supplier's.
- `bk_batches` + `bk_batch_lots`: every bake, the lots in it, counts, four checks, hold / released / rejected / recalled.
- `bk_incidents`: complaints; one reporting illness puts its batch on hold.
- An order cannot be marked ready or picked up while a batch of one of its products is held, rejected or recalled.
  A product with no batch recorded does not block.
- Trace any code (our lot, a supplier's lot number, a batch, an order) in the app's Lots and trace page; the combined
  report is `tracereport.py`. It holds customer contact details: never log it, send it to ML or file it to Jarvis.
- Staff only in the store (RLS); `bk_trace_batch(uuid)` gives the forward trace in SQL.

## Pickup days and day specials (supabase/migrations/20261215150000_brownstone_pickup_days.sql, web/src/lib/days.ts)

Logan 2026-12-15: pickup on Friday, Saturday, Sunday and Monday, with items that vary by day and day-only specials.

- The day belongs to the product: `bk_products.pickup_days` (New York time, 0 = Sunday ... 6 = Saturday; null = any day).
  Logan 2026-12-15: "a sunday sauce is only available on sunday". The seed sets Sunday sauce to Sunday, the Margherita
  pizza to Monday and the seasonal pinwheel to Saturday, so they hold in every release without anyone ticking a box. Set it on the Kitchen page's Products tab.
- `bk_release_items.pickup_days` is a per-week override; null means the product's own days. The release editor sets it.
- One order has one pickup window. Checkout offers only windows that suit every item in the bag, and the database refuses
  a line whose window is on another day (trigger `bk_check_pickup_day`; staff are not held to it).
- A release's windows are whatever its `bk_pickup_slots` rows say; "Start next week's release" copies them forward. The
  kitchen app's new-release defaults are still Friday and Saturday only, and it does not read or set `pickup_days` yet.
- Sunday and Monday window times in the browser preview are stand-ins until Logan sets them.

## Home page street scene (web/src/lib/street.ts)

Logan 2026-12-16: "instead of the lake make it a tranquil UWS street with one special bakery themed standout brownstone,
make it animated but close to life like"; also "replace the lake animation with a city scene".

- `web/src/assets/street.webp` (and `street-1280.webp` for phones) is a Blender Cycles render of a snowy Upper West Side
  brownstone block at dusk, made by `web/scripts/street-render.py` (open source `bpy`; every object is built in that file,
  nothing from another site). The bakery is the one with the green awning across the front above the parlor windows,
  its name glowing in Fraunces on the valance. Through the parlor windows you see the bakery inside: shelves of bread on an
  old brick wall, a marble counter with loaves on stands, pendant lights (no wreaths in those windows).
  The front door carries the bakery's logo in place of a wreath (Logan 2026-12-16: "remove purple wreath on door. lets
  build a logo and post it there instead"): a round plaque in the awning's green with a brass ring and the name lettered
  round it in Fraunces. Inside, the bakery from the top of the home page, front on and animated (Logan 2026-12-18: "make
  the logo an animated representation of the brownstone kitchen shown on the top of the page. remove the holiday effect for
  the logo"; then "it should be one story taller", "door closed", "make brick seperation between the upper floors"): brick
  front with two upper floors of windows, a band of brick between them and bracketed cream hoods over each, under a
  cream cornice, the green scalloped awning lettered "Brownstone Kitchen",
  the red door with its round plaque between two lanterns, two parlor windows of bread under pendant lamps, a head-on stoop
  between brownstone cheek walls, the basement shop window, a lamp post. No snow, stars, wreaths or Christmas lights. The
  windows breathe, the sign glows, the pendants sway, lanterns flicker and steam leaves the chimney; the door stays shut.
  Reduced motion gets the still. `web/scripts/logo.py` draws it (`brownstone-kitchen-logo.svg`, the lettering-free
  `brownstone-kitchen-mark.svg`, and `brownstone-kitchen-logo.css`, the animation for the inline copy, since the CSP blocks
  a `<style>` inside inline SVG); `web/scripts/logo-icons.py` rasterises the icons. `views/Logo.tsx` puts the mark beside
  the name in the header and the full logo in the footer. The plaque in `street.webp` is still the earlier logo until the
  street is rendered again. The same logo is the site's icon (Logan 2026-12-16: "use this logo as the favicon"): `web/public`
  holds favicon.ico and favicon-32.png, now a scored sourdough boule on the green and brass disc (Logan 2026-12-18 picked "the
  loaf" over the bakery for the tab; `web/src/assets/brownstone-kitchen-favicon.svg`),
  apple-touch-icon.png and the manifest icons (the full logo). Print-ready sticker sheets are kept outside the repo (`web/src/assets/brownstone-kitchen-logo.svg`; the render uses it
  at 1024 px, `web/scripts/brownstone-kitchen-logo.png`).
  Every street tree is wrapped in warm white Christmas lights, round the trunk and up each main limb, with more scattered
  through the branches (Logan: "wrapped in white Christmas lights", "Fix all the trees and do the same"). The basement shop
  window shows boules, batards, focaccia, pinwheels, baguettes and cracker bags, with two little lit trees (no blade sign). Its upper windows are dressed
  for Christmas: wreaths in three of them, a candle on every sill, swags of greens with coloured lights, a lit tree in one window.
  Logan's calls on 2026-12-16: the sign moved up from the basement awning, then became an awning with no bulbs; the basement
  awning and the sidewalk chalkboard are gone; fewer lit windows on the neighbours, and four he marked are dark (`DARK` in
  the script). Along the curb the trees stand 12 m apart with a lamp post halfway between each pair; the tree that was right
  of the bakery stands left of its stoop, where a lamp post was (Logan 2026-12-16: "switch the blue box tree with the blue box
  light post", "add a lightpost and space the tress, keep the tress exaclty as they are", "make the left aligned trees space
  properly"). Each tree keeps its shape and lights.
- `street.ts` draws the live layer over it on a canvas: falling snow (Logan: "increase slightly", then "increase snowfall", then "increase the snowfall to 800 flakes": 800 flakes), lamp and sconce glow,
  twinkling string lights, the glowing name and pendant lamps, flickering candles, twinkling coloured lights, the shop window's glow, and chimney steam. No traffic: the passing headlights and the yellow cab that rode behind them were removed (Logan 2026-12-16: "remove the taxi and headlights"; the cab's model and cut-outs are in the history at commit 0295a5d). The
  points come from the same scene (`web/src/content/street-points.json`, written by the script's `points` mode); re-run it
  whenever the camera or the bakery changes. CSS pushes in slowly toward the bakery. Reduced motion gets the still only.
  The image's `object-position` in `styles.css` must match `streetFocus` in `street.ts` (phones crop to the bakery).
- Order on the page: Logan's own photo saved as `web/src/assets/front.jpg` (or .png, .webp; `media.front`) wins; then the
  street (`media.street`); the old painted lake film (`lake.ts`, kept) shows only if the street image is missing.
- Logan 2026-12-16: the name over the picture sits on one line with a soft warm glow that rises from faint over a few seconds
  ("make this fit onto one line and make it mildly illuminated, start low").
- Logan 2026-12-16: over the picture it says only "Brownstone Kitchen" (he removed the release line, the release title,
  the ordering state, the pickup line, the story paragraph and both buttons there). The release title, now "First Bake",
  still shows elsewhere.
- Logan 2026-12-16: the header has no band. The name sits left and the links (Our kitchen, Sign in, Bag) flush right; on the
  home page it floats over the picture in light type and scrolls away. There is no This week link (the name goes home).
  The browser preview's notice sits at the bottom of the page.
- Logan 2026-12-18: the glowing name moved from over the picture into the header (23 px, same rising glow; the hero `h1` is
  screen-reader only) and the round mark beside it was removed; the page below the picture is brownstone brown with flour
  text in every device theme ("make the bottom background color brown, switch other text and graphics to work with it");
  the footer is a small darker-brown strip with a 44 px logo ("make all of this much much smaller"); snow 960 flakes
  ("increase snow flake to 120", read as 120%).
- Logan 2026-12-16: "Keep pick up as Harlem". The copy says Harlem; the picture stays an Upper West Side street.
- Logan 2026-12-15 also removed the Past releases link from the top bar (it stays in the footer).
- Logan 2026-12-18: the "When are you picking up?" day buttons above the list are gone. Each item says its pickup days
  beside its name instead, in the burnt orange the day buttons used (`pickupWords` in `web/src/views/Week.tsx`,
  `.row .pickup`): "Friday to Monday", "Sunday only", "Monday only". Don't bring the day picker back unless he asks.
- Under the front picture each item shows a rack (`Ticks` in `web/src/views/ui.tsx`): one little loaf, jar or bag for each one left on a
  wooden shelf, crumbs where one was taken, and a line that is hopeful and urgent. Logan 2026-12-15: no big ingredient-count number.
- The divider between items is a moving garland. Its themes are the divider repository, `web/src/content/dividers.tsx` (pantry,
  bake day, day in the city, kitchen garden, holiday; Logan swapped "by the lake" for the city on 2026-12-15, and a saved
  `lakeside` choice shows the city): add a theme there and it shows in the Kitchen page's Site text tab, where
  Logan picks the one in use (`bk_content` key `site.divider` = `{"theme":"pantry"}`). Every drawing is made in that file.
- A release item with 0 made is listed as "Not on the rack yet" and cannot be ordered (the Special pinwheel starts this way).
- Logan 2026-12-15: the babka is off the menu; the Saturday seasonal pinwheel (Saturday pickup only) and the Special pinwheel are
  on the commercial line with stand-in recipes and prices until he confirms them. The business plan still lists the babka.
- Logan 2026-12-15 prices: country sourdough $18, scallion chili sourdough $22 (replaces the seeded loaf; fresh scallions make it a
  commercial kitchen loaf, so it is hidden in Phase 1 and seeded off until he confirms the recipe), baguette $9 (Monday only, home
  line), olive oil focaccia $24, sea salt crackers $11, egg tagliatelle $16, Margherita pizza $28, pinwheels $7 and $9. The business
  plan copy still has the old prices and the seeded loaf.
- The bake list is a menu (Logan 2026-12-16 turned down the 3D product renders, "these are terrible", then the flat-lay crops
  and line drawings that came back, "110% worse ... make everything top tier bakery status"). Items sit under a centred
  heading and line for each kind (`menuSections` in `seed.ts`: Sourdough, Breads and bakes, Crackers, Pantry, Pasta and sauce,
  Pickles), with a hairline between items and the garland between sections. A product shows a picture only when it has a real
  photo uploaded in the Kitchen page's Products tab (`ProductPic` returns nothing otherwise; `photoCrop` is empty). Don't bring
  back renders, crops or drawings as product pictures. `web/scripts/product-render.py` stays for reference only.
- Crackers come in a range (Logan 2026-12-16: "a multitude of cracker spice ranges of the same sourdough rolled style"):
  sea salt, cracked black pepper, four seed, a seasonal one (winter: orange, fennel and pepper) on the home line
  with store-bought dried spices and seeds, plus rosemary and thyme on the commercial line (za'atar was taken off the products
  for now on 2026-12-18). The three new ones have stand-in
  recipes and prices and sit in `unconfirmedSlugs`; the plan wants each new home product added to the registration first.
- Pasta specials (Logan 2026-12-16: "offer pasta on limited release and specialty items"): lemon and black pepper tagliatelle,
  saffron pappardelle and winter squash and sage ravioli join the egg tagliatelle and sage ravioli on the commercial line, as
  small limited batches (low stock, one or two each). Fresh pasta needs the commercial kitchen (New York's home processor list
  has no pasta, and nothing kept cold is allowed), so they are hidden in Phase 1. Stand-in recipes and prices, in `unconfirmedSlugs`.
- "How pickup works" has an animated bake strip (`web/src/views/BakeLine.tsx`): three wood-fired brick ovens (laid brick,
  keystone arch, log fire, embers, firewood in the plinth) with a cast iron pot in each whose lid lifts in steam, one after
  another, while the scored loaf bakes from pale to dark (Logan 2026-12-16: "more ovens and steam and lid reveals";
  2026-12-17: "make this way better").
- Headings and serif text use Fraunces (OFL, bundled from `@fontsource-variable/fraunces`); body text stays Archivo.
- The Kitchen pages are a separate chunk that only staff download. The footer credits Mentis Veritas (mentisveritas.com).

## Paying ahead (Logan 2026-12-17: "its all pay ahead")

- Every order is paid ahead; the copy no longer says pay at pickup. The order status `pay_at_pickup` stays in the schema and
  now reads "Not paid yet". The order page shows the total with a Cash App button (amount filled in) and the Zelle details
  with copy buttons, asking for the order code in the note. Staff mark it paid in the Kitchen orders list (Paid by Zelle,
  Paid by Cash App, card, cash; Zelle and Cash App are `transfer` with the app in the note).
- The Zelle email or phone, the name Zelle shows and the Cash App $cashtag live in `bk_content` key `site.pay`, set on the
  Kitchen page's Site text tab, never in code. The browser preview shows example ones until they are set.
- Card payments (Logan 2026-12-17 chose Stripe on a decision card): Stripe Checkout, built and switched off until Logan makes
  his own Stripe account and follows `web/docs/STRIPE.md`. `bk-card-checkout` (customer's own sign-in, sends Stripe only the
  order id and code) and `bk-stripe-webhook` (checks Stripe's signature, then `bk_record_card_payment`, service role only,
  one row per Stripe payment id). The Kitchen page's Site text tab has "Take cards with Stripe" (`site.pay.cards`). Never
  create the account or handle its keys; they go in function secrets only.
- Swipe at pickup and every money process (Logan 2026-12-17: "draft swipe and all transaction processes"), built and off
  like Stripe online: a Stripe Terminal smart reader (S700/S710 or WisePOS E, server-driven) charges an unpaid order from
  the Kitchen Orders tab ("Card reader at pickup", `site.pay.reader`; secret `STRIPE_READER_ID`) through `bk-kitchen-pay`
  (staff with aal2 only; also card refunds and clearing the reader). Refunds: to the card through Stripe, or Zelle, Cash App,
  cash recorded with `bk_refund_order`; refunds are stored negative and every sum reads them as -abs(). The webhook also
  records `payment_intent.succeeded`, refunds, and notes disputes, failed refunds and declines in `bk_events` (entity
  `payment`); a lost dispute counts as a refund. Migration `20261217110000_brownstone_transactions.sql`. The Kitchen page's
  Money tab shows taken, given back, kept and still owed by way of paying, estimated card fees, and what needs a look.
- Logan 2026-12-17: the bake heading under the picture reads "This week's bake" (not the release title), with no squiggle
  under it, and the Sourdough section has no line. 2026-12-18: it now reads "What we have baking".
- Logan 2026-12-17 picked the pasta-making photos one by one (BKM-0001, 0008, 0010, 0012, 0013, 0014, 0019, in step
  order; `web/src/content/kitchen.ts`). Our kitchen leads with the plated dish and shows the other steps below; the home
  page's "Made the slow way" shows the first six, in two rows of three (Logan: "make this at least 6 pictures"). He then took BKM-0020 out as a duplicate. The photos are cropped toward the
  pasta with the room behind softened (Logan: "clean them up, reduce background").

## Profile and reservation page (Logan 2026-12-17: "lets connect and build out the profile and reservation page")

- Reservation page (`web/src/views/Bag.tsx`): pickup windows grouped by day, each with one mark per place (filled once
  booked) and the places left; signing in or making an account sits at the top of the page and keeps the bag; once signed
  in, an Allergies card shows the note on file, warns when it matches an item's allergens (`allergyClashes` in
  `views/Pickup.tsx`; it warns, never blocks) and edits it in place.
- Profile (`web/src/views/Account.tsx`): each coming pickup has Pay now (the order page's pay box, opened in place), Change
  pickup time, Add to my calendar and Follow this order. The order page has the same change and calendar buttons.
- Changing the time goes through `bk_change_my_slot` (migration `20261217120000_brownstone_change_pickup.sql`): own order,
  still reserved, before ordering closes, room in the window, a day that suits every item; logged in `bk_events` as
  `pickup_changed_by_customer`. After ordering closes the customer messages the kitchen.
- The calendar file names Harlem only; the street address stays in the order email.

## Waitlist (Logan 2026-12-18: "allow them to sign up but do not make the add to bag button active")

- `site.mode` = `waitlist` is what the live store runs on until Logan opens the first bake (he is holding the first release).
  People make an account and join the waitlist (`bk_profiles.email_opt_in`); nothing can be reserved.
- Home page in waitlist mode (`web/src/views/Week.tsx`): nothing over the picture; under it "Join the waitlist" with the
  join form in place (`ListCard` in `views/Account.tsx`: the form, a "Check your email" state on the live site, "Add me to
  the waitlist" for a signed-in member, "You're on the waitlist"), then "What we have baking" with every item's Add to bag
  button switched off. The header shows Join the waitlist / On the waitlist where the Bag button sits.
- The store refuses orders too: trigger `bk_orders_waitlist` (migration `20261218120000_brownstone_waitlist.sql`); staff
  can still enter one. `VITE_PREVIEW_MODE=waitlist` starts the browser preview in waitlist mode.
- Kitchen page, Site text tab: the Waitlist card counts and lists who joined (staff only) and copies their emails; the
  Newsletter tab writes to the same people. Sign-in emails go out through Resend from the brownstonekitchen.com domain.
- Confirmation link (Logan 2026-12-19, after his own link opened an empty page: "provide a verification complete page with
  a log in link"): the link in the sign-up email comes back with its sign-in details after a '#', which clashed with the
  site's own '#page' addresses. `web/src/lib/authlink.ts` reads those details once, before anything else looks at the
  address, takes them out of the address bar, signs the visitor in (`setSession` in `lib/supa.ts`) and opens `#verified`
  (`Verified` in `views/Account.tsx`): "Verification complete" with a Log in button (Go to your account when the link
  signed them in), or "That link didn't work" for a used or expired link. The email's return address carries no '#page'.
  Joining is also marked on the account (`bk_join` in the sign-up details), so confirming on another device still puts
  the person on the waitlist; the mark is cleared before it is applied, so it can never switch the email back on.
- Logan 2026-12-18, same round: the three chips under the picture are gone (one plain ordering line stays when a release
  exists), the bake heading reads "What we have baking", and the preview bake's line says "from the Brownstone Kitchen".

## Search and share cards (web/docs/SEO.md)

Logan 2026-12-18: "build out the meta and seo". `index.html` holds the home page's title, description, canonical, share
card (`public/share.jpg` from `scripts/share-image.py`) and JSON-LD (`Bakery`, New York NY only, area served Harlem, no
street address). `src/lib/seo.ts` sets the title, description and share text per # page; private pages say noindex.
`public/robots.txt` and `public/sitemap.xml` (home page and recipe cards). Search Console and a Google Business Profile
are Logan's own steps.

## Security (docs/SECURITY.md)

Logan 2026-12-16: "extremely strong security". Kitchen powers need an authenticator code: `bk_is_staff()` is true only
for a session with `aal = aal2` (switch `bk_security_settings.staff_mfa`, changed only in SQL, logged to
`bk_security_log`). Only the owner changes roles; the owner role is set in SQL only; a profile's email follows the
sign-in email. New tables: enable RLS, grant explicitly, never to `anon` unless the public truly needs it. Anything the
site loads from a new address must be added to the Content-Security-Policy in `web/render.yaml`.

## Fine print (web/src/views/Fine.tsx)

Logan 2026-12-18: "add an allergy page, privacy page and terms page, make them small and relatively hidden". `#allergies`,
`#privacy` and `#terms` are reached only from one small faint line at the very bottom of the footer, not the top menu.
The allergy table reads each product's allergens from the store (what customers can see in the current phase). The
privacy text follows `analytics/LEGAL.md`. Logan 2026-12-18: "no cancellations": the terms say every sale is final and the
order page has no Cancel button and, on his "switch it off too", `bk_cancel_my_order` always refuses (migration
`20261218100000_brownstone_no_cancellations.sql`; the browser preview refuses too). Staff can still cancel in the Kitchen. All three are starting text, not legal advice; Logan confirms the wording.
