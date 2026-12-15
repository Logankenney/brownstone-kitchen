# How the site and Jarvis stay in step

The site never talks to Jarvis directly. Both sides use the shared Supabase database:

- Every change to orders, payments, releases, products and site text is written by database triggers to `bk_events`
  (sequence number, time, table, row id, action, changed fields). The site's Kitchen → Jarvis activity tab shows this log.
- The Jarvis Windows app (built by the repo thread) reads `bk_events` after the last sequence number it has, pushes customers and
  orders into Jarvis CRM, and files each release and its numbers in Jarvis Document Control.
- Edits made in the Windows app (new release, prices, marking an order ready or paid) go to the same tables, so the site shows them
  at once; the site listens for changes on orders and stock.

The site only adds one content key the shared contract doesn't list yet: `site.mode` (`{"mode":"waitlist"}` or `{"mode":"store"}`).
