# Analytics: cost and offset (prices as of Dec 15, 2026; Supabase and Resend from web/docs/COSTS.md)

| Item | Volume at the plan's targets | Free allowance | Monthly cost |
|---|---|---|---|
| Page-view rows | ~300 visitors x 3 views = ~900 rows/day, ~250 B each with index: ~7 MB/month, ~90 MB at the 400-day keep | Supabase free 500 MB database | $0 |
| Email events | 2 sends/week to ~500 + order mail: ~2,500 events/week, kept 120 days: ~5 MB | same | $0 |
| Edge function calls | hourly feed 720 + daily 30 + social 30 + Resend webhooks ~10,800 = ~11,600/month | 500,000/month | $0 |
| Feed files | ~15 KB latest + 365 daily copies = ~5.5 MB/year | 1 GB storage | $0 |
| Feed reads | dashboard + report, ~50 reads/day x 15 KB = ~23 MB/month | 5 GB transfer | $0 |
| pg_cron, pg_net, Vault | included in every Supabase project | | $0 |
| Resend webhooks | not counted as sends | | $0 |
| Instagram, Facebook, TikTok reads | free APIs, your own accounts | | $0 |
| X profile read | 1 user lookup/day at $0.010 (pay-per-use, prepaid credits; docs.x.com pricing) | none | ~$0.30 |
| **Total** | | | **$0 to $0.30** |

**Offset:** at about $11.90 left per $14 loaf after ingredients and packaging, the X line is 0.03 of a loaf a
month; everything else is inside free allowances. Leaving X out (followers typed in weekly instead) makes it $0.

**What can change the cost (not caused by analytics, but it shows up in the numbers):**
- Resend free is 100 emails a day. A newsletter to a list above 100 needs Resend Pro, $20/month (1.7 loaves).
  The `email_28` delivered counts show when the list crosses it.
- Supabase free pauses after a week with no activity; hourly scheduler jobs may not count as activity, so the site
  getting visits is what keeps it awake. Pro ($25/month, 2.1 loaves) removes the pause and is the plan once sales start.
- At 10x the traffic (~9,000 rows/day) the 400-day keep reaches ~900 MB: drop `bk_page_views` retention to 120 days
  in `bk_analytics_daily()` (one line) and the database stays under 300 MB.

**Time offset:** one 7:30 AM report replaces checking the store, Resend, Instagram, Facebook, TikTok and X
separately, about 15 minutes a day, roughly 7 hours a month.
