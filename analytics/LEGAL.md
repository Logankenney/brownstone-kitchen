# Analytics: legal and Jarvis rules check (Dec 15, 2026)

This is a design check, not legal advice. Items marked **Before launch** need a yes or a document from Logan.

| # | Rule | What the analytics does | Result |
|---|---|---|---|
| 1 | Cookie consent | No cookies, no localStorage id, no fingerprinting script. One sessionStorage entry (`bk.utm`) holds only the campaign tags of the current visit and is gone when the tab closes. Visitors are counted by a daily-salted hash; the salt is deleted after its day, the IP and browser string are never stored. | No consent banner needed for analytics under US federal law. **Before launch:** confirm with counsel that no New York privacy law passed in 2026 changes this; the design already meets the usual stricter rules (no cookies, minimal data, GPC honored). |
| 2 | Global Privacy Control / Do Not Track | Both are honored in the browser and again in the database: such visits count as a page view with no visitor id. | Meets the GPC rules other states enforce. |
| 3 | Privacy notice | The site must say what it measures. Draft text below for the web thread to put on the privacy page. | **Before launch:** web thread adds the text. |
| 4 | NY SHIELD Act (data security) | Analytics holds none of the Act's "private information" (no SSN, account numbers, biometrics, or email + password). Raw tables have row-level security with no public access; only the service role writes; secrets live in Supabase Vault and function secrets, never in files. | Pass. |
| 5 | CAN-SPAM (plan C4) | Open and click tracking is allowed. The webhook records unsubscribes and spam reports per campaign and flags any complaint. Every marketing email still needs a postal address and a working unsubscribe: owned by the content thread. | Pass for analytics. |
| 6 | TCPA and NY GBL 399-z (plan C6) | No texts are sent or tracked; only the count of people who ticked SMS opt-in. | Pass. |
| 7 | NY home processor: sales stay in NY (plan C5) | Sign-up ZIPs outside New York raise a same-day `out_of_state` flag; site orders carry the buyer's segment. | Pass. Flag text tells the report to raise it the same day. |
| 8 | No sales before approval (plan C2) | The feed reports `site_mode`; order sections appear only in store mode. | Pass (the switch itself is the store's). |
| 9 | Meta Platform Terms, TikTok Developer Terms, X Developer Agreement | Read-only pulls of Logan's own account totals (followers, reach, views, saves, shares, post counts). No posts, comments or other people's data are read or stored. Rotating tokens sit in a table no account can read. | Pass. **Before launch:** each app is Logan's to create and approve, and its terms are his to accept. |
| 10 | Jarvis P143 §4 (filings carry totals only) | The feed and `bk_daily_metrics` hold totals only. Tests fail the build if an email address, ZIP, raw tag or order code reaches the feed. | Pass. |
| 11 | Jarvis P143 §6 (no customer data in the ML dataset) | Nothing from analytics is added to the `brownstone_kitchen` dataset; it stays one row per `##` section of the project docs. If Logan wants a marketing-numbers dataset later, it would be built from daily totals only, through P78 logging and his yes. | Pass. |
| 12 | Data kept | Salts: 1 day. Page views: 400 days. Email events: 120 days. Daily summaries: kept (totals). ZIP: stays in the person's own sign-up record, deleted with the account. | Pass; shortening is one line. |
| 13 | Children | The site isn't aimed at children and asks no age. | Pass. |

## Draft privacy-page text (for the web thread)
> **What we measure.** We count visits to this site without cookies. Your browser's address and type are mixed
> with a random code that we throw away every day, so we can count a visit once a day but can't recognise you
> later. If your browser sends Global Privacy Control or Do Not Track, we count the page view and nothing else.
> When you arrive from one of our links, we note which link (for example "Instagram post"), so we know what works.
> **When you join.** If you give your ZIP code, we use it to see which neighborhoods we reach. We report
> neighborhood totals only. **Email.** Our emails tell us whether they were delivered, opened or clicked, so we
> can send fewer and better ones. Every email has a one-click unsubscribe. We don't sell or share any of this.
