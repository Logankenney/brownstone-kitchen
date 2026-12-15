# Going live (each step is Logan's)

Nothing here has been created. These are the steps, in order, with what each one costs.

1. **Supabase project** (free tier to start). Create a project, then in the SQL editor run
   `shared/supabase/migrations/20261215110000_brownstone_core.sql` and then `web/supabase-seed.sql`.
2. **Auth settings** (Authentication → URL Configuration): set Site URL to the site's address and add it under Redirect URLs.
3. **Auth email** (required before real customers). Supabase's built-in sender only delivers to members of your Supabase team and
   only 2 emails an hour, so customer sign-up confirmations would fail. Set Authentication → SMTP to a mail service
   (Resend's free plan, 3,000 a month, works over SMTP) on your own domain.
4. **Your owner account**: sign up on the site, then run `update bk_profiles set role = 'owner' where email = '<your email>';`
5. **Hosting**: create a Render static site from the repo (blueprint: `web/render.yaml`), and enter `VITE_SUPABASE_URL` and
   `VITE_SUPABASE_ANON_KEY` (anon key only; never the service role key).
6. **Domain**: point it at Render and add it to the Supabase redirect list.
7. **Stay in waitlist mode** until the home processor registration is approved. Switch to store on Kitchen → Site text.

## Order emails (built)

Reserved, ready and cancelled emails, with the pickup address kept in the function's secret store: `supabase/functions/bk-order-email`,
switched on by `supabase/order-email-trigger.sql`. `bash scripts/go-live.sh email` sets both up. The short version of every step is in `docs/GO-LIVE.md`.

## Still to build before launch

- **Online card prepay.** Not built; the plan wants prepaid drops later. It needs a payment processor account you choose.
- **Photos per product.** Upload to the `bk-media` bucket and set each product's photo path; until then the site uses crops of the generated flat lay.

## Checks before switching to store mode

- Place a test order with a non-staff account; confirm it appears on Kitchen and in Jarvis.
- Try ordering past a limit and into a full pickup window; both should be refused with a plain sentence.
- Cancel the test order from the account page.
