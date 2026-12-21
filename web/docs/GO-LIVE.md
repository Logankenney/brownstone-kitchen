# Going live: Brownstone Kitchen

## Where it stands (checked 2026-12-21)

The site is already live at https://brownstonekitchen.com on GitHub Pages (`.github/workflows/pages.yml`), against the
Supabase project `fysavapsfjdjudkbrtlb`, in waitlist mode with the kitchen at Phase 1 (`apartment`). Its tables, the
23 products, the analytics functions and the owner account are in place. Still to do:

- **Sign-in emails through Resend** (`auth`), unless `status` already shows Resend as the sender.
- **Order emails** (`email`): the `bk-order-email` function, its secrets, the two Vault entries and the trigger are not there yet.
- **Resend webhook secret** for email tracking (`analytics/scripts/analytics-go-live.sh email`).

Skip `database` (it would rewrite the live products from the seed file), `owner` (done) and the Render step (the site
is on GitHub Pages; `render.yaml` is kept only as an alternative). Run `status` first: it reads the live settings and
changes nothing.

Everything on the code side is ready. What's left is yours: three accounts, a few keys pasted into a script
that never saves them, one deploy, and later the switch from waitlist to store. Nothing here charges a card
until you choose a paid plan.

The site launches in **waitlist mode**: people can join the list and make accounts, nobody can reserve.
It stays that way until the home processor approval comes through (see the business plan).

## What you make first (about 20 minutes, all free tiers)

1. **Supabase** (database and sign-in). New project, region US East. Write down the database password.
2. **Resend** (sends sign-in and order emails). Add your domain and finish its DNS records until Resend says
   Verified. Create an API key with sending access. Supabase's own email only reaches you and 2 messages an hour,
   so customers can't sign up without this.
3. **Render** (hosts the website). Connect it to the GitHub repo.

You need a domain for step 2. If you don't have one yet, buy it first; it's the only cost before launch
(usually about $12 a year).

## Then run these, in this order

From the repo's `web` folder. Needs Node.js 20+ and the PostgreSQL client (`psql`).

| Step | Command | What it asks you for | What it does |
|---|---|---|---|
| 1 | `bash scripts/go-live.sh check` | nothing | Confirms tools and files are present |
| 2 | `bash scripts/go-live.sh database` | database connection string | Builds the tables (first time only), loads the 8 products and the site text. Safe to repeat |
| 3 | `bash scripts/go-live.sh auth` | project ref, website address, sender address, Supabase access token, Resend key | Points sign-in emails at Resend, turns on email confirmation, sets the allowed redirect addresses |
| 4 | Render: **New > Blueprint**, pick the repo | `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` | Builds and publishes the site from `render.yaml` |
| 5 | `bash scripts/go-live.sh email` | project ref, sender, reply-to, keys, **pickup address**, connection string | Deploys the order email function, stores its secrets, adds the database trigger |
| 5b | `bash scripts/go-live.sh alerts` | project ref, sender, the inbox for alerts, keys, connection string | Deploys the kitchen alert function, stores its secrets, adds the two database triggers (needs the pre-order fixes migration) |
| 6 | Sign up on the live site with your own email, then `bash scripts/go-live.sh owner you@yourdomain` | connection string | Makes your account the owner so the Kitchen page opens |
| 7 | `bash scripts/go-live.sh verify` | project ref, anon key | Read-only checks (list below). Fix anything marked FAIL before you share the link |

The pickup address goes only into the email function's secret store. It is never in the code, the database or
the public site.

## What the checks cover (step 7)

Site text is readable and has no street address; products show and the licensed-kitchen ones (pasta, pickles)
are hidden while the kitchen is in the apartment phase; costs are hidden from the public; a stranger can see no
orders and can't place one; email sign-in is on and needs confirmation; the site loads and points at your
database; and the public pages don't mention pasta or pickles.

## Order emails

Three emails go out automatically to signed-in customers (walk-in orders entered on the Kitchen page get none):

- **Reserved**: order code, items, pickup window, pickup address, total and whether it is paid, link to track it.
- **Ready**: sent when you press Mark ready.
- **Cancelled**: sent when the customer or you cancel.

Each email is sent once even if the button is pressed twice. Resend's free plan covers 3,000 emails a month,
100 a day; at 40 orders a week you'd use about 300.

## Kitchen alerts

Step 5b emails the inbox you give it (kept only in the function's secrets, never in this public repo) each time:

- **Someone new joins the waitlist**: their name and email, their place, and how many are on the list. Leaving and
  joining again counts again.
- **Someone adds an item to their pre-order**: the item, its locked price, their whole pre-order and total, and how many
  of that item all members have set aside. If the pre-order is what put them on the list, the same email says so
  (no second waitlist email). Changing a quantity or taking an item off sends nothing.

The subject shows a first name and last initial only, since it shows on a lock screen. The database sends only ids to
the function, which reads the rest with the service key. A sign-up or pre-order never waits on, or fails because of,
an alert. `web/supabase/tests/run_alert_test.sh` checks the triggers on a throwaway Postgres.

Alerts share the Resend allowance with order emails: free plan 3,000 a month and 100 a day. At the plan's 10 sign-ups a
day plus pre-orders, expect about 15 to 25 alerts a day (450 to 750 a month), on top of about 300 order emails a
month. The 100-a-day cap is the one to watch: a day with more than about 75 sign-ups would use it up and hold back
customer order emails that day too. Resend Pro ($20 a month, 50,000 emails, no daily cap) removes it.

## Switching to store (only after approval)

On the Kitchen page: **Site text > Front page > Store**, then **Releases > Start next week's release**.
Before you do, run the checks in `DEPLOY.md` ("Checks before switching to store mode").

## Let Claude Code do it

What to have ready: Node.js 20+ and `psql`; a Supabase access token; the database connection string (session pooler);
a Resend API key; a sender address at brownstonekitchen.com with the domain showing Verified in Resend; the pickup address;
and, for tracking, the Resend webhook's signing secret (starts with `whsec_`).

Open Claude Code in the repo and paste this:

```
In the brownstone-kitchen repo, finish going live for the store that already runs at https://brownstonekitchen.com (GitHub Pages, Supabase project ref fysavapsfjdjudkbrtlb). From the web folder, run these one at a time and wait for each to finish:
1. bash scripts/go-live.sh check
2. bash scripts/go-live.sh status, then show me what it printed. If the email sender line says Resend, skip step 3.
3. bash scripts/go-live.sh auth (website https://brownstonekitchen.com; the sender is an address at brownstonekitchen.com)
4. bash scripts/go-live.sh email (same website and sender)
5. bash ../analytics/scripts/analytics-go-live.sh email, only if status said the Resend webhook secret is missing
6. bash scripts/go-live.sh verify, then show me every PASS and FAIL line
Do not run the database or owner steps, supabase-seed.sql, any migration, or anything on Render: the tables, products and owner account are already live and the site is not on Render. The scripts ask for keys, the connection string and the pickup address with hidden prompts: let me type those myself in the terminal, never ask me to paste them into the chat, never write them to a file, and never print them. Don't create any account, don't change site.mode or kitchen.phase, and don't push, merge or deploy anything except what these steps do. If a step fails, show me the error and stop.
```
