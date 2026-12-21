# Brownstone Kitchen analytics

Counts visits without cookies, list growth, sign-ups by neighborhood and source, orders and releases, email
results and social numbers; writes one totals-only JSON feed each hour; a dashboard and a daily 7:30 AM report
read it. Matches the marketing plan's KPIs (marketing/plan/kpis.md). Nothing here is live: every step that
creates, deploys or connects something waits for Logan.

| Path | What it is |
|---|---|
| `supabase/migrations/20261216090000_bk_analytics.sql` | tables, `bk_track`, attribution, `bk_feed_json` + `bk_kpi_json`, daily housekeeping, public bucket. Additive. |
| `supabase/schedule.sql` | hourly feed, 10:20 UTC social pull, 10:40 UTC daily snapshot (pg_cron, secrets from Vault) |
| `supabase/functions/` | `bk-daily-feed` (writes the feed), `bk-email-events` (Resend webhook), `bk-social-pull` (Instagram, Facebook, TikTok, X) |
| `supabase/tests/` | `bash run_local.sh ../../../supabase` (as a non-root user): 9 analytics checks and 5 waitlist report checks, all pass |
| `tests/functions.test.ts` | `node --test tests/functions.test.ts`: webhook signature, event mapping, social rows; 3 pass |
| `web-patch/` | `site.patch` for the website (6 files) + README; applies cleanly and builds |
| `dashboard/index.html` | standalone dashboard: open it, paste the feed address once; "Show sample numbers" shows the layout |
| `scripts/analytics-go-live.sh` | check, database, functions, schedule, email, social, verify |
| `scripts/CLAUDE-CODE.md` | the prompt to hand Claude Code to run the go-live with you |
| `METRICS.md` | every measure, its source and the tagging rules |
| `REPORT-ROUTINE.md` | what the daily report reads, where, when, and its prompt |
| `waitlist-report/` | the daily waitlist and pre-order report (Markdown, Word, PDF) from `bk_waitlist_report_json`; migration `supabase/migrations/20261221090000_bk_waitlist_report.sql` adds the pre-order log. See its README |
| `LEGAL.md` | consent, privacy text, SHIELD, CAN-SPAM, platform terms, Jarvis P143 §4 and §6 |
| `COSTS.md` | $0 to $0.30 a month, with offsets |

Order of go-live: web/scripts/go-live.sh (store) → apply web-patch → analytics-go-live.sh database, functions,
schedule, email, social (optional), verify → create the daily report routine with the printed feed address.
