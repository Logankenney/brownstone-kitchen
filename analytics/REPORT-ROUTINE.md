# The daily report to Logan: what the scheduled run reads, where, and when

## What it reads
One public file, no sign-in, no key, no headers:

    https://<project-ref>.supabase.co/storage/v1/object/public/bk-reports/feed/<FEED_TOKEN>/latest.json

- `<project-ref>` is the Supabase project; `<FEED_TOKEN>` is 40 random characters made by
  `analytics-go-live.sh functions`. The `verify` step prints the full address. It is unguessable, not secret:
  it shows totals only (tested: no address, ZIP or order code can appear in it).
- Yesterday's frozen copy is at `.../feed/<FEED_TOKEN>/days/YYYY-MM-DD.json` (written 10:40 UTC daily).
- Refresh: latest.json every hour at :07 UTC; yesterday is final after 10:40 UTC (5:40 AM New York in winter,
  6:40 AM in summer). Run the report at 7:30 AM New York or later, every day.
- Plain GET. A routine that can't sign in to sites can still read it. Fetch the raw JSON (curl, or a web fetch that
  returns the body as-is), because the report quotes exact numbers.

## Before launch
Until the Supabase project exists and `analytics-go-live.sh verify` has run, the address doesn't exist and answers
400 or 404. There is nothing to report. Two choices for the routine, Logan's call:
- create it after `verify` prints the address (nothing runs before there is something to read), or
- create it now with the line below for a 400/404, so the daily slot shows where things stand.
Waitlist mode (site live, store closed) is a normal phase: the report covers visits, sign-ups by neighborhood and
source, list, email and social, and leaves out order sections.

## Routine prompt (paste as the routine's own text once the address is known)
> Daily Brownstone Kitchen report for Logan. Fetch the raw JSON at FEED_URL (public, no sign-in).
> If it answers 400 or 404, post one line: "Brownstone Kitchen analytics isn't live yet, so there are no numbers
> today." and stop. If `generated_at` is more than 3 hours old, say the feed is stale and give its time.
> Otherwise post, in this order and in plain sentences, at most about 180 words:
> 1. One line: yesterday (`day`) visitors, list joins, list size, and, if `status.site_mode` is store, orders and
>    booked dollars.
> 2. Every item in `flags` with level warn, word for word in meaning; any non-zero `kpis.compliance` value first,
>    as "same-day compliance check".
> 3. Week to date (`kpis.week_to_date`) against the same days last week where the feed has them (`prev_7` is the
>    7 days before `last_7`).
> 4. Against plan: sign-ups yesterday vs 10/day; total vs 400 by Mar 14, 2027; neighborhood shares (all time) vs
>    UWS 35%, UES 25%, West Harlem + Harlem 40%; biggest source in 7 days vs under 50%; latest `oven-` campaign
>    click rate vs 6% and `justproofed-` vs 12%; worst unsub rate vs 0.5% and complaint rate vs 0.1%; Instagram
>    followers vs 1,000; social-link visits a day vs 30; saves+shares per reach vs 3%.
> 5. Store mode only, for the newest release in `kpis.releases`: sell-through vs 90%, hours to sell out vs 24,
>    average order vs $21, list-to-first-order vs 10 to 15%, repeat vs 40%, no-shows vs 3%, contribution vs $600
>    (say "unit costs missing" when contribution is null). Month to date: spend and cost per new buyer by channel.
> Quote only numbers in the feed; say "not counted yet" for nulls. Never send, post or change anything. The feed
> holds totals only; never ask for or add customer details.

## Cost
The feed costs nothing to read. The routine itself uses Claude usage only.
