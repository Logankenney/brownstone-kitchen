# Daily waitlist and pre-order report

Logan 2026-12-21: "create code for me to have a repeatable report each day that tracks all elements of the waitlist /
pre-order". One command writes the day's report as Markdown, Word and PDF, with two charts and the raw JSON.

## What it tracks

| Part | Numbers |
|---|---|
| The waitlist | size at end of day and now, joins and leaves (day, 7, 28, all time), why people left, how long members have waited, median wait, 28-day chart |
| Visit to pre-order | visitors, join-page visitors, accounts made, list joins, accounts waiting to confirm their email (and over 48 h), confirmed but not on the list, on the list, with a pre-order, pre-orderers who later ordered |
| Where members come from | neighbourhood (from ZIP, ZIP never kept) and source tag, for the list, the last 7 days' sign-ups and pre-ordered units, against the plan's mix |
| Pre-orders | people, lines, units, value; units held by list members, by people who left, and for items that can't be sold now; per product with planned units per release, cover, day and 7-day change, largest single pre-order; adds, raises, cuts and removals (day, 7, 28); units per person |
| First release readiness | days to the first release once one is set up in the store (blank until then), planned units and full sell-out revenue for the Phase 1 items, what pre-orders turn into at 50%, 70% and 90% confirmed, which items they would oversell |
| Money | pre-order value, materials (store unit costs, or the master plan's while the store has none), margin on materials, expected sales at 70%, card fees if prepaid |
| Targets | 400 members by 14 Mar 2027, about 940 by 30 Jun 2027, 10 joins a day: needed per day, 7-day pace, projection |
| Email, last 14 days, running cost, definitions | as named |
| Flags | warnings on top: no release yet, items over plan, big single pre-orders, off-list holds, unconfirmed sign-ups, pace, neighbourhood mix, out-of-state members (C5), costs from plan |

Totals only. The store function never returns a name, email, phone, ZIP or order code, so the files can be filed to
Jarvis (P143 §4, §6). Names stay on the kitchen's Waiting list page.

## Pieces

- `analytics/supabase/migrations/20261221090000_bk_waitlist_report.sql`: `bk_preorder_events` (every pre-order add, raise,
  cut and removal, logged by a trigger; kitchen-only) and `bk_waitlist_report_json(day)` (the totals; kitchen staff with
  two-step sign-in, the service role or the database owner). Checks: `analytics/supabase/tests/waitlist_report_test.sql`.
- `bk_waitlist_report.py`: reads the function and writes the files. `plan.json`: the plan figures it compares against
  (targets, unit costs, planned units; no release date, which comes from the store; the site's `jarvis-products.json` wins for planned units).
- `tests/`: `python -m unittest discover -s analytics/waitlist-report/tests -v`.

## Run it

```bash
pip install -r analytics/waitlist-report/requirements.txt
# a labelled sample, no database
python analytics/waitlist-report/bk_waitlist_report.py --sample --out reports/
# the real day (after the migration is in the store); the key comes from the environment, never a file
set BK_SUPABASE_URL=https://fysavapsfjdjudkbrtlb.supabase.co        # Windows; use export on macOS/Linux
set BK_SUPABASE_KEY=<the project's secret or service_role key>
python analytics/waitlist-report/bk_waitlist_report.py --out reports/            # yesterday, New York time
python analytics/waitlist-report/bk_waitlist_report.py --day 2027-01-03 --out reports/
```

Files: `reports/waitlist-report-<day>.md`, `.docx`, `.pdf`, `-list.png`, `-preorders.png`, `.json`.

## Every day

Nothing is scheduled by this change. Two ways, each Logan's call:

- Windows Task Scheduler on the kitchen computer, daily at 7:30 AM: `python <repo>\analytics\waitlist-report\bk_waitlist_report.py --out <folder>`
  with the two variables set for that task. No running cost.
- A scheduled Claude task that runs the same command and files the day's files to Jarvis Document Control. Claude usage only.
  It needs the key in its environment; a Claude task can't read Logan's computer settings.

## Before the first live run (Logan's steps)

1. Run the migration in the Supabase SQL editor (it is safe to run again). Pre-order history starts counting from that moment.
2. Keep the key out of files and chats: it can read everything in the store.
