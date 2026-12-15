# Running costs (prices checked Dec 15, 2026)

| Item | Start (apartment kitchen) | Grown (shared kitchen) |
|---|---|---|
| Supabase (database, accounts) | $0 free: 500 MB database, 50,000 monthly users, 5 GB transfer; pauses after 1 week with no activity | $25/mo Pro (includes $10 compute credit), never pauses |
| Auth and order email (Resend over SMTP) | $0 free: 3,000/mo, 100/day | $20/mo Pro: 50,000/mo |
| Hosting (Render static site) | $0 | $0 unless traffic passes the included bandwidth |
| Card payments | $0 while everyone pays at pickup in cash; a card reader costs per tap | Stripe: 2.9% + $0.30 online, 2.7% + $0.05 in person |
| Domain | registrar's yearly price | same |
| Photos and video (Artlist) | $0: 3 free generations used | only if you want more |

**Fixed cost:** about $0 a month plus the domain at the start; about $45 a month at Pro levels.

**Offsets:** each $14 loaf leaves about $11.90 after ingredients and packaging (business plan unit cost $2.10), so four loaves a month cover the full $45. That's 4 of the 128 loaves the apartment kitchen can make in a month. On a $42 order paid online by card,
Stripe would take $1.52 (3.6%); paid in person, $1.18 (2.8%). Pay at pickup in cash costs nothing. The free Supabase plan pausing after a
quiet week matters during the waitlist months: an order or a sign-in each week keeps it awake, or move to Pro when sales start.

**Tax:** set to $0 because New York generally exempts bakery food sold for home use. Confirm with your accountant before the first sale.

Sources: supabase.com/pricing, resend.com/pricing, stripe.com/us/payments/pricing, render.com/docs/free, supabase.com/docs/guides/auth/auth-smtp.
