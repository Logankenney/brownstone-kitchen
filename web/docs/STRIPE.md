# Card payments with Stripe

Logan 2026-12-17: "its all pay ahead", then he chose Stripe as the card processor. Customers can pay by card on Stripe's
own Checkout page from their order page, next to Zelle and Cash App. **It is built and switched off.** Nothing charges a
card until Logan makes his own Stripe account and does the steps below. Claude never makes the account or holds the keys.

## How it works
1. On the order page, **Pay $42.00 by card** calls the `bk-card-checkout` edge function with the customer's own sign-in.
   The function reads the order with that sign-in, so the database's rules decide whose order it is. It asks Stripe for a
   Checkout page for whatever is still unpaid and sends the customer there. Stripe's page asks for the card and an email.
   The site sends Stripe only the order id and code: no name, phone or email.
2. The customer pays on Stripe and comes back to their order page. It says the payment is being confirmed.
3. Stripe calls `bk-stripe-webhook`. The function checks Stripe's signature first, then runs
   `bk_record_card_payment` (migration `supabase/migrations/20261217100000_brownstone_card_payments.sql`). That writes one
   card row in `bk_transactions` with Stripe's payment id and marks the order **Paid** once the cards cover the total.
   Only the service role can run it. A repeated event never writes a second row. A payment on an order that was
   cancelled in the meantime is still written down, so the kitchen can see it and refund it in Stripe.
4. The order page sees Paid and refreshes. The kitchen sees it in the orders list and the activity log like any payment.

Refunds are made in the Stripe dashboard. Record them in the kitchen app or the Kitchen page as you do now.
The site never sees or stores a card number.

## Cost
Stripe's standard US rate for online cards is 2.9% + 30¢ per successful payment, with no monthly fee (stripe.com/us/pricing,
checked 17 Dec 2026). On a $42 order that is $1.52. Zelle and Cash App to a personal account cost nothing.

## Turning it on (Logan's steps; nothing is deployed)
1. **Make a Stripe account** at stripe.com in the business's name, and finish its identity and bank details so payouts can
   reach you. Stay in test mode for steps 2 to 6.
2. **Run the migration** `supabase/migrations/20261217100000_brownstone_card_payments.sql` on the Supabase project, after
   the earlier ones.
3. **Make a restricted key** in Stripe (Developers, API keys, Create restricted key) with *Checkout Sessions: Write* and
   nothing else. Set it as a function secret with the site's address:
   `supabase secrets set STRIPE_SECRET_KEY=rk_test_... BK_SITE_URL=https://your-site/`
   Never put a key in a file, the repo or a chat.
4. **Deploy both functions:**
   `supabase functions deploy bk-card-checkout --no-verify-jwt`
   `supabase functions deploy bk-stripe-webhook --no-verify-jwt`
   (Each checks its caller itself: the checkout checks the customer's sign-in, and the webhook checks Stripe's signature.)
5. **Add the webhook** in Stripe (Workbench, Webhooks, Create an event destination; Your account; Snapshot payload). Use the
   URL `https://<project>.supabase.co/functions/v1/bk-stripe-webhook` and only the events `checkout.session.completed` and
   `checkout.session.async_payment_succeeded`. Copy its signing secret, then
   `supabase secrets set STRIPE_WEBHOOK_SECRET=whsec_...`
6. **Test it:** sign in as yourself, place a small order, then on the Kitchen page's Site text tab tick **Take cards with
   Stripe** and save. On the order page, pay with Stripe's test card 4242 4242 4242 4242 (any future date, any CVC). The
   order should turn Paid within a few seconds, and Stripe's webhook page should show a 200.
7. **Go live:** switch Stripe to live mode. Make a live restricted key and a live webhook (it has its own secret), set both
   secrets again. The functions don't need deploying again. Optionally set `STRIPE_LIVE_ONLY=1` so test events are ignored from then on.

To stop taking cards, untick **Take cards with Stripe**. Orders already paid stay paid.

## Checks
- `node --test web/supabase/functions/_shared/stripe.test.ts`: the signature check (forged, changed, stale, rolled
  secrets), what goes to Stripe, which events count, and both functions end to end against a stand-in Stripe and database.
- `supabase/tests/run_local.sh`: only the service role records a card payment, once per Stripe payment, and the order
  turns paid.
- The browser preview has no Stripe: the card button marks the order paid at once so the flow can be seen.
