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

The site never sees or stores a card number.

## Swipe at pickup (card reader)
Logan 2026-12-17: "draft swipe and all transaction processes". Someone who hasn't paid ahead can pay at the pickup
table on a Stripe card reader: tap, insert or a phone wallet. **Built and switched off**, like the online card page.

1. On the Kitchen page's Orders tab, an unpaid order has **Charge on card reader** (shown once "Card reader at pickup" is
   ticked on the Site text tab). It calls `bk-kitchen-pay` with the kitchen sign-in. The function checks
   `bk_is_staff()` (a kitchen account with the authenticator code), reads what is still owed, makes a Stripe payment for
   it with only the order id and code, and hands it to the reader (Stripe Terminal, server-driven:
   `process_payment_intent`). The customer can cancel on the reader.
2. The Kitchen page shows "Waiting for the card" and asks every two seconds. As soon as Stripe says the payment
   succeeded it is written down with `bk_record_card_payment` (note "Card reader") and the order turns **Paid**. The
   webhook gets `payment_intent.succeeded` too and finds it already recorded.
3. A declined card says why in plain words; **Try again** reuses the same Stripe payment, so a second try never charges
   twice. **Clear the reader** stops it (not possible once the card is being authorised; wait a few seconds).

The reader is a purchase and Logan's choice: a smart reader with its own screen and wifi works with this server-driven
setup (Stripe Reader S700 or S710 at $299, or BBPOS WisePOS E; checked on stripe.com/us/pricing 17 Dec 2026). The $59
Reader M2 needs a phone app instead, which this site doesn't have. In-person cards cost 2.7% + 5¢ (US cards).

## Refunds, disputes and failed payments
- **Card refund:** the Kitchen page's **Refund** on an order paid through Stripe sends it back to the card through
  `bk-kitchen-pay` (`card_refund`), off that order's own card payment. It is written down at once when Stripe says it
  went through, and again by the webhook (`refund.created` / `refund.updated`), which finds it already recorded. A refund
  made in Stripe's own dashboard arrives the same way, so nothing needs typing in twice.
- **Zelle, Cash App or cash refund:** the same **Refund** button with the way it went back. The kitchen sends the money
  itself, then this records it with `bk_refund_order` (kitchen accounts with the authenticator code only, never more
  than was paid).
- Either way the order turns **Partly refunded**, or **Refunded** once nothing paid is left. Money rows are never edited.
- **Disputes:** a chargeback (`charge.dispute.created`) shows on the Kitchen page's Money tab as something to answer in
  Stripe's dashboard (Stripe gives a deadline, often a week or two). When it closes (`charge.dispute.closed`), won is noted;
  lost is also written down as money out, like a refund. Stripe charges a dispute fee; check its pricing page.
- **Failed refunds and declined cards** (`refund.failed`, `payment_intent.payment_failed`) show on the Money tab too, with
  Stripe's short reason code only.
All of these go through `supabase/migrations/20261217110000_brownstone_transactions.sql`; only the service role writes
Stripe's refunds and notes.

## Cost
Stripe's standard US rate for online cards is 2.9% + 30¢ per successful payment, with no monthly fee (stripe.com/us/pricing,
checked 17 Dec 2026). On a $42 order that is $1.52. On the card reader it is 2.7% + 5¢ ($1.18 on $42), plus the reader
itself. The payment apps have fees too: a Cash App business account takes 2.6% + 15¢ and a Venmo business profile 1.9% + 10¢
(NerdWallet, checked 21 Dec 2026; check each app before relying on it). Zelle is usually free, but its terms don't allow a
personal account for business, so use a bank that offers Zelle for business.

## Turning it on (Logan's steps; nothing is deployed)
1. **Make a Stripe account** at stripe.com in the business's name, and finish its identity and bank details so payouts can
   reach you. Stay in test mode for steps 2 to 6.
2. **Run the migrations** `supabase/migrations/20261217100000_brownstone_card_payments.sql` and
   `20261217110000_brownstone_transactions.sql` on the Supabase project, after the earlier ones.
3. **Make a restricted key** in Stripe (Developers, API keys, Create restricted key) with *Checkout Sessions: Write*,
   *PaymentIntents: Write*, *Refunds: Write* and *Terminal (readers): Write*, and nothing else. Set it as a function secret with the site's address:
   `supabase secrets set STRIPE_SECRET_KEY=rk_test_... BK_SITE_URL=https://your-site/`
   Never put a key in a file, the repo or a chat.
4. **Deploy the three functions:**
   `supabase functions deploy bk-card-checkout --no-verify-jwt`
   `supabase functions deploy bk-stripe-webhook --no-verify-jwt`
   `supabase functions deploy bk-kitchen-pay --no-verify-jwt`
   (Each checks its caller itself: the checkout checks the customer's sign-in, the webhook checks Stripe's signature, and
   the kitchen one checks for a kitchen account with the authenticator code.)
5. **Add the webhook** in Stripe (Workbench, Webhooks, Create an event destination; Your account; Snapshot payload). Use the
   URL `https://<project>.supabase.co/functions/v1/bk-stripe-webhook` and only these events: `checkout.session.completed`,
   `checkout.session.async_payment_succeeded`, `payment_intent.succeeded`, `payment_intent.payment_failed`,
   `refund.created`, `refund.updated`, `refund.failed`, `charge.dispute.created` and `charge.dispute.closed`.
   Copy its signing secret, then
   `supabase secrets set STRIPE_WEBHOOK_SECRET=whsec_...`
6. **Test it:** sign in as yourself, place a small order, then on the Kitchen page's Site text tab tick **Take cards with
   Stripe** and save. On the order page, pay with Stripe's test card 4242 4242 4242 4242 (any future date, any CVC). The
   order should turn Paid within a few seconds, and Stripe's webhook page should show a 200.
7. **The card reader (when you want it):** buy a smart reader (step above), then in Stripe make a Terminal location (the
   pickup spot; Stripe asks for an address, which stays in Stripe and never goes in the site) and register the reader
   with the code on its screen. In test mode Stripe gives a simulated reader instead. Set its id:
   `supabase secrets set STRIPE_READER_ID=tmr_...`, then tick **Card reader at pickup** on the Site text tab. Test with a
   small order: **Charge on card reader**, and with the simulated reader use Stripe's "present payment method" test
   button. Then **Refund** a dollar of it and watch it show as Partly refunded.
8. **Go live:** switch Stripe to live mode. Make a live restricted key, a live webhook (it has its own secret) and register the real
   reader in live mode; set the three secrets again. The functions don't need deploying again. Optionally set `STRIPE_LIVE_ONLY=1` so test events are ignored from then on.

To stop taking cards, untick **Take cards with Stripe** (online) or **Card reader at pickup**. Orders already paid stay paid,
and refunds still work.

## Checks
- `node --test web/supabase/functions/_shared/stripe.test.ts`: the signature check (forged, changed, stale, rolled
  secrets), what goes to Stripe, which events count, and both functions end to end against a stand-in Stripe and database.
  Also the reader payment, refunds, disputes, declines, the kitchen-only check, and that this guide lists every event
  the webhook acts on.
- `supabase/tests/run_local.sh`: only the service role records a card payment, once per Stripe payment, and the order
  turns paid; Stripe refunds and disputes are written once and the status follows; kitchen refunds need the
  authenticator code and are capped at what was paid.
- The browser preview has no Stripe: the card button marks the order paid at once, the reader "taps" after a few
  seconds, and refunds are written straight away, so every flow can be seen.
