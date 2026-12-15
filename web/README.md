# Brownstone Kitchen website and store

A small, fast site for weekly bread releases with pickup orders. React 18 + TypeScript + Vite, one static build, no server of its own.
It reads and writes the shared Supabase schema in `../shared/supabase` (tables `bk_*`), the same database the Jarvis Windows app uses.

## What's in it

- **This week**: the open release, every ingredient listed for each item, a stock bar per item, quantity limits, pickup steps.
  In waitlist mode (the default until the home processor registration is approved) the front page shows "Opening soon" and a "Join the list" sign-up instead.
- **Bag and reserve**: pick a 90-minute pickup window (shows how many places are left), add a note, reserve. Payment is at pickup.
- **Accounts**: sign up, sign in, profile (name, mobile, email and text preferences, allergy note shown only to the kitchen), order history with "Order again".
- **Order tracking**: `#order-BK-2612-0001` shows Reserved → Ready for pickup → Picked up with times, payments, and Cancel until ordering closes.
- **History**: Past releases (what was made, how many went, ingredients) and a dated kitchen timeline.
- **Kitchen** (staff and owner roles only): orders and prep list, Mark ready / Picked up / Paid by card / Paid in cash / Not collected / Cancel,
  copy orders as CSV, release editor (dates, items, limits, prices, pickup windows, "Start next week's release"), product editor
  (ingredients, allergens, price, photo path, shared-kitchen-only flag), site text (waitlist or store, kitchen phase, pickup note, story, history),
  and the activity log the Jarvis app syncs from.

Updating the site each week needs no code: use the Kitchen page or the Jarvis Windows app. Both write the same tables.

## Run it

```bash
npm ci
npm run dev            # preview mode: data stays in the browser
npm run build          # production build in dist/
npm run build:single   # one self-contained dist-single/index.html for sharing a preview
```

Preview kitchen sign-in: `kitchen@brownstone.test` / `bake-demo`.

## Connect the live database

1. Apply `../shared/supabase/migrations/20261215110000_brownstone_core.sql`, then `supabase-seed.sql` (products and site text; safe to run twice).
2. Put the project URL and anon key in `.env` (see `.env.example`) or in the host's settings.
3. Make your own account on the site, then set your role in SQL: `update bk_profiles set role = 'owner' where email = '<your email>';`

**Going live: `docs/GO-LIVE.md`** (accounts to make, then `scripts/go-live.sh` step by step, plus a prompt for Claude Code). Order emails: `supabase/functions/bk-order-email`.

Full steps, including the email setting Supabase needs before customers can sign up: `docs/DEPLOY.md`. Costs: `docs/COSTS.md`. Jarvis: `docs/JARVIS_SYNC.md`.

## Legal guard rails built in

- Pasta and pickles exist as products but are flagged `needs_licensed_kitchen`; the database hides them until `kitchen.phase` is `shared`, and no page mentions them.
- The pickup street address is never in the site code. The public note says only "Harlem"; the address goes in the confirmation.
- No photos or videos from other sites are used, and no image source addresses are stored.
